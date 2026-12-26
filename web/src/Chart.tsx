import { useState } from 'preact/hooks'
import type { Card } from './deck'
import { countByYear } from './pick'
import { cardCount } from './text'

/** Liczba kart na każdy rok. Nie mówi, która karta jest z którego roku, więc widać ją także przy ukrytych latach. */
export function Chart({ cards }: { cards: Card[] }) {
  const [active, setActive] = useState<number | null>(null)
  const counts = countByYear(cards)
  if (!counts.size) return null

  const first = Math.min(...counts.keys())
  const last = Math.max(...counts.keys())
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const [fullestYear, fullest] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))
  // Najmniejsza skala to 3 karty, żeby pojedyncze karty nie wypełniały wykresu.
  const top = Math.max(3, fullest)
  // Podpisy osi co tyle lat, żeby zmieściły się na telefonie.
  const every = years.length > 40 ? 10 : years.length > 12 ? 5 : 1

  return (
    <figure class="chart">
      <figcaption>Ile kart jest z każdego roku</figcaption>
      <div
        class="bars"
        role="img"
        aria-label={[...counts].sort((a, b) => a[0] - b[0]).map(([year, count]) => `${year}: ${count}`).join(', ')}
        onPointerLeave={() => setActive(null)}
      >
        {years.map((year) => {
          const count = counts.get(year) ?? 0
          return (
            <div class="column" onPointerEnter={() => setActive(year)} onPointerDown={() => setActive(year)}>
              <div class="plot">
                {year === fullestYear && <span class="bar-value">{count}</span>}
                <div class={active === year ? 'fill active' : 'fill'} style={{ height: `${(count / top) * 100}%` }} />
              </div>
              <span class="tick">{year % every === 0 ? year : ''}</span>
            </div>
          )
        })}
      </div>
      <p class="chart-note">
        {active !== null
          ? `${active}: ${cardCount(counts.get(active) ?? 0)}`
          : `Najwięcej z jednego roku: ${cardCount(fullest)} (${fullestYear}). Różnych lat: ${counts.size}.`}
      </p>
    </figure>
  )
}
