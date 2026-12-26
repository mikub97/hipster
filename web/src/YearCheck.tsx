import { useRef, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import type { Card } from './deck'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { BATCH, BusyError, findYears, resultKey } from './musicbrainz'
import type { useRemoval } from './removal'
import { cardCount, message, plural } from './text'
import { STATUS_NAMES, YearChoice } from './YearChoice'
import { acceptYear, confirmYear, isEarlierGuess, isSafeFix, yearStatus, type YearCache } from './years'

/** Szacunek na start. W trakcie zastępuje go zmierzony czas, bo MusicBrainz bywa przeciążony. */
const SECONDS_PER_CARD = 0.5

interface Progress {
  game: string
  done: number
  all: number
  secondsPerCard: number
  /** MusicBrainz jest przeciążony i zapytanie jest ponawiane. */
  busy: boolean
}

const minutes = (cards: number, secondsPerCard = SECONDS_PER_CARD) => Math.ceil((cards * secondsPerCard) / 60)
const uncheckedCards = (cards: Card[], years: YearCache) => cards.filter((card) => yearStatus(card, years).kind === 'unchecked')

/** Sprawdzanie lat trwa dalej, gdy ktoś przejdzie do innego kroku, dlatego jego stan jest poza ekranem kart. */
export function useYearCheck(years: YearCache, setYears: (change: (years: YearCache) => YearCache) => void) {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)

  async function start(game: string, cards: Card[], update: UpdateCards) {
    if (progress) return
    const waiting = uncheckedCards(cards, years)
    const controller = new AbortController()
    abort.current = controller
    const show = (part: Partial<Progress>) => setProgress((now) => ({ game, done: 0, all: waiting.length, secondsPerCard: SECONDS_PER_CARD, busy: false, ...now, ...part }))
    const options = { signal: controller.signal, onBusy: (busy: boolean) => show({ busy }) }
    const started = Date.now()
    let done = 0
    let failures = 0
    setError('')
    show({})
    try {
      for (let first = 0; first < waiting.length; first += BATCH) {
        const batch = waiting.slice(first, first + BATCH)
        try {
          const results = new Map((await findYears(batch, options)).map((result) => [result.key, result]))
          failures = 0
          setYears((all) => ({ ...all, ...Object.fromEntries(results) }))
          // Pewne dopasowanie i ten sam rok: nie ma czego poprawiać.
          update((list) => list.map((card) => {
            const result = results.get(resultKey(card))
            return !card.yearChecked && result?.sure && result.year === card.year ? confirmYear(card) : card
          }))
        } catch (reason) {
          // Jeden błąd nie zatrzymuje reszty, ale przerwanie i przeciążony serwer już tak.
          if (controller.signal.aborted || reason instanceof BusyError || ++failures === 3) throw reason
        }
        done += batch.length
        show({ done, secondsPerCard: (Date.now() - started) / 1000 / done })
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(`${message(reason)} Dotychczasowe wyniki są zapisane. Kliknij „Sprawdź lata” później, żeby dokończyć.`)
    }
    setProgress(null)
  }

  return { progress, error, start, stop: () => abort.current?.abort() }
}

interface Props {
  game: string
  cards: Card[]
  years: YearCache
  check: ReturnType<typeof useYearCheck>
  update: UpdateCards
}

interface Choosing {
  edit: (id: string) => void
  removal: ReturnType<typeof useRemoval>
}

/** Pasek z najbliższą rzeczą do zrobienia przy latach. Bez zaległości nie ma go wcale. */
export function YearStrip({ game, cards, years, check, update, edit, removal }: Props & Choosing) {
  const [choosing, setChoosing] = useState(false)
  const { progress, error } = check
  const waiting = uncheckedCards(cards, years).length
  const open = cards.filter((card) => !card.yearChecked).length - waiting

  let strip = null
  if (progress?.game === game) strip = (
    <div class="strip">
      <div class="stack tight">
        <p role="status"><strong>Sprawdzam lata: {progress.done} z {progress.all}</strong>, jeszcze około {minutes(progress.all - progress.done, progress.secondsPerCard)} min.</p>
        <progress max={progress.all} value={progress.done} aria-label="Postęp sprawdzania" />
        <p>{progress.busy ? 'MusicBrainz jest przeciążony, ponawiam zapytanie…' : 'Nie zamykaj strony. Po przerwaniu dokończysz od tego samego miejsca.'}</p>
      </div>
      <button onClick={check.stop}>Przerwij</button>
    </div>
  )
  else if (waiting > 0) strip = (
    <div class="strip">
      <p><strong>{plural(waiting, 'utwór nie ma', 'utwory nie mają', 'utworów nie ma')} sprawdzonego roku.</strong> Spotify podaje datę wydania płyty, więc remastery bywają o wiele za nowe. {progress ? 'Najpierw skończę sprawdzać lata w innej grze.' : `Sprawdzenie zajmie około ${minutes(waiting)} min.`}</p>
      <button class="primary" disabled={!!progress} onClick={() => void check.start(game, cards, update)}>Sprawdź lata</button>
    </div>
  )
  else if (open > 0) strip = (
    <div class="strip">
      <p><strong>{plural(open, 'utwór czeka', 'utwory czekają', 'utworów czeka')} na Twoją decyzję o roku.</strong> Załatw to przed drukiem.</p>
      <button class="primary" onClick={() => setChoosing(true)}>Wybierz lata</button>
    </div>
  )

  return (
    <>
      {strip}
      {error && <p class="alert" role="alert">{error}</p>}
      {choosing && <YearsDialog cards={cards} years={years} update={update} edit={edit} removal={removal} onClose={() => setChoosing(false)} />}
    </>
  )
}

function YearsDialog({ cards, years, update, edit, removal, onClose }: Pick<Props, 'cards' | 'years' | 'update'> & Choosing & { onClose: () => void }) {
  const [listed, setListed] = useState(false)
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  const open = cards.filter((card) => !card.yearChecked && yearStatus(card, years).kind !== 'unchecked')

  const group = (matches: (card: Card) => boolean, change: (card: Card) => Card, name: string, text: string, button: string, label: string) => {
    const count = open.filter(matches).length
    return count > 0 && (
      <li class="group">
        <span><strong>{cardCount(count)} {name}</strong> {text}</span>
        <button onClick={() => update((list) => list.map((card) => (matches(card) && !card.yearChecked ? change(card) : card)), label)}>{button}</button>
      </li>
    )
  }
  const accept = (card: Card) => acceptYear(card, years[resultKey(card)])
  const groups = [
    group((card) => isSafeFix(card, years), accept, 'z pewnym, wcześniejszym rokiem.', 'To samo nagranie wyszło wcześniej niż płyta w Spotify.', 'Przyjmij', 'przyjęcie lat'),
    group((card) => isEarlierGuess(card, years), accept, 'z niepewnym, wcześniejszym rokiem.', 'Zgadzają się wykonawca i tytuł, ale rok bywa jeszcze za późny.', 'Przyjmij', 'przyjęcie niepewnych lat'),
    group((card) => yearStatus(card, years).kind === 'same', confirmYear, 'z tym samym rokiem w obu źródłach.', 'Dopasowane tylko po tytule.', 'Potwierdź', 'potwierdzenie lat'),
  ].filter(Boolean)

  return (
    <Dialog title="Wybierz lata" class="wide-dialog" onClose={onClose}>
      {!open.length && <p>Wszystkie lata są wybrane.</p>}
      {groups.length > 0 && (
        <>
          <p>Najszybciej całymi grupami. Nie zobaczysz wtedy tytułów ani lat, więc możesz potem grać.</p>
          <ul>{groups}</ul>
        </>
      )}
      {open.length > 0 && (
        <details open={listed} onToggle={(event) => setListed(event.currentTarget.open)}>
          <summary>Po jednym utworze, z tytułami ({open.length})</summary>
          {listed && <ul class="year-list">
            {open.map((card) => (
              <li key={card.id}>
                <span class="song"><strong>{card.title || card.id}</strong><span>{card.artist}</span></span>
                <span class="decide">
                  {card.year === null ? <button class="small" onClick={() => edit(card.id)}>Wpisz rok</button>
                    : revealed.has(card.id) ? <YearChoice card={card} years={years} choose={(change) => update((list) => list.map((c) => (c.id === card.id ? change(c) : c)), 'wybór roku')} />
                      : <span class="choice"><span class="hint">{STATUS_NAMES[yearStatus(card, years).kind]}</span><button class="small" onClick={() => setRevealed(new Set([...revealed, card.id]))}>Pokaż</button></span>}
                  <button class="round danger" aria-label={`Usuń kartę: ${card.title || card.id}`} title="Usuń kartę" onClick={() => removal.remove(card)}><Icon name="trash" /></button>
                </span>
              </li>
            ))}
          </ul>}
        </details>
      )}
      {removal.notice}
    </Dialog>
  )
}
