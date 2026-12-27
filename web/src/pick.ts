import { decadeOf, type Card } from './deck'
import { artistKey, songKey } from './normalize'

export interface PickOptions {
  count: number
  perDecade?: number
  perArtist?: number
  perPerson?: number
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Liczba kart w każdym roku, bez kart, które nie mają roku. */
export function countByYear(cards: Card[]): Map<number, number> {
  const counts = new Map<number, number>()
  for (const { year } of cards) if (year !== null) counts.set(year, (counts.get(year) ?? 0) + 1)
  return counts
}

type Limits = (card: Card) => [string, number][]

/** Limity, które obejmują kartę. Klucze liczą się wolno, a prób jest wiele, więc każdy liczę raz. */
function limitsFor(cards: Card[], options: PickOptions): Limits {
  const limits = new Map(cards.map((card): [Card, [string, number][]] => [card, [
    [`song:${songKey(card)}`, 1],
    [`decade:${card.year === null ? '' : decadeOf(card.year)}`, options.perDecade ?? Infinity],
    [`artist:${artistKey(card.artist)}`, options.perArtist ?? Infinity],
    [`person:${card.addedBy}`, card.addedBy ? (options.perPerson ?? Infinity) : Infinity],
  ]]))
  return (card) => limits.get(card)!
}

function pickOnce(pinned: Card[], pool: Card[], count: number, limits: Limits, random: () => number): Card[] {
  const used = new Map<string, number>()
  const picked: Card[] = []
  const fits = (card: Card) => limits(card).every(([key, max]) => (used.get(key) ?? 0) < max)
  const take = (card: Card) => {
    picked.push(card)
    for (const [key] of limits(card)) used.set(key, (used.get(key) ?? 0) + 1)
  }
  pinned.forEach(take)

  // Kolejna karta zawsze pochodzi z roku, który ma ich dotąd najmniej.
  const perYear = countByYear(pinned)
  const years = shuffle([...Map.groupBy(shuffle(pool, random), (card) => card.year!)], random)
    .map(([year, cards]) => ({ cards, count: perYear.get(year) ?? 0 }))
  while (picked.length < count) {
    let next: (typeof years)[number] | undefined
    for (const year of years) {
      // Karta, która przekracza limit, już się w tym losowaniu nie zmieści.
      while (year.cards.length && !fits(year.cards.at(-1)!)) year.cards.pop()
      if (year.cards.length && (!next || year.count < next.count)) next = year
    }
    if (!next) break
    take(next.cards.pop()!)
    next.count++
  }
  return picked
}

/** Im mniej, tym równiej karty rozkładają się na lata. */
const unevenness = (cards: Card[]) => [...countByYear(cards).values()].reduce((sum, count) => sum + count * count, 0)

/**
 * Losuje talię w podanych limitach, z możliwie równą liczbą kart na rok.
 * Przypięte karty zostają zawsze i wliczają się do limitów.
 * Karty bez roku i powtórzone piosenki nie biorą udziału w losowaniu.
 */
export function pickDeck(cards: Card[], options: PickOptions, random = Math.random): Card[] {
  const pinned = cards.filter((card) => card.pinned)
  const pool = cards.filter((card) => !card.pinned && card.year !== null)
  const limits = limitsFor(cards, options)
  let best = pickOnce(pinned, pool, options.count, limits, random)
  // Bez limitów wychodzi najrówniejszy możliwy rozkład. Gdy losowanie już go ma, następne niczego nie poprawi.
  const ideal = pickOnce(pinned, pool, options.count, () => [], random)
  const isIdeal = (picked: Card[]) => picked.length === ideal.length && unevenness(picked) === unevenness(ideal)
  // Limity mogą zablokować pojedyncze losowanie, więc wygrywa najlepsze z wielu.
  for (let attempt = 0; attempt < 60 && !isIdeal(best); attempt++) {
    const picked = pickOnce(pinned, pool, options.count, limits, random)
    if (picked.length > best.length || (picked.length === best.length && unevenness(picked) < unevenness(best))) best = picked
  }
  return best
}
