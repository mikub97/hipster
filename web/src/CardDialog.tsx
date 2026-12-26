import { useState } from 'preact/hooks'
import { CardFace, CardFront } from './CardFace'
import { isYear, maxYear, MIN_YEAR, trackUrl, type Card } from './deck'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { splitTags } from './text'
import { STATUS_NAMES, YearChoice } from './YearChoice'
import { setYear, yearStatus, type YearCache } from './years'

interface Props {
  card: Card
  years: YearCache
  showYears: boolean
  change: (edit: (card: Card) => Card, label: string) => void
  remove: () => void
  onClose: () => void
}

export function CardDialog({ card, years, showYears, change, remove, onClose }: Props) {
  const [revealed, setRevealed] = useState(false)
  const [front, setFront] = useState(false)
  const [yearError, setYearError] = useState(false)
  const visible = showYears || revealed || card.year === null

  const text = (key: 'artist' | 'title' | 'addedBy', label: string, placeholder = '') => (
    <label class="field">
      {label}
      <input
        value={card[key]}
        placeholder={placeholder}
        onChange={(event) => {
          const value = event.currentTarget.value.trim()
          change((c) => ({ ...c, [key]: value, ...(key === 'title' && { originalTitle: undefined }) }), `zmiana: ${label.toLowerCase()}`)
        }}
      />
    </label>
  )

  function editYear(input: HTMLInputElement) {
    const value = input.value.trim()
    const year = value ? Number(value) : null
    if (year !== null && !isYear(year)) return setYearError(true)
    setYearError(false)
    change((c) => setYear(c, year), 'zmiana roku')
  }

  return (
    <Dialog title="Karta" class="card-dialog" onClose={onClose}>
      <div class="card-edit">
        <div class={`card-side ${front ? 'with-front' : ''}`}>
          {front ? <CardFront card={card} /> : <CardFace card={card} showYear={visible} />}
          <div class="stack tight">
            <button class="small" onClick={() => setFront(!front)}>{front ? 'Ukryj QR' : 'Pokaż QR'}</button>
            <a href={trackUrl(card.id)} target="_blank" rel="noreferrer">Posłuchaj w Spotify</a>
          </div>
        </div>
        <div class="stack">
          {text('title', 'Tytuł')}
          {text('artist', 'Wykonawca')}
          {visible ? (
            <div class="stack tight">
              <label class="field">
                Rok
                <input inputMode="numeric" maxLength={4} value={card.year ?? ''} placeholder="np. 1975" aria-invalid={yearError} onChange={(event) => editYear(event.currentTarget)} />
              </label>
              {yearError ? <p class="error" role="alert">Podaj rok od {MIN_YEAR} do {maxYear()}.</p> : <YearChoice card={card} years={years} choose={(edit) => change(edit, 'wybór roku')} />}
            </div>
          ) : (
            <div class="actions">
              <button class="small" onClick={() => setRevealed(true)}>Pokaż rok</button>
              <span class="hint">{STATUS_NAMES[yearStatus(card, years).kind]}</span>
            </div>
          )}
          <div class="pair">
            {text('addedBy', 'Osoba', 'np. Ola')}
            <label class="field">
              Tagi
              <input value={card.tags.join(', ')} placeholder="np. rap, lato" onChange={(event) => { const tags = splitTags(event.currentTarget.value); change((c) => ({ ...c, tags }), 'zmiana tagów') }} />
            </label>
          </div>
          <label class="check">
            <input type="checkbox" checked={card.pinned} onChange={() => change((c) => ({ ...c, pinned: !c.pinned }), 'przypięcie')} /> Zostaje przy zmniejszaniu gry
          </label>
          <button class="small danger" onClick={remove}><Icon name="trash" /> Usuń kartę</button>
        </div>
      </div>
    </Dialog>
  )
}
