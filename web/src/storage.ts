import type { Card } from './deck'
import { CARD_SIZES, DEFAULT_SETTINGS, PAPERS, type PrintSettings } from './layout'
import type { Connection, SharedState } from './sync'
import type { YearCache } from './years'

export interface Deck {
  name: string
  cards: Card[]
}

export const DECK_KEY = 'hipster:deck'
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

export const loadDeck = () => read<Deck>(DECK_KEY, { name: '', cards: [] })
export const saveDeck = (deck: Deck) => write(DECK_KEY, deck)
export const loadYears = () => read<YearCache>(YEARS_KEY, {})
export const saveYears = (years: YearCache) => write(YEARS_KEY, years)
export function loadPrint(): PrintSettings {
  const settings = { ...DEFAULT_SETTINGS, ...read<Partial<PrintSettings>>(PRINT_KEY, {}) }
  return settings.paper in PAPERS && CARD_SIZES.includes(settings.card) ? settings : DEFAULT_SETTINGS
}
export const savePrint = (settings: PrintSettings) => write(PRINT_KEY, settings)

const CONNECTION_KEY = 'hipster:github'
const SYNCED_KEY = 'hipster:synced'

export const loadConnection = () => read<Connection | null>(CONNECTION_KEY, null)
export const saveConnection = (connection: Connection) => write(CONNECTION_KEY, connection)
/** Stan z ostatniego zapisu na GitHubie. Nieaktualny byłby gorszy niż żaden, więc nieudany zapis go usuwa. */
export const loadSynced = () => read<SharedState | null>(SYNCED_KEY, null)
export const saveSynced = (state: SharedState) => void (write(SYNCED_KEY, state) || localStorage.removeItem(SYNCED_KEY))
export function forgetConnection() {
  localStorage.removeItem(CONNECTION_KEY)
  localStorage.removeItem(SYNCED_KEY)
}
