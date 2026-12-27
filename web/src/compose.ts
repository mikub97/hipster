import type { Card } from './deck'
import { bestOf, songKey } from './normalize'
import { pickDeck } from './pick'

// Składanie nowej gry z kart innych gier. O tym, kto zna utwór, mówią tagi na kartach.

export const EVERYONE = 'zna prawie każdy'
export const FANS = 'znają fani'
export const EXPERTS = 'dla koneserów'
export const TEENS = 'znają nastolatki'

const has = (tag: string) => (card: Card) => card.tags.includes(tag)
const everyone = has(EVERYONE)
const teens = has(TEENS)
const fans = has(FANS)
const experts = has(EXPERTS)
/** Karty bez żadnego z tych tagów nie pasują do żadnego stylu. */
export const isRated = (card: Card) => everyone(card) || teens(card) || fans(card) || experts(card)

/** Pierwszy tag to gatunek główny. */
export const genreOf = (card: Card) => card.tags[0]

/** Więcej piosenek jednego wykonawcy szybko by się znudziło. */
const PER_ARTIST = 2

interface Style {
  name: string
  text: string
  /** Części gry po kolei. Gdy w którejś zabraknie kart, uzupełnia je następna. */
  parts: { share: number; fits: (card: Card) => boolean }[]
}

export const STYLES = {
  klasyk: { name: 'Klasyk', text: 'Same przeboje, które zna prawie każdy.', parts: [{ share: 1, fits: everyone }] },
  rodzinna: {
    name: 'Rodzinna',
    text: 'Po równo dla dorosłych i nastolatków, a połowę kart znają jedni i drudzy.',
    parts: [
      { share: 0.5, fits: (card) => everyone(card) && teens(card) },
      { share: 0.25, fits: (card) => teens(card) && !everyone(card) },
      { share: 0.25, fits: (card) => everyone(card) && !teens(card) },
    ],
  },
  mlodzi: { name: 'Młodzi', text: 'To, co znają nastolatki: nowe hity i starsze piosenki z filmów, gier i TikToka.', parts: [{ share: 1, fits: teens }, { share: 0, fits: everyone }] },
  fani: { name: 'Dla fanów', text: 'Trudniejsza: mniej oczywiste utwory i trochę rzadkości.', parts: [{ share: 0.75, fits: fans }, { share: 0.25, fits: experts }] },
} satisfies Record<string, Style>
export type StyleId = keyof typeof STYLES

/** Karty ze wszystkich podanych gier, z których można składać. Piosenka z kilku gier jest tu raz, a przypięcia zostają w swojej grze. */
export function mixPool(cards: Card[]): Card[] {
  const usable = cards.filter((card) => card.selected && card.year !== null).map((card) => ({ ...card, pinned: false }))
  return [...Map.groupBy(usable, songKey).values()].map(bestOf)
}

/** Dobiera karty w podanym stylu, mniej więcej po równo z każdego roku. Oddaje mniej, gdy tylu nie ma. */
export function mixCards(pool: Card[], style: StyleId, count: number, random = Math.random): Card[] {
  const { parts }: Style = STYLES[style]
  let picked: Card[] = []
  let share = 0
  for (const part of parts) {
    share += part.share
    const target = Math.round(count * share)
    if (picked.length >= target) continue
    // Karty z poprzednich części są przypięte, więc zostają i liczą się do równowagi lat i limitu na wykonawcę.
    const taken = new Set(picked.map((card) => card.id))
    const rest = pool.filter((card) => !taken.has(card.id) && part.fits(card))
    picked = pickDeck([...picked.map((card) => ({ ...card, pinned: true })), ...rest], { count: target, perArtist: PER_ARTIST }, random)
  }
  return picked.map((card) => ({ ...card, pinned: false }))
}

/** Ile kart zna kto. */
export const knownBy = (cards: Card[]) => ({ teens: cards.filter(teens).length, everyone: cards.filter(everyone).length })
