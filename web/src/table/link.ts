// Łączność ze stołem na telefonie DJ-a. Strona cały czas pyta o nowszy stan, a serwer odpowiada, gdy coś się zmieni.

export interface Seat {
  id: number
  name: string
  isHost: boolean
  /** Telefon tego gracza od kilku sekund się nie odzywa. */
  away: boolean
  /** Oś czasu, od najstarszej karty. */
  cards: Song[]
  /** W grze na punkty. */
  points: number
}

/** AXIS to układanie kart na osi czasu, MELODY to „Jaka to melodia?”, a SAMPLED „Who sampled?”. */
export type Mode = 'AXIS' | 'MELODY' | 'SAMPLED'

/** Odpowiedź w „Who sampled?”. Puste pole i brak roku oznaczają, że gracz nie wie. */
export interface Guess {
  artist: string
  album: string
  year?: number
}

/** Nazwy, które można wybrać przy wpisywaniu. */
export interface Hints {
  artists: string[]
  albums: string[]
}

/** Runda gry na punkty. Do odsłonięcia nie ma w niej dobrej odpowiedzi ani cudzych wyborów. */
export interface Quiz {
  rounds: number
  /** Spóźniony gracz odpowiada dopiero od następnej rundy. */
  taking: boolean
  /** Muzyka już ruszyła, więc można odpowiadać. */
  started: boolean
  /** Milisekundy, które minęły, gdy telefon DJ-a wysyłał ten stan. */
  elapsed: number
  limit: number
  running: boolean
  answered: number[]
  card?: Song
  results?: { player: number; points: number; choice?: number; guess?: Guess; hits?: { artist: number; album: number; year: number; first: number } }[]
  /** Brak, gdy DJ kazał poczekać. */
  nextIn?: number
  // Tylko „Jaka to melodia?”. Odpowiedzi pojawiają się razem z muzyką.
  choices?: { artist: string; title: string }[]
  yours?: number
  right?: number
  // Tylko „Who sampled?”.
  /** To, co ten gracz wpisał do tej pory. */
  guess?: Guess
  /** Album odsłoniętej karty i utwór, z którego jest sampel. */
  album?: string
  original?: Song
  /** DJ wyrzucił tę parę. */
  dropped?: boolean
}

export interface Song {
  artist: string
  title: string
  year: number
}

export interface GameInfo {
  id: string
  name: string
  count: number
}

export interface Library {
  games: GameInfo[]
  loading: boolean
  offline: boolean
  problem?: string
}

/** Stan stołu z punktu widzenia jednego gracza, taki jak TableView w apce. */
export interface TableView {
  version: number
  /** Brak oznacza, że ta osoba jeszcze się nie dosiadła. */
  you?: number
  isHost: boolean
  /** Link dla graczy. Dostaje go tylko DJ, i tylko gdy jego telefon jest w jakiejś sieci. */
  invite?: string
  /** Gry do wyboru. Też tylko dla DJ-a. */
  library?: Library
  game?: GameInfo
  mode: Mode
  /** Tyle kart na osi wygrywa. */
  goal: number
  /** Tyle utworów ma gra na punkty. */
  rounds: number
  /** Utwory do „Who sampled?”. Tylko dla DJ-a. */
  pairs?: { count: number; loading: boolean; problem?: string }
  phase: 'LOBBY' | 'GAME' | 'OVER'
  players: Seat[]
  /** Czyja kolej. */
  turn?: number
  /** Karta jest wylosowana i czeka na miejsce na osi. */
  listening: boolean
  /** Miejsce, nad którym zastanawia się gracz: tyle kart jest przed nim. */
  gap?: number
  /** Ostatnio położona karta. Gdy pasuje, jest już na osi, na miejscu gap. */
  reveal?: { player: number; gap: number; fits: boolean; card: Song }
  /** Numer losowania. */
  round: number
  left: number
  music: 'NONE' | 'LOADING' | 'PLAYING' | 'PAUSED' | 'ENDED' | 'FAILED'
  winners: number[]
  quiz?: Quiz
}

export type Move =
  | { type: 'join'; name: string }
  | { type: 'remove' | 'earlier' | 'later'; id: number }
  | { type: 'pick'; game: string }
  | { type: 'goal'; goal: number }
  | { type: 'mode'; mode: Mode }
  | { type: 'rounds'; rounds: number }
  | { type: 'answer'; round: number; choice: number }
  | ({ type: 'guess'; round: number; done: boolean } & Guess)
  | { type: 'next' | 'hold' | 'drop' | 'keep'; round: number }
  | { type: 'aim' | 'place'; gap: number }
  | { type: 'library' | 'start' | 'again' | 'draw' | 'skip' | 'toggle' | 'restart' }

export type Link =
  | { kind: 'connecting'; lost: boolean }
  /** at to chwila, w której przyszedł ten stan. Od niej liczę dalej czas rundy. */
  | { kind: 'open'; view: TableView; at: number; lost: boolean }
  /** Tego stołu już nie ma, np. DJ zaczął nową grę z nowym kodem. */
  | { kind: 'closed' }

const NAME = 'hipster-imie'
/** Serwer odpowiada najpóźniej po 10 sekundach. Dłuższa cisza to zerwane połączenie. */
const PATIENCE = 14_000
/** Po zerwaniu proszę o stan od razu, bez czekania na zmianę, więc cisza szybciej oznacza kolejną próbę. */
const RETRY_PATIENCE = 4_000
const RETRY = 1_500

/** W oknie prywatnym zapis bywa zablokowany. Wtedy gra działa, tylko nie pamięta gracza po zamknięciu strony. */
const memory = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {}
  },
}

export const rememberedName = () => memory.get(NAME) ?? ''

/** Link gracza ma po # kod stołu, a link DJ-a jeszcze jego klucz po ukośniku. */
export class TableLink {
  private readonly code: string
  private key: string | null
  private view: TableView | null = null
  private at = 0
  private request = new AbortController()
  private wakeUp: () => void = () => {}
  /** Zmienia się razem z kluczem. Odpowiedź na pytanie zadane przed zmianą jest już nieaktualna. */
  private epoch = 0
  private stopped = false
  private words: Hints | null = null

  constructor(hash: string, private readonly show: (link: Link) => void) {
    const [code = '', hostKey] = hash.replace(/^#/, '').split('/')
    this.code = code
    this.key = hostKey || memory.get(this.slot)
  }

  private get slot() {
    return `hipster-stol-${this.code}`
  }

  async follow() {
    let failures = 0
    while (!this.stopped) {
      const epoch = this.epoch
      const request = (this.request = new AbortController())
      const timer = setTimeout(() => request.abort(), failures ? RETRY_PATIENCE : PATIENCE)
      try {
        const response = await fetch(`stan?po=${failures ? 0 : (this.view?.version ?? 0)}`, { headers: this.headers(), signal: request.signal, cache: 'no-store' })
        if (response.status === 403) {
          this.stopped = true
          return this.show({ kind: 'closed' })
        }
        if (!response.ok) throw new Error(String(response.status))
        const view: TableView = await response.json()
        failures = 0
        if (epoch === this.epoch) this.accept(view)
      } catch {
        // Przerwane, bo gracz właśnie wrócił albo zmienił się klucz. Pytam od razu jeszcze raz.
        if (this.stopped || epoch !== this.epoch) continue
        failures++
        if (failures > 1) this.show(this.view ? { kind: 'open', view: this.view, at: this.at, lost: true } : { kind: 'connecting', lost: true })
        await new Promise<void>((resolve) => {
          this.wakeUp = resolve
          setTimeout(resolve, RETRY)
        })
      } finally {
        clearTimeout(timer)
      }
    }
  }

  /** Po odblokowaniu telefonu stare zapytanie często wisi bez odpowiedzi, więc zadaję nowe. */
  refresh() {
    this.epoch++
    this.request.abort()
    this.wakeUp()
  }

  /** Strona znika z ekranu na dobre. Przerwane zapytanie od razu mówi DJ-owi, że gracza nie ma. */
  leave() {
    this.request.abort()
  }

  stop() {
    this.stopped = true
    this.request.abort()
    this.wakeUp()
  }

  /** Wykonuje ruch. Gdy się nie uda, rzuca błąd z treścią dla gracza. */
  async send(move: Move): Promise<void> {
    let response: Response
    let answer: { error?: string; key?: string }
    try {
      response = await fetch('ruch', { method: 'POST', headers: this.headers(), body: JSON.stringify(move), signal: AbortSignal.timeout(8_000) })
      answer = await response.json()
    } catch {
      throw new Error('Nie ma połączenia z telefonem DJ-a. Spróbuj jeszcze raz.')
    }
    if (!response.ok) throw new Error(answer.error ?? 'Coś poszło nie tak. Spróbuj jeszcze raz.')
    if (move.type !== 'join') return this.accept(answer as TableView)
    this.key = answer.key!
    memory.set(this.slot, this.key)
    memory.set(NAME, move.name)
    this.view = null
    this.refresh()
  }

  /** Podpowiedzi są te same przez całą grę, więc pobieram je raz. */
  async hints(): Promise<Hints> {
    if (this.words) return this.words
    const response = await fetch('podpowiedzi', { headers: this.headers(), signal: AbortSignal.timeout(8_000) })
    if (!response.ok) throw new Error(String(response.status))
    return (this.words = await response.json())
  }

  private accept(view: TableView) {
    if (this.view && view.version < this.view.version) return
    this.view = view
    this.at = performance.now()
    this.show({ kind: 'open', view, at: this.at, lost: false })
  }

  private headers(): Record<string, string> {
    return this.key ? { 'X-Stol': this.code, 'X-Gracz': this.key } : { 'X-Stol': this.code }
  }
}
