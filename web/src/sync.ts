import { isTrackId, type Card } from './deck'
import { isGameId, MAIN_GAME } from './storage'
import type { YearCache } from './years'

// Zapis między urządzeniami: każda gra ma swój plik w prywatnym repozytorium na GitHubie.
// Strona publiczna nie zna klucza dostępu, każdy wkleja własny.

/** Wszystko, co ma być takie samo na każdym urządzeniu. Wyniki z MusicBrainz są wspólne, więc leżą tylko w pliku pierwszej gry. */
export interface SharedState {
  name: string
  cards: Card[]
  years: YearCache
  /** Id kart usuniętych na stałe. Nie ma go, gdy nikt nic nie usunął. */
  removed?: string[]
  /** Czy gra jest publiczna. */
  shared?: boolean
}

export interface Connection {
  /** „login/nazwa”. */
  repo: string
  token: string
}

const API = 'https://api.github.com'
const MAIN_FILE = 'hipster.json'
const fileOf = (id: string) => (id === MAIN_GAME ? MAIN_FILE : `gra-${id}.json`)
const VERSION = 1
const ATTEMPTS = 4

/** Pola, które zmieniają się razem. Rok bez informacji, czy jest sprawdzony, nie miałby sensu. */
const FIELDS: (keyof Card)[][] = [['artist'], ['title', 'originalTitle'], ['year', 'yearSource', 'yearChecked'], ['addedBy'], ['tags'], ['isrc'], ['selected'], ['pinned']]

const sameFields = (a: Card, b: Card, fields: (keyof Card)[]) => fields.every((field) => JSON.stringify(a[field]) === JSON.stringify(b[field]))
const sameCard = (a: Card, b: Card) => FIELDS.every((fields) => sameFields(a, b, fields))
const ids = (state: SharedState) => state.cards.map((card) => card.id).join()
const removedIds = (state: SharedState) => [...(state.removed ?? [])].sort().join()

export function sameState(a: SharedState, b: SharedState): boolean {
  if (a.name !== b.name || a.shared !== b.shared || ids(a) !== ids(b) || removedIds(a) !== removedIds(b) || !a.cards.every((card, index) => sameCard(card, b.cards[index]))) return false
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
  // Lista usuniętych łączy się tak samo jak karty. Karta, która wróciła, już na niej nie jest.
  const kept = new Set(cards.map((card) => card.id))
  const [wasGone, goneHere, goneThere] = [base, local, remote].map((state) => new Set(state?.removed))
  const removed = [...new Set([...goneThere, ...goneHere])].filter((id) => !kept.has(id) && ((goneHere.has(id) && goneThere.has(id)) || !wasGone.has(id)))
  const localName = base ? local.name !== base.name : !remote.name
  // Strona sprzed tej funkcji gubi to pole, więc jego brak na serwerze nic nie znaczy.
  const localShared = remote.shared === undefined || (base !== null && local.shared !== base.shared)
  return {
    name: localName ? local.name : remote.name, cards, years: { ...remote.years, ...local.years },
    removed: removed.length ? removed : undefined, shared: localShared ? local.shared : remote.shared,
  }
}

class Conflict extends Error {}
/** Klucz jest dobry, ale nie wolno mu pisać w tym repozytorium. */
export class NoAccess extends Error {}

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
    throw new Error('Brak połączenia z GitHubem. Sprawdź internet.')
  }
  if (response.status === 401) throw new Error('GitHub nie przyjmuje klucza dostępu. Pewnie wygasł, więc utwórz nowy i połącz ponownie.')
  if (response.status === 403 && init.method) throw new NoAccess('Ten klucz nie pozwala zapisywać. Ustaw w nim uprawnienie Contents: Read and write.')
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

export async function readFile(connection: Connection, file: string): Promise<{ text: string; sha: string } | null> {
  const response = await request(connection, `/contents/${file}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
  const { sha, content, encoding } = await response.json()
  if (encoding === 'base64') return { sha, text: new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), (char) => char.charCodeAt(0))) }
  // Plik większy niż 1 MB przychodzi bez treści i trzeba go pobrać osobno.
  return { sha, text: await (await request(connection, `/git/blobs/${sha}`, {}, 'application/vnd.github.raw+json')).text() }
}

/** Zapisuje albo, przy text równym null, usuwa plik. Extra to dodatkowe pola zapytania. */
export async function writeFile(connection: Connection, file: string, text: string | null, message: string, sha?: string, extra = {}): Promise<void> {
  let content: string | undefined
  if (text !== null) {
    const bytes = new TextEncoder().encode(text)
    let binary = ''
    for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
    content = btoa(binary)
  }
  const response = await request(connection, `/contents/${file}`, { method: text === null ? 'DELETE' : 'PUT', body: JSON.stringify({ message, content, sha, ...extra }) })
  // Ktoś zapisał w międzyczasie: 409 przy nieaktualnym sha, 422 przy jego braku.
  if (response.status === 409 || response.status === 422) throw new Conflict('Inne urządzenie zapisuje w tej samej chwili. Spróbuję ponownie później.')
  if (response.status === 404) throw new NoAccess(`Nie mogę zapisać w ${connection.repo}. Sprawdź, czy klucz ma uprawnienie Contents: Read and write.`)
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
}

async function pull(connection: Connection, file: string): Promise<{ state: SharedState | null; sha?: string }> {
  const found = await readFile(connection, file)
  if (!found) return { state: null }
  let data
  try {
    data = JSON.parse(found.text)
  } catch {
    throw new Error(`Plik ${file} na GitHubie jest uszkodzony. Przywróć jego poprzednią wersję z historii repozytorium.`)
  }
  if (data?.version !== VERSION || !Array.isArray(data.cards)) throw new Error('Dane na GitHubie zapisała nowsza wersja strony. Odśwież stronę.')
  return {
    sha: found.sha,
    state: {
      name: String(data.name ?? ''), cards: data.cards.filter((card: Card) => isTrackId(card?.id)), years: data.years ?? {},
      removed: Array.isArray(data.removed) ? data.removed.filter(isTrackId) : undefined,
      shared: typeof data.shared === 'boolean' ? data.shared : undefined,
    },
  }
}

const push = (connection: Connection, file: string, state: SharedState, sha?: string) =>
  writeFile(connection, file, JSON.stringify({ version: VERSION, ...state }), 'Zapis z generatora', sha)

/**
 * Pobiera zmiany z innych urządzeń, łączy je z tutejszymi i zapisuje wynik.
 * Funkcja local jest wołana dopiero po pobraniu, więc widzi też zmiany z ostatniej chwili.
 */
export async function synchronize(connection: Connection, base: () => SharedState | null, local: () => SharedState, apply: (state: SharedState) => void, id = MAIN_GAME): Promise<SharedState> {
  const file = fileOf(id)
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { state: remote, sha } = await pull(connection, file)
    const mine = local()
    const merged = remote ? merge(base(), mine, remote) : mine
    if (!sameState(merged, mine)) apply(merged)
    if (remote && sameState(merged, remote)) return merged
    try {
      await push(connection, file, merged, sha)
      return merged
    } catch (error) {
      if (!(error instanceof Conflict)) throw error
      // Tutaj karty mają już zmiany z serwera, więc następne łączenie zaczyna się od nich.
      if (remote) base = () => remote
    }
  }
  throw new Error('Inne urządzenie zapisuje w tej samej chwili. Spróbuję ponownie później.')
}

/** Id gier zapisanych na GitHubie. */
export async function listGames(connection: Connection): Promise<string[]> {
  const response = await request(connection, '/contents/')
  if (response.status === 404) {
    // Tak samo odpowiada puste repozytorium i takie, do którego klucz stracił dostęp. Drugi przypadek to błąd, a nie brak gier.
    await checkConnection(connection)
    return []
  }
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
  const files: { name: string }[] = await response.json()
  return files.flatMap(({ name }) => (name === MAIN_FILE ? [MAIN_GAME] : (/^gra-(.+)\.json$/.exec(name)?.slice(1) ?? []))).filter(isGameId)
}

/** Usuwa grę z GitHuba. Zwraca false i niczego nie usuwa, gdy inne urządzenie zmieniło ją po ostatnim połączeniu. */
export async function deleteGame(connection: Connection, id: string, base: SharedState | null): Promise<boolean> {
  const { state, sha } = await pull(connection, fileOf(id))
  if (!state) return true
  if (!base || !sameGame(state, base)) return false
  const response = await request(connection, `/contents/${fileOf(id)}`, { method: 'DELETE', body: JSON.stringify({ message: 'Usunięcie gry', sha }) })
  if (response.status === 409) return false
  if (!response.ok && response.status !== 404) throw new Error(`Nie udało się usunąć gry z GitHuba (błąd ${response.status}).`)
  return true
}

/** Te same karty i nazwa, bez względu na wyniki z MusicBrainz. */
export const sameGame = (a: SharedState, b: SharedState) => sameState({ ...a, years: {} }, { ...b, years: {} })

export interface GameStore {
  ids: () => string[]
  read: (id: string) => SharedState
  /** Zapisuje stan po połączeniu. Dodaje grę, której tu jeszcze nie ma. */
  apply: (id: string, state: SharedState) => void
  drop: (id: string) => void
  synced: { load: (id: string) => SharedState | null; save: (id: string, state: SharedState) => void; forget: (id: string) => void }
  deleted: { load: () => string[]; save: (ids: string[]) => void }
}

/** Uzgadnia, które gry istnieją, i zwraca id tych, które trzeba potem połączyć. */
async function matchGames(connection: Connection, store: GameStore): Promise<string[]> {
  const there = new Set(await listGames(connection))
  for (const id of store.deleted.load()) {
    if (there.has(id) && (await deleteGame(connection, id, store.synced.load(id)))) there.delete(id)
    // Gra zmieniona w międzyczasie na innym urządzeniu wraca, tak samo jak zmieniona karta.
    store.synced.forget(id)
    store.deleted.save(store.deleted.load().filter((other) => other !== id))
  }
  for (const id of store.ids()) {
    if (id === MAIN_GAME || there.has(id)) continue
    const base = store.synced.load(id)
    if (!base) continue
    // Pliku już nie ma, więc usunęło go inne urządzenie. Gra zmieniona tutaj zostaje i zapisze się od nowa.
    // Bez pliku pierwszej gry to repozytorium zaczęte od nowa, a wtedy nic nie zostało usunięte celowo.
    if (there.has(MAIN_GAME) && sameGame(base, store.read(id))) store.drop(id)
    store.synced.forget(id)
  }
  return [...new Set([...store.ids(), ...there])]
}

/** Łączy wszystkie gry, także dodane i usunięte na innych urządzeniach. */
export async function syncGames(connection: Connection, store: GameStore): Promise<void> {
  for (const id of await matchGames(connection, store)) {
    if (store.deleted.load().includes(id)) continue
    const known = store.ids().includes(id)
    const state = await synchronize(connection, () => store.synced.load(id), () => store.read(id), (next) => {
      // Gra usunięta tutaj w trakcie łączenia nie może wrócić.
      if (!known || store.ids().includes(id)) store.apply(id, next)
    }, id)
    if (store.ids().includes(id)) store.synced.save(id, state)
  }
}
