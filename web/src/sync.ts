import { isTrackId, type Card } from './deck'
import type { YearCache } from './years'

// Zapis między urządzeniami: jeden plik w prywatnym repozytorium na GitHubie.
// Strona publiczna nie zna klucza dostępu, każdy wkleja własny.

/** Wszystko, co ma być takie samo na każdym urządzeniu. */
export interface SharedState {
  name: string
  cards: Card[]
  years: YearCache
}

export interface Connection {
  /** „login/nazwa”. */
  repo: string
  token: string
}

const API = 'https://api.github.com'
const FILE = 'hipster.json'
const VERSION = 1
const ATTEMPTS = 4

/** Pola, które zmieniają się razem. Rok bez informacji, czy jest sprawdzony, nie miałby sensu. */
const FIELDS: (keyof Card)[][] = [['artist'], ['title', 'originalTitle'], ['year', 'yearSource', 'yearChecked'], ['addedBy'], ['tags'], ['isrc'], ['selected'], ['pinned']]

const sameFields = (a: Card, b: Card, fields: (keyof Card)[]) => fields.every((field) => JSON.stringify(a[field]) === JSON.stringify(b[field]))
const sameCard = (a: Card, b: Card) => FIELDS.every((fields) => sameFields(a, b, fields))
const ids = (state: SharedState) => state.cards.map((card) => card.id).join()

export function sameState(a: SharedState, b: SharedState): boolean {
  if (a.name !== b.name || ids(a) !== ids(b) || !a.cards.every((card, index) => sameCard(card, b.cards[index]))) return false
  const keys = Object.keys(a.years)
  return keys.length === Object.keys(b.years).length && keys.every((key) => {
    const [x, y] = [a.years[key], b.years[key]]
    return y && x.year === y.year && x.sure === y.sure && x.recording === y.recording
  })
}

function mergeCard(base: Card | undefined, local: Card, remote: Card): Card {
  const merged = { ...remote }
  for (const fields of FIELDS) {
    if (sameFields(local, remote, fields)) continue
    let keepLocal: boolean
    if (base && sameFields(remote, base, fields)) keepLocal = true
    else if (base && sameFields(local, base, fields)) keepLocal = false
    // Obie strony zmieniły to samo. Sprawdzony rok wygrywa z niesprawdzonym.
    else if (fields.includes('yearChecked') && local.yearChecked !== remote.yearChecked) keepLocal = local.yearChecked
    // Bez wspólnej historii ważniejsze jest to, co już zapisano na serwerze.
    else keepLocal = base !== undefined || remote[fields[0]] === undefined
    if (keepLocal) for (const field of fields) Object.assign(merged, { [field]: local[field] })
  }
  return merged
}

/**
 * Łączy zmiany z dwóch urządzeń. Base to stan z ostatniego zapisu na tym urządzeniu:
 * dzięki niemu wiadomo, kto co zmienił i czy brak karty oznacza jej usunięcie.
 */
export function merge(base: SharedState | null, local: SharedState, remote: SharedState): SharedState {
  const index = (state: SharedState | null) => new Map(state?.cards.map((card) => [card.id, card]))
  const [before, here, there] = [index(base), index(local), index(remote)]
  // Kolejność zmienia ten, kto dodał albo przestawił karty. Przy obu zmianach wygrywa serwer.
  const order = base && ids(base) === ids(remote) ? [...here.keys(), ...there.keys()] : [...there.keys(), ...here.keys()]

  const cards: Card[] = []
  for (const id of new Set(order)) {
    const [old, mine, theirs] = [before.get(id), here.get(id), there.get(id)]
    if (mine && theirs) cards.push(mergeCard(old, mine, theirs))
    else {
      const left = (mine ?? theirs)!
      // Karta usunięta z jednej strony znika, chyba że po drugiej ktoś ją w międzyczasie zmienił.
      if (!old || !sameCard(left, old)) cards.push(left)
    }
  }
  const localName = base ? local.name !== base.name : !remote.name
  return { name: localName ? local.name : remote.name, cards, years: { ...remote.years, ...local.years } }
}

class Conflict extends Error {}

async function request(connection: Connection, path: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${API}/repos/${connection.repo}${path}`, {
      ...init,
      // GitHub pozwala przeglądarce pamiętać odpowiedź przez minutę, a tu liczy się aktualna.
      cache: 'no-store',
      headers: { Accept: accept, Authorization: `Bearer ${connection.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    })
  } catch {
    throw new Error('Brak połączenia z GitHubem. Zmiany są w tej przeglądarce, zapiszę je później.')
  }
  if (response.status === 401) throw new Error('GitHub nie przyjmuje klucza dostępu. Pewnie wygasł, więc utwórz nowy i połącz ponownie.')
  if (response.status === 403 && init.method === 'PUT') throw new Error('Ten klucz nie pozwala zapisywać. Ustaw w nim uprawnienie Contents: Read and write.')
  if (response.status === 403 || response.status === 429) throw new Error('GitHub odrzucił zapytanie, być może z powodu limitu. Spróbuję ponownie później.')
  return response
}

/** Sprawdza klucz i to, czy repozytorium jest prywatne, bo w pliku są odpowiedzi. */
export async function checkConnection(connection: Connection): Promise<void> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(connection.repo)) throw new Error('Podaj repozytorium w postaci login/nazwa.')
  const response = await request(connection, '')
  if (response.status === 404) throw new Error(`Nie widzę repozytorium ${connection.repo}. Sprawdź nazwę i to, czy klucz ma do niego dostęp.`)
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
  if (!(await response.json()).private) throw new Error(`Repozytorium ${connection.repo} jest publiczne, więc gracze zobaczyliby w nim lata. Wybierz prywatne.`)
}

async function pull(connection: Connection): Promise<{ state: SharedState | null; sha?: string }> {
  const response = await request(connection, `/contents/${FILE}`)
  if (response.status === 404) return { state: null }
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
  const { sha, content, encoding } = await response.json()
  let text: string
  if (encoding === 'base64') text = new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), (char) => char.charCodeAt(0)))
  // Plik większy niż 1 MB przychodzi bez treści i trzeba go pobrać osobno.
  else text = await (await request(connection, `/git/blobs/${sha}`, {}, 'application/vnd.github.raw+json')).text()

  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`Plik ${FILE} na GitHubie jest uszkodzony. Przywróć jego poprzednią wersję z historii repozytorium.`)
  }
  if (data?.version !== VERSION || !Array.isArray(data.cards)) throw new Error('Dane na GitHubie zapisała nowsza wersja strony. Odśwież stronę.')
  return { sha, state: { name: String(data.name ?? ''), cards: data.cards.filter((card: Card) => isTrackId(card?.id)), years: data.years ?? {} } }
}

async function push(connection: Connection, state: SharedState, sha?: string): Promise<void> {
  const bytes = new TextEncoder().encode(JSON.stringify({ version: VERSION, ...state }))
  let binary = ''
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  const response = await request(connection, `/contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: 'Zapis z generatora', content: btoa(binary), sha }) })
  // Ktoś zapisał w międzyczasie: 409 przy nieaktualnym sha, 422 przy jego braku.
  if (response.status === 409 || response.status === 422) throw new Conflict()
  if (response.status === 404) throw new Error(`Nie mogę zapisać w ${connection.repo}. Sprawdź, czy klucz ma uprawnienie Contents: Read and write.`)
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
}

/**
 * Pobiera zmiany z innych urządzeń, łączy je z tutejszymi i zapisuje wynik.
 * Funkcja local jest wołana dopiero po pobraniu, więc widzi też zmiany z ostatniej chwili.
 */
export async function synchronize(connection: Connection, base: () => SharedState | null, local: () => SharedState, apply: (state: SharedState) => void): Promise<SharedState> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { state: remote, sha } = await pull(connection)
    const mine = local()
    const merged = remote ? merge(base(), mine, remote) : mine
    if (!sameState(merged, mine)) apply(merged)
    if (remote && sameState(merged, remote)) return merged
    try {
      await push(connection, merged, sha)
      return merged
    } catch (error) {
      if (!(error instanceof Conflict)) throw error
      // Tutaj karty mają już zmiany z serwera, więc następne łączenie zaczyna się od nich.
      if (remote) base = () => remote
    }
  }
  throw new Error('Inne urządzenie zapisuje w tej samej chwili. Spróbuję ponownie później.')
}
