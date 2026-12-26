import { yearOf, type Card } from './deck'
import { artistKey, cleanTitle, mainArtist, songKey, titleKey } from './normalize'

export interface YearResult {
  /** Dane, których dotyczy wynik. Po zmianie wykonawcy lub tytułu wynik traci ważność. */
  key: string
  year: number | null
  /** Rok pochodzi z nagrania o tym samym ISRC, wykonawcy i tytule. */
  sure: boolean
  recording?: string
}

export interface Recording {
  id: string
  title: string
  video?: boolean | null
  disambiguation?: string
  isrcs?: string[]
  'first-release-date'?: string
  'artist-credit'?: { name: string; artist?: { name: string } }[]
  releases?: { 'release-group'?: { 'secondary-types'?: string[] } }[]
}

type Found = { year: number; id: string } | null

export const resultKey = (card: Card) => `${card.isrc ?? ''}|${songKey(card)}`

const sameSong = (card: Card, recording: Recording) =>
  titleKey(recording.title) === titleKey(card.title) &&
  (recording['artist-credit'] ?? []).some((credit) =>
    [credit.name, credit.artist?.name ?? ''].some((name) => artistKey(name) === artistKey(card.artist)),
  )

const earliest = (recordings: Recording[]): Found =>
  recordings.reduce<Found>((best, recording) => {
    const year = yearOf(recording['first-release-date'])
    return year !== null && (!best || year < best.year) ? { year, id: recording.id } : best
  }, null)

/** Inne wykonanie tej samej piosenki: koncert, demo, remiks, miks didżejski. */
function isOtherPerformance(recording: Recording): boolean {
  if (recording.video || /\b(live|demo|remix|rehearsal|karaoke|instrumental|session|dj.?mix|cover)\b/i.test(recording.disambiguation ?? '')) return true
  const releases = recording.releases ?? []
  return releases.length > 0 && releases.every((release) =>
    (release['release-group']?.['secondary-types'] ?? []).some((type) => ['Live', 'DJ-mix', 'Demo', 'Remix', 'Mixtape/Street'].includes(type)),
  )
}

/** Łączy wyniki szukania po ISRC i po tytule. Wygrywa najwcześniejszy rok. */
export function decide(card: Card, byIsrc: Recording[], byTitle: Recording[]): YearResult {
  const matching = byIsrc.filter((recording) => sameSong(card, recording))
  const isrc = earliest(matching.length ? matching : byIsrc)
  const title = earliest(byTitle.filter((recording) => sameSong(card, recording) && !isOtherPerformance(recording)))
  const fromTitle = title && (!isrc || title.year < isrc.year)
  const found = fromTitle ? title : isrc
  return {
    key: resultKey(card),
    year: found?.year ?? null,
    sure: !!found && !fromTitle && matching.length > 0,
    recording: found?.id,
  }
}

const phrase = (text: string) => `"${text.replace(/[\\"]/g, '\\$&')}"`

/** Zapytanie o jedną kartę: po kodzie ISRC, wykonawcy i tytule. */
export function cardQuery(card: Card): string {
  const title = cleanTitle(card.title).replace(/\s*[([](feat|ft|with)\b[^)\]]*[)\]]/i, '')
  const parts = [`recording:${phrase(title)}`, `artist:${phrase(mainArtist(card.artist))}`, 'video:false', 'NOT comment:live']
  // Interesują nas tylko wydania nie późniejsze niż znany rok. Bez tego znany utwór ma setki wyników.
  if (card.year !== null) parts.push(`firstreleasedate:[1900 TO ${card.year}-12-31]`)
  const byTitle = `(${parts.join(' AND ')})`
  return card.isrc ? `isrc:${card.isrc} OR ${byTitle}` : byTitle
}

// MusicBrainz pozwala na jedno zapytanie na sekundę, ale jedno zapytanie może dotyczyć wielu utworów.
const GAP_MS = 1100
export const BATCH = 15
const PAGE = 100
const MAX_RESULTS = 1000
/** Przeciążony serwer odrzuca część zapytań i prosi o ponowienie po sekundzie. Dopiero po kilku próbach zwalniam. */
const ATTEMPTS = 25
const retryDelay = (attempt: number) => (attempt < 10 ? 1200 : 5000)
/** Zaczyna od pełnej przerwy, bo strona mogła zostać odświeżona tuż po poprzednim zapytaniu. */
let nextRequestAt = Date.now() + GAP_MS

export class BusyError extends Error {}

export interface SearchOptions {
  signal?: AbortSignal
  onBusy?: (busy: boolean) => void
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
  })

async function search(query: string, offset: number, { signal, onBusy }: SearchOptions): Promise<{ count: number; recordings: Recording[] }> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    await sleep(Math.max(0, nextRequestAt - Date.now()), signal)
    nextRequestAt = Date.now() + GAP_MS
    const response = await fetch(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=${PAGE}&offset=${offset}&query=${encodeURIComponent(query)}`, { signal })
      .catch((error) => { throw signal?.aborted ? error : new BusyError('Brak połączenia z MusicBrainz. Sprawdź internet.') })
    // Pojedyncza odmowa to codzienność, więc komunikat pojawia się dopiero po kilku.
    onBusy?.(response.status === 503 && attempt >= 3)
    if (response.ok) {
      const { count = 0, recordings = [] } = await response.json()
      return { count, recordings }
    }
    if (response.status !== 503) throw new Error(`MusicBrainz odpowiedział błędem ${response.status}.`)
    await sleep(retryDelay(attempt), signal)
  }
  throw new BusyError('MusicBrainz jest teraz przeciążony.')
}

/** Szuka lat dla wielu kart jednym zapytaniem. Gdy wyników jest dużo, dobiera kolejne strony. */
export async function findYears(cards: Card[], options: SearchOptions = {}): Promise<YearResult[]> {
  const query = cards.map(cardQuery).join(' OR ')
  const recordings: Recording[] = []
  for (;;) {
    const page = await search(query, recordings.length, options)
    recordings.push(...page.recordings)
    if (!page.recordings.length || recordings.length >= Math.min(page.count, MAX_RESULTS)) break
  }
  return cards.map((card) => decide(card, recordings.filter((recording) => card.isrc && recording.isrcs?.includes(card.isrc)), recordings))
}
