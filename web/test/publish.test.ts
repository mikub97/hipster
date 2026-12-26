import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Card } from '../src/deck'
import type { Game } from '../src/storage'

const id = (n: number) => String(n).padStart(22, 'A')
const card = (n: number, over: Partial<Card> = {}): Card => ({
  id: id(n), artist: `W${n}`, title: `Zażółć ${n}`, year: 1950 + n, yearSource: 'spotify', yearChecked: true, addedBy: 'Ola', tags: ['prywatny'], selected: true, pinned: false, ...over,
})
const game = (name: string, over: Partial<Game> = {}): Game => ({ id: name.toLowerCase(), name, cards: [card(1), card(2)], ...over })
const own = { repo: 'Ktos/dane', token: 'klucz' }

const files = new Map<string, { text: string; sha: string }>()
let log: string[] = []
let bodies: any[] = []
let allowed = true
let publish: typeof import('../src/publish')

beforeEach(async () => {
  files.clear()
  log = []
  bodies = []
  allowed = true
  vi.resetModules()
  vi.stubEnv('VITE_OWNER', 'ktos')
  vi.stubGlobal('location', { hostname: 'przyklad.pl' })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const raw = url.split('ktos/hipster-gry/HEAD/')[1]
    if (raw) return files.has(raw) ? new Response(files.get(raw)!.text) : new Response('', { status: 404 })
    const name = url.split('/repos/ktos/hipster-gry/contents/')[1]
    if (!name) throw new Error(`Zapytanie w złe miejsce: ${url}`)
    log.push(`${init.method ?? 'GET'} ${name}`)
    const file = files.get(name)
    if (!init.method) return file ? Response.json({ sha: file.sha, encoding: 'base64', content: Buffer.from(file.text).toString('base64') }) : new Response('{}', { status: 404 })
    if (!allowed) return new Response('{}', { status: 403 })
    const body = JSON.parse(init.body as string)
    bodies.push(body)
    if (file?.sha !== body.sha) return new Response('{}', { status: 409 })
    if (init.method === 'DELETE') files.delete(name)
    else files.set(name, { text: Buffer.from(body.content, 'base64').toString(), sha: `s${log.length}` })
    return Response.json({})
  })
  publish = await import('../src/publish')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('bez udostępnionych gier o nic nie pyta', async () => {
  expect(await publish.publishGames(own, [game('A'), game('B')], {})).toEqual({})
  expect(log).toEqual([])
})

it('udostępnia grę bez prywatnych danych i kart, których nie da się wydrukować', async () => {
  const cards = [card(1), card(2, { year: null }), card(3, { selected: false }), card(4)]
  await publish.publishGames(own, [game('Rock', { shared: true, cards, removed: [id(9)] }), game('Tajna')], {})
  expect([...files.keys()].sort()).toEqual(['gra-rock.json', 'gry.json'])
  const all = [...files.values()].map(({ text }) => text).join()
  expect(all).not.toMatch(/Ola|prywatny|Tajna/)
  expect(all).not.toContain(id(9))
  expect(await publish.loadPublicGames()).toEqual([{ id: 'rock', name: 'Rock', count: 2 }])
  expect((await publish.loadPublicGame('rock')).cards.map((c) => [c.id, c.title, c.year])).toEqual([[id(1), 'Zażółć 1', 1951], [id(4), 'Zażółć 4', 1954]])
})

it('nie podpisuje publicznego zapisu nazwiskiem z konta', async () => {
  await publish.publishGames(own, [game('A', { shared: true })], {})
  for (const body of bodies) expect([body.author, body.committer]).toEqual([{ name: 'Hipster', email: 'noreply@przyklad.pl' }, { name: 'Hipster', email: 'noreply@przyklad.pl' }])
})

it('zapisuje tylko to, co się zmieniło', async () => {
  const games = [game('A', { shared: true }), game('B', { shared: true })]
  const published = await publish.publishGames(own, games, {})
  log = []
  expect(await publish.publishGames(own, games, published)).toEqual(published)
  expect(log).toEqual([])
  await publish.publishGames(own, [games[0], { ...games[1], cards: [card(1, { title: 'Nowy' }), card(2)] }], published)
  expect(log.filter((line) => !line.startsWith('GET'))).toEqual(['PUT gra-b.json'])
  // Drugie urządzenie nie wie, co udostępniono, ale widzi, że wszystko jest już na miejscu.
  log = []
  await publish.publishGames(own, [games[0], { ...games[1], cards: [card(1, { title: 'Nowy' }), card(2)] }], {})
  expect(log.filter((line) => !line.startsWith('GET'))).toEqual([])
})

it('wycofuje grę po wyłączeniu przełącznika, także z innego urządzenia, i po usunięciu', async () => {
  const [a, b] = [game('A', { shared: true }), game('B', { shared: true })]
  const published = await publish.publishGames(own, [a, b], {})
  await publish.publishGames(own, [{ ...a, shared: false }, b], {})
  expect([...files.keys()].sort()).toEqual(['gra-b.json', 'gry.json'])
  await expect(publish.loadPublicGame('a')).rejects.toThrow('Tej gry nie ma')
  await publish.publishGames(own, [{ ...a, shared: false }], published)
  expect([...files.keys()]).toEqual(['gry.json'])
  expect(await publish.loadPublicGames()).toEqual([])
})

it('mówi, co zrobić, gdy klucz nie obejmuje publicznego repozytorium', async () => {
  allowed = false
  await expect(publish.publishGames(own, [game('A', { shared: true })], {})).rejects.toThrow('Klucz nie ma dostępu do repozytorium hipster-gry')
})

it('pozwala udostępniać tylko właścicielowi strony', () => {
  expect(publish.canPublish(own)).toBe(true)
  expect(publish.canPublish({ ...own, repo: 'inny/dane' })).toBe(false)
})

it('przed pierwszym udostępnieniem spis jest pusty, a uszkodzony niczego nie psuje', async () => {
  expect(await publish.loadPublicGames()).toEqual([])
  files.set('gry.json', { text: '{zepsuty', sha: 'x' })
  expect(await publish.loadPublicGames()).toEqual([])
})
