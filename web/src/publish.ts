import { parseDeck, serializeDeck, type Card } from './deck'
import { gameName, isGameId, type Game } from './storage'
import { NoAccess, readFile, writeFile, type Connection } from './sync'

// Publiczne gry: każda ma swój plik w osobnym, publicznym repozytorium, a spis jest w gry.json.
// Zapisuje je twórca swoim kluczem, a czyta każdy, bez klucza.

/** Właściciela podaje workflow, bo strona może mieć własną domenę. */
export const OWNER: string = import.meta.env.VITE_OWNER ?? ''
export const PUBLIC_REPO = 'hipster-gry'
const INDEX = 'gry.json'
const fileOf = (id: string) => `gra-${id}.json`

export interface PublicGame {
  id: string
  name: string
  count: number
}

/** Skrót treści udostępnionej gry albo pusty tekst, gdy gra została wycofana. */
export type Published = Record<string, string>

/** Strona pokazuje tylko gry jej właściciela, więc udostępniać może tylko on. */
export const canPublish = ({ repo }: Connection) => OWNER !== '' && repo.split('/')[0].toLowerCase() === OWNER.toLowerCase()

/** Karty bez roku nie nadają się do druku, więc ich nie udostępniam. Imion i tagów też nie, bo to prywatne notatki. */
export const publicCards = (cards: Card[]) => cards.filter((card) => card.selected && card.year !== null).map((card) => ({ ...card, addedBy: '', tags: [] }))

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Doprowadza publiczne repozytorium do stanu przełączników. Published to wynik poprzedniego razu:
 * gdy nic się nie zmieniło, funkcja o nic nie pyta GitHuba.
 */
export async function publishGames(own: Connection, games: Game[], published: Published): Promise<Published> {
  const wanted: Published = {}
  const files = new Map<string, { entry: PublicGame; text: string }>()
  for (const game of games) {
    const cards = publicCards(game.cards)
    if (game.shared && cards.length) {
      const text = serializeDeck(gameName(game), cards)
      files.set(game.id, { text, entry: { id: game.id, name: gameName(game), count: cards.length } })
      wanted[game.id] = await digest(text)
    } else if (game.shared !== undefined) wanted[game.id] = ''
  }
  const known = new Set([...Object.keys(wanted), ...Object.keys(published)])
  if ([...known].every((id) => wanted[id] === published[id])) return published

  const connection = { ...own, repo: `${OWNER}/${PUBLIC_REPO}` }
  // Repozytorium jest publiczne, a bez tego GitHub podpisałby zapis nazwiskiem z konta.
  const person = { name: 'Hipster', email: `noreply@${location.hostname}` }
  const write = (file: string, text: string | null, message: string, sha?: string) => writeFile(connection, file, text, message, sha, { author: person, committer: person })
  try {
    const index = await readFile(connection, INDEX)
    const listed = index ? parseIndex(index.text) : []
    for (const [id, { text }] of files) {
      if (wanted[id] === published[id] && listed.some((entry) => entry.id === id)) continue
      const old = await readFile(connection, fileOf(id))
      if (old?.text !== text) await write(fileOf(id), text, 'Publiczna gra', old?.sha)
    }
    // Spis zmienia się po dodaniu plików, a przed ich usunięciem, więc nigdy nie prowadzi donikąd.
    const text = JSON.stringify([...files.values()].map(({ entry }) => entry), null, 2) + '\n'
    if (index?.text !== text) await write(INDEX, text, 'Spis publicznych gier', index?.sha)
    for (const { id } of listed) {
      if (files.has(id)) continue
      const old = await readFile(connection, fileOf(id))
      if (old) await write(fileOf(id), null, 'Wycofanie gry', old.sha)
    }
  } catch (error) {
    if (error instanceof NoAccess) throw new Error(`Klucz nie ma dostępu do repozytorium ${PUBLIC_REPO}. Dodaj je w ustawieniach klucza na GitHubie.`)
    throw error
  }
  return wanted
}

function parseIndex(text: string): PublicGame[] {
  let list: unknown
  try {
    list = JSON.parse(text)
  } catch {}
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => (isGameId(String(entry?.id)) ? [{ id: String(entry.id), name: String(entry.name ?? ''), count: Number(entry.count) || 0 }] : []))
}

async function download(file: string): Promise<string | null> {
  const response = await fetch(`https://raw.githubusercontent.com/${OWNER}/${PUBLIC_REPO}/HEAD/${file}`).catch(() => {
    throw new Error('Brak połączenia z internetem. Spróbuj ponownie później.')
  })
  if (response.status === 404) return null
  if (response.status === 429) throw new Error('GitHub na chwilę wstrzymał pobieranie. Spróbuj ponownie za kilka minut.')
  if (!response.ok) throw new Error(`GitHub odpowiedział błędem ${response.status}.`)
  return response.text()
}

/** Spis publicznych gier. Dopóki nic nie udostępniono, nie ma nawet pliku. */
export async function loadPublicGames(): Promise<PublicGame[]> {
  const text = OWNER && (await download(INDEX))
  return text ? parseIndex(text) : []
}

export async function loadPublicGame(id: string): Promise<{ name: string; cards: Card[] }> {
  const text = OWNER && isGameId(id) && (await download(fileOf(id)))
  if (!text) throw new Error('Tej gry nie ma albo twórca przestał ją udostępniać.')
  const { name, cards } = parseDeck(text)
  return { name, cards: cards.map((card) => ({ ...card, selected: true, pinned: false })) }
}
