import type { Card } from './deck'
import { songKey } from './normalize'
import { pickDeck, type PickOptions } from './pick'

/**
 * Odkłada karty, aż w talii zostanie count: najpierw te bez roku i powtórzone piosenki,
 * a potem z roku, który ma ich najwięcej. Przypiętych nie rusza.
 */
function shrink(cards: Card[], count: number, random: () => number): Set<string> {
  const deck = cards.filter((card) => card.selected)
  // Klucz piosenki liczy się wolno, więc każdy tylko raz. Inaczej duża talia blokowałaby stronę.
  const songs = new Map<string, number>()
  const years = new Map<number | null, number>()
  const add = <K>(counts: Map<K, number>, key: K, change: number) => counts.set(key, (counts.get(key) ?? 0) + change)
  let loose = deck.map((card) => ({ card, song: songKey(card) }))
  for (const { card, song } of loose) {
    add(songs, song, 1)
    add(years, card.year, 1)
  }
  loose = loose.filter(({ card }) => !card.pinned)

  const left = new Set(deck.map((card) => card.id))
  while (left.size > count && loose.length) {
    const ranks = loose.map(({ card, song }) => (card.year === null ? 1e6 : 0) + (songs.get(song)! > 1 ? 1e5 : 0) + years.get(card.year)!)
    const top = ranks.reduce((best, rank) => Math.max(best, rank), 0)
    const worst = loose.filter((_, index) => ranks[index] === top)
    const drop = worst[Math.floor(random() * worst.length)]
    loose.splice(loose.indexOf(drop), 1)
    left.delete(drop.card.id)
    add(songs, drop.song, -1)
    add(years, drop.card.year, -1)
  }
  return left
}

/** Dokłada karty. Limity losowania tylko podpowiadają kolejność: o liczbę kart ktoś poprosił wprost, więc jest ważniejsza. */
function grow(cards: Card[], options: PickOptions, random: () => number): Set<string> {
  const keeping = (ids: Set<string>) => cards.map((card) => ({ ...card, pinned: ids.has(card.id) }))
  const pick = (from: Card[], limits: PickOptions) => new Set(pickDeck(from, limits, random).map((card) => card.id))
  const within = pick(keeping(new Set(cards.filter((card) => card.selected).map((card) => card.id))), options)
  return within.size < options.count ? pick(keeping(within), { count: options.count }) : within
}

/** Dokłada albo odkłada karty, a pozostałych w talii nie zmienia. */
export function resizeDeck(cards: Card[], options: PickOptions, random = Math.random): Card[] {
  const current = cards.filter((card) => card.selected).length
  const ids = options.count < current ? shrink(cards, options.count, random) : grow(cards, options, random)
  return cards.map((card) => (card.selected === ids.has(card.id) ? card : { ...card, selected: ids.has(card.id) }))
}
