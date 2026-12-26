import type { Card } from './deck'
import { decadeColor, frontOnScreen } from './layout'
import { Shapes } from './Shapes'

/** Tył karty, taki jak na wydruku. Bez włączonych lat nie zdradza ani roku, ani koloru dekady. */
export function CardFace({ card, showYear }: { card: Pick<Card, 'artist' | 'title' | 'year'>; showYear: boolean }) {
  const long = (text: string) => (text.length > 44 ? 'tiny' : text.length > 24 ? 'small' : '')
  return (
    <span class="face" style={showYear && card.year !== null ? { '--decade': decadeColor(card.year) } : {}}>
      <span class={`face-artist ${long(card.artist)}`}><span>{card.artist || 'Bez wykonawcy'}</span></span>
      <span class="face-year">{showYear ? (card.year ?? '????') : '????'}</span>
      <span class={`face-title ${long(card.title)}`}><span>{card.title || 'Bez tytułu'}</span></span>
    </span>
  )
}

/** Przód karty z kodem QR, taki jak na wydruku, bez białego brzegu na cięcie. */
export function CardFront({ card }: { card: Card }) {
  return (
    <svg class="front" viewBox="5 5 90 90" role="img" aria-label="Kod QR karty">
      <Shapes shapes={frontOnScreen(card, 100)} />
    </svg>
  )
}
