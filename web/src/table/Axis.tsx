import { useEffect, useRef } from 'preact/hooks'
import { Icon } from '../Icon'
import { decadeColor } from '../layout'
import type { Song, TableView } from './link'

const Tile = ({ card, kind = '' }: { card: Song; kind?: string }) => (
  <span class={`tile ${kind}`} style={{ '--decade': decadeColor(card.year) }}>
    <b>{card.year}</b>
    <span class="who"><strong>{card.title || 'Bez tytułu'}</strong><span>{card.artist || 'Bez wykonawcy'}</span></span>
  </span>
)
const Unknown = () => <span class="tile unknown"><b>?</b><span class="who"><strong>Ten utwór</strong></span></span>

/** Nazwa miejsca dla czytnika ekranu. */
const placeName = (cards: Song[], gap: number) =>
  !cards.length ? 'Tutaj' : gap === 0 ? `Przed rokiem ${cards[0].year}` : gap === cards.length ? `Po roku ${cards[gap - 1].year}` : `Między ${cards[gap - 1].year} a ${cards[gap].year}`

/**
 * Oś czasu jednej osoby, od najstarszej karty na górze. Z onGap można wskazać miejsce,
 * a bez niego widać tylko to, które wskazuje jej właściciel.
 */
export function Axis({ cards, gap, onGap, reveal }: { cards: Song[]; gap?: number | null; onGap?: (gap: number) => void; reveal?: TableView['reveal'] }) {
  const chosen = useRef<HTMLLIElement>(null)
  useEffect(() => {
    // Kto patrzy na cudzą oś, ma widzieć miejsce, nad którym ta osoba się zastanawia.
    if (!onGap && gap != null) chosen.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [gap])

  const missed = reveal && !reveal.fits ? reveal : undefined
  const rows = Array.from({ length: cards.length + 1 }, (_, at) => (
    <>
      {onGap ? (
        <li key={`gap-${at}`}>
          <button class="gap" aria-pressed={gap === at} aria-label={placeName(cards, at)} onClick={() => onGap(at)}>{gap === at ? <Unknown /> : <Icon name="plus" />}</button>
        </li>
      ) : gap === at ? (
        <li key="chosen" ref={chosen}><Unknown /></li>
      ) : missed?.gap === at ? (
        <li key="missed"><Tile card={missed.card} kind="missed" /></li>
      ) : null}
      {at < cards.length && <li key={`card-${at}`}><Tile card={cards[at]} kind={reveal?.fits && reveal.gap === at ? 'fresh' : ''} /></li>}
    </>
  ))
  return (
    <div class="time">
      <span class="end">starsze</span>
      <ol>{rows}</ol>
      <span class="end">nowsze</span>
    </div>
  )
}
