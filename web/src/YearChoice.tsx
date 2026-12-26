import type { Card } from './deck'
import { acceptYear, confirmYear, yearStatus, type YearCache } from './years'

export const STATUS_NAMES = { checked: 'sprawdzony', unchecked: 'niesprawdzony', unknown: 'nie ma go w MusicBrainz', same: 'niepewny', different: 'dwa możliwe lata' }
const SOURCE_NAMES = { spotify: 'Spotify', musicbrainz: 'MusicBrainz', manual: 'z talii' }

/** Lata do wyboru albo do potwierdzenia. Pokazuje odpowiedź, więc tylko na wyraźne życzenie. */
export function YearChoice({ card, years, choose }: { card: Card; years: YearCache; choose: (edit: (card: Card) => Card) => void }) {
  const status = yearStatus(card, years)
  if (status.kind === 'checked') return null
  if (status.kind === 'different') {
    const { result } = status
    return (
      <span class="choice">
        <button class="small" onClick={() => choose((c) => acceptYear(c, result))}><strong>{result.year}</strong> MusicBrainz, {result.sure ? 'pewny' : 'niepewny'}</button>
        {card.year !== null && <button class="small" onClick={() => choose(confirmYear)}><strong>{card.year}</strong> {SOURCE_NAMES[card.yearSource]}</button>}
        {result.recording && <a href={`https://musicbrainz.org/recording/${result.recording}`} target="_blank" rel="noreferrer">Źródło</a>}
      </span>
    )
  }
  return card.year === null ? null : (
    <span class="choice"><button class="small" onClick={() => choose(confirmYear)}>Rok <strong>{card.year}</strong> jest dobry</button></span>
  )
}
