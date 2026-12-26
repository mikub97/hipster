import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Card } from '../src/deck'
import { checkConnection, merge, sameState, synchronize, type SharedState } from '../src/sync'

const id = (n: number) => String(n).padStart(22, 'A')
const card = (n: number, over: Partial<Card> = {}): Card => ({
  id: id(n), artist: `W${n}`, title: `Zażółć ${n}`, year: 2011, yearSource: 'spotify', yearChecked: false, addedBy: '', tags: [], selected: true, pinned: false, ...over,
})
const state = (cards: Card[], over: Partial<SharedState> = {}): SharedState => ({ name: 'Talia', cards, years: {}, ...over })
const checked = { year: 1975, yearSource: 'musicbrainz', yearChecked: true } as const
const connection = { repo: 'ktos/dane', token: 'klucz' }

describe('łączenie zmian z dwóch urządzeń', () => {
  const base = state([card(1), card(2), card(3)])

  it('zachowuje zmiany obu stron, także w tej samej karcie', () => {
    const local = state([card(1, checked), card(2), card(3, { tags: ['święta'] })])
    const remote = state([card(1, { addedBy: 'Ola' }), card(2, { ...checked, year: 1980 }), card(3)], { name: 'Nowa' })
    const merged = merge(base, local, remote)
    expect(merged.name).toBe('Nowa')
    expect(merged.cards).toEqual([card(1, { ...checked, addedBy: 'Ola' }), card(2, { ...checked, year: 1980 }), card(3, { tags: ['święta'] })])
  })
  it('sprawdzony rok wygrywa z niesprawdzonym, a tutejszy z tamtym', () => {
    const at = (local: Partial<Card>, remote: Partial<Card>, from: SharedState | null = base) => merge(from, state([card(1, local)]), state([card(1, remote)])).cards[0].year
    expect(at(checked, { year: 1999 })).toBe(1975)
    expect(at({ year: 1999 }, checked)).toBe(1975)
    expect(at({ ...checked, year: 1970 }, checked)).toBe(1970)
    // Pierwsze połączenie nowego urządzenia: brak wspólnej historii.
    expect(at({}, checked, null)).toBe(1975)
    expect(at(checked, {}, null)).toBe(1975)
  })
  it('usuwa kartę usuniętą, ale nie zmienioną po drugiej stronie', () => {
    const local = state([card(3)])
    const remote = state([card(1), card(2, checked), card(3), card(4)])
    expect(merge(base, local, remote).cards.map((c) => c.id)).toEqual([id(2), id(3), id(4)])
  })
  it('bez wspólnej historii niczego nie usuwa', () => {
    const merged = merge(null, state([card(1), card(5)], { name: '' }), state([card(2), card(1, { selected: false })]))
    expect(merged.cards.map((c) => [c.id, c.selected])).toEqual([[id(2), true], [id(1), false], [id(5), true]])
    expect(merged.name).toBe('Talia')
  })
  it('łączy wyniki z MusicBrainz i rozpoznaje brak zmian', () => {
    const result = (key: string) => ({ [key]: { key, year: 1975, sure: true } })
    const merged = merge(base, { ...base, years: result('a') }, { ...base, years: result('b') })
    expect(Object.keys(merged.years).sort()).toEqual(['a', 'b'])
    expect(sameState(merge(base, base, base), base)).toBe(true)
    expect(sameState(merged, base)).toBe(false)
  })
})

describe('GitHub', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** Udaje repozytorium z jednym plikiem, z kontrolą sha jak na GitHubie. */
  function fakeGitHub(initial: SharedState | null, { large = false, beforePut = () => {} } = {}) {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64').replace(/.{60}/g, '$&\n')
    const file = { content: initial && encode({ version: 1, ...initial }), sha: 1, puts: 0 }
    const read = () => JSON.parse(Buffer.from(file.content!, 'base64').toString()) as SharedState & { version: number }
    const write = (value: SharedState) => { file.content = encode({ version: 1, ...value }); file.sha++ }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).Authorization).toBe('Bearer klucz')
      expect(init.cache).toBe('no-store')
      if (init.method === 'PUT') {
        file.puts++
        beforePut()
        const body = JSON.parse(init.body as string)
        if (file.content && body.sha === undefined) return new Response('{}', { status: 422 })
        if (file.content && body.sha !== `${file.sha}`) return new Response('{}', { status: 409 })
        file.content = body.content
        file.sha++
        return Response.json({})
      }
      if (url.includes('/git/blobs/')) return new Response(Buffer.from(file.content!, 'base64').toString())
      if (!file.content) return new Response('{}', { status: 404 })
      return Response.json({ sha: `${file.sha}`, content: large ? '' : file.content, encoding: large ? 'none' : 'base64' })
    })
    return { file, read, write }
  }

  it('dane z jednego urządzenia pojawiają się na drugim', async () => {
    const server = fakeGitHub(null)
    const first = state([card(1, checked), card(2)])
    await synchronize(connection, () => null, () => first, () => { throw new Error('nic tu się nie zmieniło') })
    expect(server.read()).toMatchObject({ version: 1, name: 'Talia' })

    let second = state([], { name: '' })
    await synchronize(connection, () => null, () => second, (next) => (second = next))
    expect(sameState(second, first)).toBe(true)
    expect(server.file.puts, 'samo wczytanie niczego nie zapisuje').toBe(1)
  })

  it('zapis w tej samej chwili z dwóch urządzeń nie gubi żadnej zmiany', async () => {
    const base = state([card(1), card(2)])
    let raced = false
    const server = fakeGitHub(base, { beforePut: () => {
      if (!raced) server.write(state([card(1), card(2, checked), card(3)]))
      raced = true
    } })
    let local = state([card(1, checked), card(2)])
    await synchronize(connection, () => base, () => local, (next) => (local = next))
    const expected = state([card(1, checked), card(2, checked), card(3)])
    expect(sameState(local, expected)).toBe(true)
    expect(sameState(server.read(), expected)).toBe(true)
    expect(server.file.puts).toBe(2)
  })

  it('zmiana zrobiona podczas pobierania nie ginie', async () => {
    const base = state([card(1), card(2)])
    const server = fakeGitHub(state([card(1), card(2, checked)]))
    let local = base
    const running = synchronize(connection, () => base, () => local, (next) => (local = next))
    local = state([card(1, checked), card(2)])
    await running
    expect(server.read().cards.map((c) => c.yearChecked)).toEqual([true, true])
  })

  it('czyta plik większy niż 1 MB', async () => {
    fakeGitHub(state([card(1)]), { large: true })
    let local = state([])
    await synchronize(connection, () => null, () => local, (next) => (local = next))
    expect(local.cards).toHaveLength(1)
  })

  it('nie przyjmuje publicznego repozytorium, złego klucza ani złej nazwy', async () => {
    const answer = (body: object, status = 200) => vi.stubGlobal('fetch', async () => Response.json(body, { status }))
    answer({ private: false })
    await expect(checkConnection(connection)).rejects.toThrow(/publiczne/)
    answer({ private: true })
    await expect(checkConnection(connection)).resolves.toBeUndefined()
    await expect(checkConnection({ ...connection, repo: 'samo-dane' })).rejects.toThrow(/login\/nazwa/)
    answer({}, 401)
    await expect(checkConnection(connection)).rejects.toThrow(/klucza/)
    answer({}, 404)
    await expect(checkConnection(connection)).rejects.toThrow(/Nie widzę/)
  })
})
