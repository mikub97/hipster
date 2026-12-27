import { describe, expect, it } from 'vitest'
import type { Card } from '../src/deck'
import { EVERYONE, EXPERTS, FANS, knownBy, mixCards, mixPool, TEENS, type StyleId } from '../src/compose'
import { songKey } from '../src/normalize'
import { countByYear } from '../src/pick'

const id = (n: number) => String(n).padStart(22, 'A')
const card = (n: number, over: Partial<Card> = {}): Card => ({
  id: id(n), artist: `Wykonawca ${n}`, title: `Utwór ${n}`, year: 1980, yearSource: 'spotify', yearChecked: true,
  addedBy: '', tags: ['pop'], selected: true, pinned: false, ...over,
})
const KINDS = [[EVERYONE], [TEENS, EVERYONE], [TEENS, FANS], [FANS], [EXPERTS]]
/** Po dwie karty każdego rodzaju na każdy rok od 1960 do 2019. */
const pool = Array.from({ length: 600 }, (_, n) => card(n, { year: 1960 + (n % 60), tags: ['pop', ...KINDS[Math.floor(n / 60) % 5]] }))
const count = (cards: Card[], ...tags: string[]) => cards.filter((c) => tags.every((tag) => c.tags.includes(tag))).length

describe('składanie gry z innych gier', () => {
  it('trzyma się składu każdego stylu', () => {
    const mix = (style: StyleId) => mixCards(pool, style, 120)
    expect(count(mix('klasyk'), EVERYONE)).toBe(120)
    expect(count(mix('mlodzi'), TEENS)).toBe(120)
    expect([count(mix('fani'), FANS), count(mix('fani'), EXPERTS)]).toEqual([90, 30])
    const family = mix('rodzinna')
    expect(count(family, EVERYONE, TEENS)).toBe(60)
    expect(knownBy(family)).toEqual({ teens: 90, everyone: 90 })
  })
  it.each(['klasyk', 'rodzinna', 'mlodzi', 'fani'] as const)('rozkłada karty po równo na lata: %s', (style) => {
    const perYear = [...countByYear(mixCards(pool, style, 120)).values()]
    expect(perYear).toHaveLength(60)
    expect(new Set(perYear)).toEqual(new Set([2]))
  })
  it('liczy wykonawcę we wszystkich częściach stylu razem', () => {
    const few = pool.map((c, n) => ({ ...c, artist: `Zespół ${n % 50}` }))
    const cards = mixCards(few, 'rodzinna', 90)
    expect(cards).toHaveLength(90)
    expect(Math.max(...[...Map.groupBy(cards, (c) => c.artist).values()].map((group) => group.length))).toBeLessThanOrEqual(2)
  })
  it('brakujące karty uzupełnia z następnej części, a gdy nie ma z czego, oddaje mniej', () => {
    const teens = pool.filter((c) => c.tags.includes(TEENS)).slice(0, 30)
    const everyone = pool.filter((c) => c.tags.includes(EVERYONE) && !c.tags.includes(TEENS))
    const mixed = mixCards([...teens, ...everyone], 'mlodzi', 50)
    expect([mixed.length, count(mixed, TEENS)]).toEqual([50, 30])
    expect(mixCards(teens, 'mlodzi', 50)).toHaveLength(30)
    expect(mixCards(everyone, 'rodzinna', 40)).toHaveLength(40)
    expect(mixCards([], 'klasyk', 10)).toEqual([])
    expect(mixCards(pool, 'klasyk', 0)).toEqual([])
  })
  it('bierze każdą piosenkę raz, choć jest w kilku grach, i wybiera sprawdzony rok', () => {
    const cards = mixPool([
      card(1, { title: 'Hit', artist: 'A', year: 2011, yearChecked: false }), card(2, { title: 'Hit - Remastered 2011', artist: 'A', year: 1975 }),
      card(3), card(3),
    ])
    expect(cards.map((c) => c.id)).toEqual([id(2), id(3)])
  })
  it('pomija karty bez roku, odłożone i bez oznaczenia, a przypięcia zostawia w starej grze', () => {
    const source = [
      card(1, { year: null, tags: ['pop', EVERYONE] }), card(2, { selected: false, tags: ['pop', EVERYONE] }), card(3),
      card(4, { pinned: true, tags: ['pop', EXPERTS] }), card(5, { pinned: true, tags: ['pop', EVERYONE] }),
    ]
    const before = structuredClone(source)
    const cards = mixCards(mixPool(source), 'klasyk', 10)
    expect(cards.map(({ id, pinned }) => ({ id, pinned }))).toEqual([{ id: id(5), pinned: false }])
    expect(source).toEqual(before)
  })
  it('nie blokuje strony, gdy gry są duże', () => {
    const many = Array.from({ length: 3600 }, (_, n) => card(n, { artist: `Zespół ${n % 1500}, Gość`, year: 1950 + (n % 76), tags: ['rock', ...KINDS[n % 5]] }))
    const started = performance.now()
    const cards = mixPool(many)
    for (const style of ['klasyk', 'rodzinna', 'mlodzi', 'fani'] as const) expect(new Set(mixCards(cards, style, 300).map(songKey)).size).toBe(300)
    // Zapas jest duży, żeby test nie zależał od szybkości komputera.
    expect(performance.now() - started).toBeLessThan(3000)
  })
})
