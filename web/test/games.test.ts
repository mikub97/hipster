import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REMOVED, withoutRemoved, type Card } from '../src/deck'
import { resizeDeck } from '../src/resize'
import { forgetConnection, forgetSynced, hasOwnDeck, loadDeleted, loadGames, loadSynced, loadYears, MAIN_GAME, removeGame, saveDeleted, saveGame, saveSynced, saveYears, withCards, type Deck, type Game } from '../src/storage'
import { syncGames, type GameStore } from '../src/sync'

const id = (n: number) => String(n).padStart(22, 'A')
const card = (n: number, over: Partial<Card> = {}): Card => ({
  id: id(n), artist: `W${n}`, title: `Zażółć ${n}`, year: 1950 + n, yearSource: 'spotify', yearChecked: false, addedBy: '', tags: [], selected: true, pinned: false, ...over,
})
const connection = { repo: 'ktos/dane', token: 'klucz' }

/** Osobna przeglądarka: własny localStorage, przełączany przy każdym użyciu. */
function browser(initial: Record<string, unknown> = {}) {
  const data: Record<string, string> = Object.fromEntries(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]))
  const hidden = (value: unknown) => ({ value, enumerable: false })
  Object.defineProperties(data, {
    getItem: hidden((key: string) => (Object.hasOwn(data, key) ? data[key] : null)),
    setItem: hidden((key: string, value: string) => void (data[key] = value)),
    removeItem: hidden((key: string) => void delete data[key]),
  })
  const use = () => vi.stubGlobal('localStorage', data)
  const store: GameStore = {
    ids: () => loadGames().map((game) => game.id),
    read(id) {
      const { name, cards, removed }: Deck = loadGames().find((game) => game.id === id) ?? loadSynced(id) ?? { name: '', cards: [] }
      return { name, cards, removed, years: id === MAIN_GAME ? loadYears() : {} }
    },
    apply(id, { name, cards, years, removed }) {
      saveGame({ id, name, cards, removed })
      if (id === MAIN_GAME) saveYears(years)
    },
    drop: removeGame,
    synced: { load: loadSynced, save: saveSynced, forget: forgetSynced },
    deleted: { load: loadDeleted, save: saveDeleted },
  }
  return {
    data,
    run: <T>(work: () => T): T => { use(); return work() },
    sync: async () => { use(); await syncGames(connection, store) },
    game: (id: string): Game | undefined => { use(); return loadGames().find((game) => game.id === id) },
    remove(id: string) { use(); if (loadSynced(id)) saveDeleted([...loadDeleted(), id]); removeGame(id) },
  }
}

/** Udaje prywatne repozytorium z wieloma plikami i kontrolą sha. */
function fakeGitHub(initial: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64')
  const files = new Map(Object.entries(initial).map(([name, value], index) => [name, { content: encode(value), sha: `s${index}` }]))
  const log: string[] = []
  let next = 100
  const server = { files, log, access: true, read: (name: string) => JSON.parse(Buffer.from(files.get(name)!.content, 'base64').toString()) }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const name = url.split('/contents/')[1]
    // GitHub ukrywa prywatne repozytorium przed kluczem bez dostępu, a pustemu nie podaje listy plików.
    if (!server.access || (name === '' && !files.size)) return new Response('{}', { status: 404 })
    if (name === undefined) return Response.json({ private: true })
    if (name === '') return Response.json([{ name: 'README.md' }, ...[...files.keys()].map((file) => ({ name: file }))])
    const file = files.get(name)
    if (!init.method) return file ? Response.json({ ...file, encoding: 'base64' }) : new Response('{}', { status: 404 })
    const body = JSON.parse(init.body as string)
    if (file && body.sha !== file.sha) return new Response('{}', { status: body.sha ? 409 : 422 })
    log.push(`${init.method} ${name}`)
    if (init.method === 'DELETE') files.delete(name)
    else files.set(name, { content: body.content, sha: `s${next++}` })
    return Response.json({})
  })
  return server
}

afterEach(() => vi.unstubAllGlobals())

describe('dane sprzed wprowadzenia wielu gier', () => {
  const cards = [card(1, { pinned: true, yearChecked: true, year: 1975, yearSource: 'musicbrainz' }), card(2, { selected: false }), card(3, { tags: ['rap'], addedBy: 'Ola' })]
  const years = { klucz: { key: 'klucz', year: 1975, sure: true } }

  it('stają się pierwszą grą bez żadnej zmiany, a plik na GitHubie zostaje taki sam', async () => {
    const file = { version: 1, name: 'Imieniny', cards, years }
    const server = fakeGitHub({ 'hipster.json': file })
    const synced = { name: 'Imieniny', cards, years }
    const old = browser({ 'hipster:deck': { name: 'Imieniny', cards }, 'hipster:years': years, 'hipster:synced': synced })
    expect(old.run(loadGames)).toEqual([{ id: MAIN_GAME, name: 'Imieniny', cards }])
    await old.sync()
    expect(old.game(MAIN_GAME)).toEqual({ id: MAIN_GAME, name: 'Imieniny', cards })
    expect(old.run(loadYears)).toEqual(years)
    expect(server.log, 'nic się nie zmieniło, więc nic nie zapisuję').toEqual([])
    expect(server.read('hipster.json')).toEqual(file)
  })
  it('trafiają na nowe urządzenie w całości', async () => {
    fakeGitHub({ 'hipster.json': { version: 1, name: '', cards, years } })
    const fresh = browser()
    expect(fresh.run(hasOwnDeck)).toBe(false)
    await fresh.sync()
    expect(fresh.game(MAIN_GAME)!.cards).toEqual(cards)
    expect(fresh.run(loadYears)).toEqual(years)
  })
  it('po zmianie nadal mają format, który czyta poprzednia wersja strony', async () => {
    const server = fakeGitHub({ 'hipster.json': { version: 1, name: '', cards, years } })
    const device = browser()
    await device.sync()
    device.run(() => saveGame({ id: MAIN_GAME, name: '', cards: [...cards, card(4)] }))
    await device.sync()
    expect(server.read('hipster.json')).toEqual({ version: 1, name: '', cards: [...cards, card(4)], years })
  })
})

describe('wiele gier', () => {
  const main = { id: MAIN_GAME, name: '', cards: [card(1)] }
  const hipHop = { id: 'a1b2', name: 'Hipster Hip Hop', cards: [card(2), card(3)] }

  /** Dwa urządzenia, na których są już te same dwie gry. */
  async function twoDevices() {
    const server = fakeGitHub()
    const [phone, laptop] = [browser(), browser()]
    phone.run(() => { saveGame(main); saveGame(hipHop) })
    await phone.sync()
    await laptop.sync()
    return { server, phone, laptop }
  }

  it('każda ma własny plik i pojawia się na drugim urządzeniu', async () => {
    const { server, laptop } = await twoDevices()
    expect([...server.files.keys()]).toEqual(['hipster.json', 'gra-a1b2.json'])
    expect(laptop.run(loadGames)).toEqual([main, hipHop])
    server.log.length = 0
    await laptop.sync()
    expect(server.log).toEqual([])
  })
  it('zmiana w jednej grze nie rusza drugiej', async () => {
    const { server, phone, laptop } = await twoDevices()
    server.log.length = 0
    phone.run(() => saveGame({ ...hipHop, cards: [card(2, { selected: false }), card(3)] }))
    await phone.sync()
    expect(server.log).toEqual(['PUT gra-a1b2.json'])
    await laptop.sync()
    expect(laptop.game('a1b2')!.cards[0].selected).toBe(false)
    expect(laptop.game(MAIN_GAME)).toEqual(main)
  })
  it('usunięta znika z GitHuba i z drugiego urządzenia, a pierwsza zostaje', async () => {
    const { server, phone, laptop } = await twoDevices()
    phone.remove('a1b2')
    await phone.sync()
    expect([...server.files.keys()]).toEqual(['hipster.json'])
    await laptop.sync()
    expect(laptop.run(loadGames)).toEqual([main])
    await phone.sync()
    expect(phone.run(loadGames)).toEqual([main])
  })
  it('usunięta tutaj, a zmieniona gdzie indziej, wraca ze zmianą', async () => {
    const { phone, laptop } = await twoDevices()
    laptop.run(() => saveGame({ ...hipHop, cards: [...hipHop.cards, card(9)] }))
    await laptop.sync()
    phone.remove('a1b2')
    await phone.sync()
    expect(phone.game('a1b2')!.cards).toHaveLength(3)
  })
  it('usunięta gdzie indziej, a zmieniona tutaj, zostaje', async () => {
    const { server, phone, laptop } = await twoDevices()
    phone.remove('a1b2')
    await phone.sync()
    laptop.run(() => saveGame({ ...hipHop, name: 'Rap' }))
    await laptop.sync()
    expect(laptop.game('a1b2')!.name).toBe('Rap')
    expect(server.read('gra-a1b2.json').name).toBe('Rap')
  })
  it('utworzona bez połączenia nie ginie po połączeniu', async () => {
    fakeGitHub({ 'hipster.json': { version: 1, ...main, years: {} } })
    const device = browser()
    device.run(() => saveGame(hipHop))
    await device.sync()
    expect(device.run(loadGames)).toEqual([main, hipHop])
  })
  it('utrata dostępu do repozytorium nie usuwa żadnej gry', async () => {
    const { server, phone } = await twoDevices()
    server.access = false
    await expect(phone.sync()).rejects.toThrow(/Nie widzę repozytorium/)
    expect(phone.run(loadGames)).toEqual([main, hipHop])
    server.access = true
    await phone.sync()
    expect(phone.run(loadGames)).toEqual([main, hipHop])
  })
  it('opróżnione repozytorium zapełnia się od nowa', async () => {
    const { server, phone } = await twoDevices()
    server.files.clear()
    await phone.sync()
    expect(phone.run(loadGames)).toEqual([main, hipHop])
    expect([...server.files.keys()].sort()).toEqual(['gra-a1b2.json', 'hipster.json'])
  })
  it('repozytorium bez pliku pierwszej gry też jest zaczęte od nowa', async () => {
    const { server, phone } = await twoDevices()
    server.files.clear()
    server.files.set('notatki.txt', { content: '', sha: 'n' })
    await phone.sync()
    expect(phone.run(loadGames)).toEqual([main, hipHop])
    expect(server.read('gra-a1b2.json').cards).toHaveLength(2)
  })
  it('odłączenie urządzenia usuwa tylko klucz i historię łączenia', async () => {
    const { phone } = await twoDevices()
    phone.run(forgetConnection)
    expect(Object.keys(phone.data).filter((key) => key.includes('synced') || key.includes('github'))).toEqual([])
    expect(phone.run(loadGames)).toEqual([main, hipHop])
  })
})

describe('karty usunięte na stałe', () => {
  const start: Game = { id: MAIN_GAME, name: '', cards: [card(1), card(2), card(3)] }
  const without = (game: Game, n: number) => withCards(game, game.cards.filter((c) => c.id !== id(n)))
  const track = (n: number) => ({ id: id(n), artist: `W${n}`, title: `T${n}`, year: 2000 })

  it('nie wracają przy imporcie, a zostają pokazane jako pominięte', () => {
    const { tracks, skipped } = withoutRemoved([track(1), track(2), track(9)], without(start, 2).removed)
    expect(tracks.map((t) => t.id)).toEqual([id(1), id(9)])
    expect(skipped).toEqual([{ reason: REMOVED, what: 'W2, T2' }])
  })

  it('zapamiętują się przy usunięciu i zapominają, gdy karta wróci', () => {
    const smaller = without(without(start, 2), 1)
    expect(smaller.removed).toEqual([id(2), id(1)])
    const back = withCards(smaller, [...smaller.cards, card(2)])
    expect(back.removed).toEqual([id(1)])
    expect(withCards(back, start.cards)).toEqual(start)
    // Odłożenie karty to nie usunięcie.
    expect(withCards(start, start.cards.map((c) => ({ ...c, selected: false }))).removed).toBeUndefined()
  })

  it('znikają też na drugim urządzeniu i tam też nie wracają przy imporcie', async () => {
    const server = fakeGitHub()
    const [phone, laptop] = [browser(), browser()]
    phone.run(() => saveGame(start))
    await phone.sync()
    await laptop.sync()
    phone.run(() => saveGame(without(start, 2)))
    laptop.run(() => saveGame(without(start, 3)))
    await phone.sync()
    await laptop.sync()
    await phone.sync()
    for (const device of [phone, laptop]) {
      expect(device.game(MAIN_GAME)!.cards.map((c) => c.id)).toEqual([id(1)])
      expect([...device.game(MAIN_GAME)!.removed!].sort()).toEqual([id(2), id(3)])
    }
    expect(server.read('hipster.json').removed).toHaveLength(2)
    const writes = server.log.length
    await laptop.sync()
    await phone.sync()
    expect(server.log).toHaveLength(writes)
  })

  it('przywrócone na jednym urządzeniu wracają na drugim', async () => {
    fakeGitHub()
    const [phone, laptop] = [browser(), browser()]
    phone.run(() => saveGame(without(start, 2)))
    await phone.sync()
    await laptop.sync()
    laptop.run(() => saveGame(withCards(laptop.game(MAIN_GAME)!, start.cards)))
    await laptop.sync()
    await phone.sync()
    expect(phone.game(MAIN_GAME)).toEqual(start)
  })

  it('zmienione w tym czasie na drugim urządzeniu zostają w grze', async () => {
    fakeGitHub()
    const [phone, laptop] = [browser(), browser()]
    phone.run(() => saveGame(start))
    await phone.sync()
    await laptop.sync()
    phone.run(() => saveGame(without(start, 2)))
    laptop.run(() => saveGame({ ...start, cards: [card(1), card(2, { year: 1999, yearChecked: true }), card(3)] }))
    await phone.sync()
    await laptop.sync()
    await phone.sync()
    expect(phone.game(MAIN_GAME)!.cards.find((c) => c.id === id(2))?.year).toBe(1999)
    expect(phone.game(MAIN_GAME)!.removed).toBeUndefined()
  })
})

describe('liczba kart w talii', () => {
  let cards: Card[]
  const deck = (list: Card[]) => list.filter((c) => c.selected)
  beforeEach(() => {
    // Trzy karty z 1980, po jednej z innych lat, reszta odłożona.
    cards = Array.from({ length: 20 }, (_, n) => card(n, { year: n < 3 ? 1980 : 1950 + n, selected: n < 10 }))
  })

  it('większa dokłada karty, a obecnych nie wymienia', () => {
    const next = resizeDeck(cards, { count: 14 })
    expect(deck(next)).toHaveLength(14)
    for (const c of deck(cards)) expect(next.find((other) => other.id === c.id)!.selected).toBe(true)
    expect(next.map((c) => c.pinned)).toEqual(cards.map((c) => c.pinned))
  })
  it('mniejsza odkłada najpierw karty z roku, który ma ich najwięcej', () => {
    expect(deck(resizeDeck(cards, { count: 8 })).filter((c) => c.year === 1980)).toHaveLength(1)
  })
  it('mniejsza zaczyna od kart bez roku i nie rusza przypiętych', () => {
    cards[5] = { ...cards[5], year: null }
    expect(resizeDeck(cards, { count: 9 })[5].selected).toBe(false)
    const pinned = cards.map((c, n) => ({ ...c, pinned: n < 4 }))
    expect(deck(resizeDeck(pinned, { count: 0 })).map((c) => c.id)).toEqual(pinned.slice(0, 4).map((c) => c.id))
  })
  it('większa trzyma się limitu, dopóki się da, a potem dokłada mimo niego', () => {
    // Wśród odłożonych tylko dwie ostatnie karty są innych wykonawców.
    const same = cards.map((c, n) => ({ ...c, artist: n < 18 ? 'Ten sam' : `Inny ${n}` }))
    const added = (count: number) => resizeDeck(same, { count, perArtist: 2 }).flatMap((c, n) => (c.selected && n >= 10 ? [n] : []))
    expect(added(12)).toEqual([18, 19])
    expect(added(15)).toHaveLength(5)
    expect(added(20)).toHaveLength(10)
  })
  it('nie dokłada kart bez roku ani powtórzonej piosenki', () => {
    const list = [card(1), card(2, { year: null, selected: false }), { ...card(1), id: id(50), selected: false }, card(3, { selected: false })]
    expect(deck(resizeDeck(list, { count: 4 })).map((c) => c.id)).toEqual([id(1), id(3)])
  })
  it('nie blokuje strony przy dużej grze', () => {
    const many = Array.from({ length: 1500 }, (_, n) => card(n, { title: `Tytuł ${n} - Remastered 2011`, artist: `Zespół ${n % 500}, Gość`, year: 1950 + (n % 74) }))
    const started = performance.now()
    const small = resizeDeck(many, { count: 60, perArtist: 2 })
    expect(deck(small)).toHaveLength(60)
    expect(deck(resizeDeck(small, { count: 61, perArtist: 2 }))).toHaveLength(61)
    // Pierwsza wersja liczyła to ponad minutę. Zapas jest duży, żeby test nie zależał od szybkości komputera.
    expect(performance.now() - started).toBeLessThan(3000)
  })
})
