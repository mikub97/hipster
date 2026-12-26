import type { Card } from './deck'
import { resultKey, type YearResult } from './musicbrainz'

export type YearCache = Record<string, YearResult>

export type YearStatus =
  | { kind: 'checked' }
  | { kind: 'unchecked' }
  /** MusicBrainz nie zna tego utworu. */
  | { kind: 'unknown' }
  /** Ten sam rok, ale nagranie dopasowane tylko po wykonawcy i tytule. */
  | { kind: 'same'; result: YearResult }
  | { kind: 'different'; result: YearResult }

export function yearStatus(card: Card, cache: YearCache): YearStatus {
  if (card.yearChecked) return { kind: 'checked' }
  const result = cache[resultKey(card)]
  if (!result) return { kind: 'unchecked' }
  if (result.year === null) return { kind: 'unknown' }
  return { kind: result.year === card.year ? 'same' : 'different', result }
}

/** Pewny i wcześniejszy rok z MusicBrainz można przyjąć zbiorczo, jednym świadomym kliknięciem. */
export function isSafeFix(card: Card, cache: YearCache): boolean {
  const status = yearStatus(card, cache)
  return status.kind === 'different' && status.result.sure && (card.year === null || status.result.year! < card.year)
}

/** Wcześniejszy rok dopasowany tylko po wykonawcy i tytule. Też da się go przyjąć zbiorczo, ale osobno. */
export function isEarlierGuess(card: Card, cache: YearCache): boolean {
  const status = yearStatus(card, cache)
  return status.kind === 'different' && !status.result.sure && (card.year === null || status.result.year! < card.year)
}

export const acceptYear = (card: Card, result: YearResult): Card => ({ ...card, year: result.year, yearSource: 'musicbrainz', yearChecked: true })
export const confirmYear = (card: Card): Card => ({ ...card, yearChecked: card.year !== null })
export const setYear = (card: Card, year: number | null): Card => ({ ...card, year, yearSource: 'manual', yearChecked: year !== null })
