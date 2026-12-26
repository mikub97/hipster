import { withCleanTitle } from './normalize'

export type YearSource = 'spotify' | 'musicbrainz' | 'manual'

/** Karta w formacie pliku deck.json, wersja 1. */
export interface DeckCard {
  id: string
  artist: string
  title: string
  /** null, gdy Spotify nie podaje daty wydania. */
  year: number | null
  yearSource: YearSource
  yearChecked: boolean
  addedBy: string
  tags: string[]
}

/** Karta w edytorze. Dodatkowe pola zostają w przeglądarce i nie trafiają do deck.json. */
export interface Card extends DeckCard {
  isrc?: string
  /** Tytuł sprzed czyszczenia, żeby dało się je cofnąć. */
  originalTitle?: string
  /** Dawniej kartę można było odłożyć. Teraz false mają tylko karty odłożone przed tą zmianą. */
  selected: boolean
  /** Przypięta karta zostaje przy zmniejszaniu gry. */
  pinned: boolean
}

/** Utwór z importu, zanim stanie się kartą. */
export interface Track {
  id: string
  artist: string
  title: string
  year: number | null
  isrc?: string
  /** Konto Spotify, które dodało utwór do playlisty. */
  adder?: string
}

export interface Skipped {
  reason: 'podcast' | 'plik lokalny' | 'bez ID' | 'zły link' | 'nie znaleziono'
  what: string
}

export const MIN_YEAR = 1900
export const maxYear = () => new Date().getFullYear() + 1
export const isTrackId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id)
export const isYear = (year: unknown): year is number =>
  typeof year === 'number' && Number.isInteger(year) && year >= MIN_YEAR && year <= maxYear()
export const trackUrl = (id: string) => `https://open.spotify.com/track/${id}`
export const decadeOf = (year: number) => Math.floor(year / 10) * 10

/** Rok z daty w formacie RRRR, RRRR-MM albo RRRR-MM-DD. */
export function yearOf(date: string | null | undefined): number | null {
  const year = Number(/^\s*(\d{4})(?!\d)/.exec(date ?? '')?.[1])
  return isYear(year) ? year : null
}

/** Oddziela utwory, które ktoś usunął z gry, żeby nie wróciły bez pytania razem z resztą playlisty. */
export function splitRemoved(tracks: Track[], removed: string[] = []): { fresh: Track[]; gone: Track[] } {
  const ids = new Set(removed)
  return { fresh: tracks.filter((track) => !ids.has(track.id)), gone: tracks.filter((track) => ids.has(track.id)) }
}

export function addTracks(cards: Card[], tracks: Track[], person: string) {
  // Gdy playlistę tworzyło kilka kont, a nie podano osoby, podpowiada ją konto.
  const useAdder = !person && new Set(tracks.map((t) => t.adder).filter(Boolean)).size > 1
  const byId = new Map(cards.map((card) => [card.id, card]))
  let added = 0
  let repeated = 0
  for (const track of tracks) {
    const existing = byId.get(track.id)
    if (existing) {
      // Karta odłożona dawniej wraca do gry, skoro ktoś znowu ją importuje.
      existing.selected ? repeated++ : added++
      if (!existing.selected || (!existing.isrc && track.isrc)) byId.set(track.id, { ...existing, selected: true, isrc: existing.isrc ?? track.isrc })
      continue
    }
    added++
    byId.set(track.id, withCleanTitle<Card>({
      id: track.id,
      artist: track.artist,
      title: track.title,
      year: track.year,
      yearSource: 'spotify',
      yearChecked: false,
      addedBy: person || (useAdder ? (track.adder ?? '') : ''),
      tags: [],
      isrc: track.isrc || undefined,
      selected: true,
      pinned: false,
    }))
  }
  return { cards: [...byId.values()], added, repeated }
}

/** Wczytany plik ma pierwszeństwo, bo zawiera ręczne poprawki. */
export function mergeDeck(cards: Card[], deck: DeckCard[]) {
  const byId = new Map(cards.map((card) => [card.id, card]))
  let added = 0
  let updated = 0
  for (const card of deck) {
    const existing = byId.get(card.id)
    existing ? updated++ : added++
    byId.set(card.id, withCleanTitle<Card>({ pinned: false, ...existing, ...card, originalTitle: undefined, selected: true }))
  }
  return { cards: [...byId.values()], added, updated }
}

export function serializeDeck(name: string, cards: Card[]): string {
  const deck = {
    version: 1,
    name,
    cards: cards.map(({ id, artist, title, year, yearSource, yearChecked, addedBy, tags }): DeckCard => ({
      id, artist, title, year, yearSource, yearChecked, addedBy, tags,
    })),
  }
  return JSON.stringify(deck, null, 2) + '\n'
}

export function parseDeck(text: string): { name: string; cards: DeckCard[]; skipped: Skipped[] } {
  let data: any
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('To nie jest poprawny plik deck.json: nie da się go odczytać.')
  }
  if (!Array.isArray(data?.cards)) throw new Error('To nie jest plik gry: brakuje w nim listy kart.')
  if (data.version !== 1) throw new Error(`Ta gra ma nieobsługiwaną wersję formatu (${data.version ?? 'brak'}). Obsługuję wersję 1.`)

  const cards: DeckCard[] = []
  const skipped: Skipped[] = []
  for (const raw of data.cards) {
    if (!isTrackId(raw?.id)) {
      skipped.push({ reason: 'bez ID', what: [raw?.artist, raw?.title].filter(Boolean).join(' – ') || '(pusta karta)' })
      continue
    }
    const year = isYear(raw.year) ? raw.year : null
    cards.push({
      id: raw.id,
      artist: String(raw.artist ?? ''),
      title: String(raw.title ?? ''),
      year,
      yearSource: ['spotify', 'musicbrainz', 'manual'].includes(raw.yearSource) ? raw.yearSource : 'manual',
      yearChecked: raw.yearChecked === true && year !== null,
      addedBy: String(raw.addedBy ?? ''),
      tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    })
  }
  return { name: String(data.name ?? ''), cards, skipped }
}
