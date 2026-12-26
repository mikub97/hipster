import { useState } from 'preact/hooks'
import { decadeOf, type Card } from './deck'
import { countByYear } from './pick'
import { cardCount } from './text'

export function Chart({ cards, showYears }: { cards: Card[]; showYears: boolean }) {
  const [yearly, setByYear] = useState(false)
  const byYear = yearly && showYears
  const [active, setActive] = useState<number | null>(null)

  const perYear = countByYear(cards)
  const missing = cards.filter((card) => card.year === null).length
  if (!perYear.size) return missing ? <p class="hint">Żadna karta w talii nie ma roku.</p> : null

  const step = byYear ? 1 : 10
  const counts = new Map<number, number>()
  for (const [year, count] of perYear) {
    const key = byYear ? year : decadeOf(year)
    counts.set(key, (counts.get(key) ?? 0) + count)
  }
  const first = Math.min(...counts.keys())
  const last = Math.max(...counts.keys())
  const bars = Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step)
  // Najmniejsza skala to 3 karty, żeby pojedyncze karty nie wypełniały wykresu.
  const top = Math.max(3, ...counts.values())
  const name = (key: number) => (byYear ? `${key}` : `lata ${key}–${key + 9}`)
  const [fullestYear, fullest] = [...perYear].reduce((best, entry) => (entry[1] > best[1] ? entry : best))
  // Podpisy osi co tyle lat, żeby zmieściły się na telefonie.
  const every = byYear ? (bars.length > 40 ? 10 : bars.length > 12 ? 5 : 1) : 10

  return (
    <figure class="chart">
      <figcaption>
        <span>Karty {byYear ? 'na rok' : 'na dekadę'}</span>
        {showYears && <span class="switch">
          <button aria-pressed={!byYear} onClick={() => { setByYear(false); setActive(null) }}>Dekady</button>
          <button aria-pressed={byYear} onClick={() => { setByYear(true); setActive(null) }}>Lata</button>
        </span>}
      </figcaption>
      <div
        class={byYear ? 'bars years' : 'bars'}
        role="img"
        aria-label={[...counts].sort((a, b) => a[0] - b[0]).map(([key, count]) => `${name(key)}: ${count}`).join(', ')}
        onPointerLeave={() => setActive(null)}
      >
        {bars.map((key) => {
          const count = counts.get(key) ?? 0
          return (
            <div class="column" onPointerEnter={() => setActive(key)} onPointerDown={() => setActive(key)}>
              <div class="plot">
                {!byYear && <span class="bar-value">{count || ''}</span>}
                <div class={active === key ? 'fill active' : 'fill'} style={{ height: `${(count / top) * 100}%` }} />
              </div>
              <span class="tick">{key % every === 0 ? (key) : ''}</span>
            </div>
          )
        })}
      </div>
      <p class="chart-note">
        {active !== null
          ? `${name(active)}: ${cardCount(counts.get(active) ?? 0)}`
          : `Najwięcej z jednego roku: ${fullest}${showYears ? ` (${fullestYear})` : ''}. Różnych lat: ${perYear.size}.`}
        {missing > 0 && ` Bez roku: ${missing}.`}
      </p>
    </figure>
  )
}
