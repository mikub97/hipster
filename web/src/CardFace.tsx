import type { Card } from './deck'
import { decadeColor } from './layout'

/** Tył karty, taki jak na wydruku. Bez włączonych lat nie zdradza ani roku, ani koloru dekady. */
export function CardFace({ card, showYear }: { card: Card; showYear: boolean }) {
  const long = (text: string) => (text.length > 44 ? 'tiny' : text.length > 24 ? 'small' : '')
  return (
    <span class="face" style={showYear && card.year !== null ? { '--decade': decadeColor(card.year) } : {}}>
      <span class={`face-artist ${long(card.artist)}`}><span>{card.artist || 'Bez wykonawcy'}</span></span>
      <span class="face-year">{showYear ? (card.year ?? '????') : '????'}</span>
      <span class={`face-title ${long(card.title)}`}><span>{card.title || 'Bez tytułu'}</span></span>
    </span>
  )
}
