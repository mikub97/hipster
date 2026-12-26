import type { Card } from './deck'
import { CARD_SIZES, DEFAULT_SETTINGS, PAPERS, type PrintSettings } from './layout'
import type { Published } from './publish'
import type { Connection, SharedState } from './sync'
import type { YearCache } from './years'

export interface Deck {
  name: string
  cards: Card[]
  /** Id kart usuniętych na stałe. Bez nich ta sama playlista dodałaby je znowu. */
  removed?: string[]
  /** Czy gra jest publiczna. Bez wartości, dopóki nikt nie dotknął przełącznika. */
  shared?: boolean
}

/** Podmienia karty i zapamiętuje te, które przy tym zniknęły. */
export function withCards<T extends Deck>(deck: T, cards: Card[]): T {
  const left = new Set(cards.map((card) => card.id))
  const removed = [...new Set([...(deck.removed ?? []), ...deck.cards.map((card) => card.id)])].filter((id) => !left.has(id))
  return { ...deck, cards, removed: removed.length ? removed : undefined }
}

/** Gra to osobna edycja z własną listą kart, np. „Hipster Hip Hop”. */
export interface Game extends Deck {
  id: string
}

/** Pierwsza gra. Zostaje pod starym kluczem i w starym pliku, więc jej danych nie trzeba przenosić. */
export const MAIN_GAME = 'hipster'
export const isGameId = (id: string) => /^[a-z0-9-]{1,40}$/.test(id)
/** Nazwa do pokazania. Pierwsza gra mogła powstać bez nazwy. */
export const gameName = (game: Deck & { id?: string }) => game.name.trim() || (game.id === MAIN_GAME ? 'Hipster' : 'Gra bez nazwy')

export const DECK_KEY = 'hipster:deck'
/** Id gier poza pierwszą, w kolejności dodania. */
export const GAMES_KEY = 'hipster:games'
const DELETED_KEY = 'hipster:deleted'
const YEARS_KEY = 'hipster:years'
const PRINT_KEY = 'hipster:print'

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}

/** Zwraca false, gdy przeglądarka nie pozwala zapisać danych albo brakuje w niej miejsca. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

const keyOf = (key: string, id: string) => (id === MAIN_GAME ? key : `${key}:${id}`)
const otherGames = () => read<string[]>(GAMES_KEY, []).filter((id) => isGameId(id) && id !== MAIN_GAME)

export const loadGames = (): Game[] =>
  [MAIN_GAME, ...new Set(otherGames())].map((id) => ({ ...read<Deck>(keyOf(DECK_KEY, id), { name: '', cards: [] }), id }))

export function saveGame({ id, name, cards, removed, shared }: Game): boolean {
  const known = otherGames()
  return write(keyOf(DECK_KEY, id), { name, cards, removed, shared }) && (id === MAIN_GAME || known.includes(id) || write(GAMES_KEY, [...known, id]))
}

export function removeGame(id: string) {
  if (id === MAIN_GAME) return
  write(GAMES_KEY, otherGames().filter((other) => other !== id))
  localStorage.removeItem(keyOf(DECK_KEY, id))
}

/** Gry usunięte tutaj, których usunięcie trzeba jeszcze przekazać na GitHuba. */
export const loadDeleted = () => read<string[]>(DELETED_KEY, [])
export const saveDeleted = (ids: string[]) => void write(DELETED_KEY, ids)

/** Czy w tej przeglądarce ktoś już tworzył talię. */
export const hasOwnDeck = () => [DECK_KEY, GAMES_KEY].some((key) => localStorage.getItem(key) !== null)

export const loadYears = () => read<YearCache>(YEARS_KEY, {})
export const saveYears = (years: YearCache) => write(YEARS_KEY, years)
export function loadPrint(): PrintSettings {
  const settings = { ...DEFAULT_SETTINGS, ...read<Partial<PrintSettings>>(PRINT_KEY, {}) }
  return settings.paper in PAPERS && CARD_SIZES.includes(settings.card) ? settings : DEFAULT_SETTINGS
}
export const savePrint = (settings: PrintSettings) => write(PRINT_KEY, settings)

const LIMITS_KEY = 'hipster:limits'
const DEFAULT_LIMITS = { perArtist: '2', perDecade: '', perPerson: '' }
/** Limity losowania, tak jak wpisał je użytkownik. Puste pole to brak limitu. */
export const loadLimits = () => ({ ...DEFAULT_LIMITS, ...read<Partial<typeof DEFAULT_LIMITS>>(LIMITS_KEY, {}) })
export const saveLimits = (limits: typeof DEFAULT_LIMITS) => void write(LIMITS_KEY, limits)

const CONNECTION_KEY = 'hipster:github'
const SYNCED_KEY = 'hipster:synced'
const PUBLISHED_KEY = 'hipster:published'

export const loadConnection = () => read<Connection | null>(CONNECTION_KEY, null)
export const saveConnection = (connection: Connection) => write(CONNECTION_KEY, connection)
/** Stan gry z ostatniego zapisu na GitHubie. Nieaktualny byłby gorszy niż żaden, więc nieudany zapis go usuwa. */
export const loadSynced = (id: string) => read<SharedState | null>(keyOf(SYNCED_KEY, id), null)
export const saveSynced = (id: string, state: SharedState) => void (write(keyOf(SYNCED_KEY, id), state) || forgetSynced(id))
export const forgetSynced = (id: string) => localStorage.removeItem(keyOf(SYNCED_KEY, id))
/** Co ostatnio udostępniono z tej przeglądarki. */
export const loadPublished = () => read<Published>(PUBLISHED_KEY, {})
export const savePublished = (published: Published) => void write(PUBLISHED_KEY, published)
export function forgetConnection() {
  for (const key of Object.keys(localStorage)) if (key === SYNCED_KEY || key.startsWith(`${SYNCED_KEY}:`)) localStorage.removeItem(key)
  localStorage.removeItem(CONNECTION_KEY)
  localStorage.removeItem(DELETED_KEY)
  localStorage.removeItem(PUBLISHED_KEY)
}

const PLACE_KEY = 'hipster:place'
/** Logowanie w Spotify wraca zawsze na stronę główną. Dzięki temu wiadomo, do której gry i kroku wrócić. */
export const rememberPlace = () => void write(PLACE_KEY, location.hash)
export function takePlace(): string {
  const place = read<string>(PLACE_KEY, '')
  localStorage.removeItem(PLACE_KEY)
  return place
}
