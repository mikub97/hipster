import { useMemo, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import { isYear, maxYear, MIN_YEAR, trackUrl, type Card } from './deck'
import { bestOf, cleanTitle, duplicateGroups, fold } from './normalize'
import { cardCount, plural } from './text'
import { YearsSwitch } from './YearsSwitch'
import { acceptYear, confirmYear, setYear, yearStatus, type YearCache } from './years'

interface Props {
  cards: Card[]
  years: YearCache
  update: UpdateCards
  showYears: boolean
  setShowYears: (show: boolean) => void
}

const FILTERS = {
  all: 'Wszystkie',
  selected: 'W talii',
  unselected: 'Poza talią',
  unchecked: 'Niesprawdzony rok',
  different: 'Różne lata do wyboru',
  duplicates: 'Duplikaty',
  pinned: 'Przypięte',
}
type Filter = keyof typeof FILTERS

const SORTS = { added: 'Kolejność dodania', artist: 'Wykonawca', title: 'Tytuł', year: 'Rok', addedBy: 'Osoba' }
type Sort = keyof typeof SORTS

const PAGE = 100
const splitTags = (text: string) => [...new Set(text.split(',').map((tag) => tag.trim()).filter(Boolean))]

export function Table({ cards, years, update, showYears, setShowYears }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [chosenSort, setSort] = useState<Sort>('added')
  // Kolejność według roku i szukanie po roku też by go zdradziły.
  const sort = chosenSort === 'year' && !showYears ? 'added' : chosenSort
  const [descending, setDescending] = useState(false)
  const [limit, setLimit] = useState(PAGE)

  const groups = useMemo(() => duplicateGroups(cards), [cards])
  const duplicates = useMemo(() => new Set(groups.flat().map((card) => card.id)), [groups])
  const crowded = groups.filter((group) => group.filter((card) => card.selected).length > 1)
  const messy = cards.filter((card) => cleanTitle(card.title) !== card.title).length
  const cleaned = cards.filter((card) => card.originalTitle !== undefined).length

  const shown = useMemo(() => {
    const words = fold(query).split(' ').filter(Boolean)
    const source = filter === 'duplicates' && sort === 'added' ? groups.flat() : cards
    const result = source.filter((card) => {
      if (filter === 'selected' && !card.selected) return false
      if (filter === 'unselected' && card.selected) return false
      if (filter === 'unchecked' && card.yearChecked) return false
      if (filter === 'different' && yearStatus(card, years).kind !== 'different') return false
      if (filter === 'duplicates' && !duplicates.has(card.id)) return false
      if (filter === 'pinned' && !card.pinned) return false
      if (!words.length) return true
      const text = fold([card.artist, card.title, showYears ? card.year : '', card.addedBy, ...card.tags].join(' '))
      return words.every((word) => text.includes(word))
    })
    if (sort !== 'added')
      result.sort((a, b) => (sort === 'year' ? (a.year ?? 0) - (b.year ?? 0) : a[sort].localeCompare(b[sort], 'pl')))
    return descending ? result.reverse() : result
  }, [cards, years, query, filter, sort, descending, showYears])

  const shownIds = new Set(shown.map((card) => card.id))
  const all = shown.length > 0 && shown.every((card) => card.selected)
  const change = (id: string, edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (card.id === id ? edit(card) : card)), label)
  const changeShown = (edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (shownIds.has(card.id) ? edit(card) : card)), label)

  function sortBy(next: Sort) {
    setDescending(next === sort && !descending)
    setSort(next)
  }
  const heading = (key: Sort) => (
    <button class="sort" aria-label={`Sortuj: ${SORTS[key]}`} onClick={() => sortBy(key)}>
      {SORTS[key]}{sort === key && (descending ? ' ↓' : ' ↑')}
    </button>
  )

  const cleanTitles = () => update((list) => list.map((card) => {
    const title = cleanTitle(card.title)
    return title === card.title ? card : { ...card, title, originalTitle: card.originalTitle ?? card.title }
  }), 'czyszczenie tytułów')
  const restoreTitles = () => update((list) => list.map((card) =>
    card.originalTitle === undefined ? card : { ...card, title: card.originalTitle, originalTitle: undefined }), 'przywrócenie tytułów')
  const keepBest = () => {
    const drop = new Set(crowded.flatMap((group) => {
      const selected = group.filter((card) => card.selected)
      const best = bestOf(selected)
      return selected.filter((card) => card !== best).map((card) => card.id)
    }))
    update((list) => list.map((card) => (drop.has(card.id) ? { ...card, selected: false } : card)), 'odznaczenie duplikatów')
  }

  function editMany(event: SubmitEvent) {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const data = new FormData(form)
    const person = String(data.get('person')).trim()
    const tags = splitTags(String(data.get('tags')))
    if (!person && !tags.length) return
    changeShown((card) => ({ ...card, addedBy: person || card.addedBy, tags: [...new Set([...card.tags, ...tags])] }), 'zmiana wielu kart')
    form.reset()
  }

  return (
    <section class="wide">
      <h2>Karty</h2>

      {(crowded.length > 0 || messy > 0 || cleaned > 0) && (
        <ul class="results">
          {crowded.length > 0 && (
            <li>
              <span>{plural(crowded.length, 'piosenka powtarza', 'piosenki powtarzają', 'piosenek powtarza')} się w talii.</span>
              <button onClick={() => { setFilter('duplicates'); setSort('added'); setDescending(false) }}>Pokaż</button>
              <button onClick={keepBest}>Zostaw po jednej</button>
            </li>
          )}
          {messy > 0 && (
            <li>
              <span><strong>{messy}</strong> z dopiskiem w tytule, np. „Remastered 2011”.</span>
              <button onClick={cleanTitles}>Wyczyść tytuły</button>
            </li>
          )}
          {cleaned > 0 && (
            <li>
              <span><strong>{cleaned}</strong> z wyczyszczonym tytułem.</span>
              <button onClick={restoreTitles}>Przywróć oryginalne</button>
            </li>
          )}
        </ul>
      )}

      <div class="toolbar">
        <input type="search" value={query} placeholder="Szukaj" aria-label="Szukaj" onInput={(event) => { setQuery(event.currentTarget.value); setLimit(PAGE) }} />
        <select aria-label="Pokaż" value={filter} onChange={(event) => { setFilter(event.currentTarget.value as Filter); setLimit(PAGE) }}>
          {Object.entries(FILTERS).map(([key, label]) => <option value={key}>{label}</option>)}
        </select>
        <select class="narrow-only" aria-label="Sortuj" value={sort} onChange={(event) => { setSort(event.currentTarget.value as Sort); setDescending(false) }}>
          {Object.entries(SORTS).filter(([key]) => showYears || key !== 'year').map(([key, label]) => <option value={key}>{label}</option>)}
        </select>
        <button class="narrow-only" aria-label="Odwróć kolejność" onClick={() => setDescending(!descending)}>{descending ? '↓' : '↑'}</button>
      </div>

      <div class="bulk">
        <YearsSwitch show={showYears} setShow={setShowYears} />
        <label><input type="checkbox" checked={all} disabled={!shown.length} onChange={() => changeShown((card) => ({ ...card, selected: !all }), all ? 'odznaczenie kart' : 'zaznaczenie kart')} /> Pokazane: {cardCount(shown.length)}</label>
        <details>
          <summary>Zmień wszystkie pokazane</summary>
          <form onSubmit={editMany}>
            <input name="person" placeholder="Osoba" aria-label="Osoba dla wszystkich pokazanych" />
            <input name="tags" placeholder="Dodaj tagi, po przecinku" aria-label="Tagi dla wszystkich pokazanych" />
            <button disabled={!shown.length}>Zapisz</button>
            <button type="button" class="danger" disabled={!shown.length} onClick={() => update((list) => list.filter((card) => !shownIds.has(card.id)), 'usunięcie kart')}>Usuń pokazane</button>
          </form>
        </details>
      </div>

      <div class="table" role="table" aria-label="Karty">
        <div class="row head" role="row">
          <span role="columnheader" /><span role="columnheader">{heading('artist')}</span><span role="columnheader">{heading('title')}</span>
          <span role="columnheader">{showYears ? heading('year') : SORTS.year}</span><span role="columnheader">{heading('addedBy')}</span><span role="columnheader">Tagi</span><span role="columnheader" />
        </div>
        {shown.slice(0, limit).map((card) => <Row key={`${card.id} ${showYears}`} card={card} years={years} showYears={showYears} change={change} remove={() => update((list) => list.filter((c) => c.id !== card.id), 'usunięcie karty')} />)}
      </div>
      {!shown.length && <p class="hint">Żadna karta nie pasuje do wyszukiwania.</p>}
      {shown.length > limit && <button class="more" onClick={() => setLimit(limit + PAGE)}>Pokaż kolejne ({shown.length - limit})</button>}
    </section>
  )
}

interface RowProps {
  card: Card
  years: YearCache
  showYears: boolean
  change: (id: string, edit: (card: Card) => Card, label: string) => void
  remove: () => void
}

function Row({ card, years, showYears, change, remove }: RowProps) {
  const [revealed, setRevealed] = useState(false)
  const visible = showYears || revealed || card.year === null
  const [yearError, setYearError] = useState(false)
  const name = card.title || card.id

  const text = (key: 'artist' | 'title' | 'addedBy', label: string) => (
    <input
      value={card[key]}
      title={card[key]}
      placeholder={label}
      aria-label={`${label}: ${name}`}
      onChange={(event) => {
        const value = event.currentTarget.value.trim()
        change(card.id, (c) => ({ ...c, [key]: value, ...(key === 'title' && { originalTitle: undefined }) }), `zmiana: ${label.toLowerCase()}`)
      }}
    />
  )

  function editYear(input: HTMLInputElement) {
    const value = input.value.trim()
    const year = value ? Number(value) : null
    if (year !== null && !isYear(year)) return setYearError(true)
    setYearError(false)
    change(card.id, (c) => setYear(c, year), 'zmiana roku')
  }

  return (
    <div class={card.selected ? 'row' : 'row off'} role="row">
      <span role="cell" class="c-select">
        <input type="checkbox" checked={card.selected} aria-label={`W talii: ${name}`} onChange={() => change(card.id, (c) => ({ ...c, selected: !c.selected }), 'zaznaczenie')} />
      </span>
      <span role="cell" class="c-artist">{text('artist', 'Wykonawca')}</span>
      <span role="cell" class="c-title">{text('title', 'Tytuł')}</span>
      <span role="cell" class="c-year">
        {visible ? <><input
          inputMode="numeric"
          maxLength={4}
          value={card.year ?? ''}
          placeholder="Rok"
          aria-label={`Rok: ${name}`}
          aria-invalid={yearError}
          class={card.yearChecked ? '' : 'unsure'}
          onChange={(event) => editYear(event.currentTarget)}
        />
        {yearError
          ? <span class="error" role="alert">Podaj rok {MIN_YEAR}–{maxYear()}</span>
          : <YearChoice card={card} years={years} choose={(edit) => change(card.id, edit, 'wybór roku')} />}</>
          : <span class="choice"><button aria-label={`Pokaż rok: ${name}`} onClick={() => setRevealed(true)}>Pokaż rok</button><span class="meta">{STATUS_NAMES[yearStatus(card, years).kind]}</span></span>}
      </span>
      <span role="cell" class="c-person">{text('addedBy', 'Osoba')}</span>
      <span role="cell" class="c-tags">
        <input
          value={card.tags.join(', ')}
          placeholder="Tagi"
          aria-label={`Tagi: ${name}`}
          onChange={(event) => { const tags = splitTags(event.currentTarget.value); change(card.id, (c) => ({ ...c, tags }), 'zmiana tagów') }}
        />
      </span>
      <span role="cell" class="c-actions">
        <button aria-pressed={card.pinned} class="pin" title="Przypięta karta zostaje w talii przy losowaniu" onClick={() => change(card.id, (c) => ({ ...c, pinned: !c.pinned, selected: c.selected || !c.pinned }), 'przypięcie')}>
          {card.pinned ? 'Przypięta' : 'Przypnij'}
        </button>
        <a href={trackUrl(card.id)} target="_blank" rel="noreferrer" aria-label={`Otwórz w Spotify: ${name}`}>Spotify</a>
        <button class="link" aria-label={`Usuń: ${name}`} onClick={remove}>Usuń</button>
      </span>
    </div>
  )
}

const STATUS_NAMES = { checked: 'sprawdzony', unchecked: 'niesprawdzony', unknown: 'brak wyniku', same: 'niepewny', different: 'do wyboru' }
const SOURCE_NAMES = { spotify: 'Spotify', musicbrainz: 'MusicBrainz', manual: 'z talii' }

function YearChoice({ card, years, choose }: { card: Card; years: YearCache; choose: (edit: (card: Card) => Card) => void }) {
  const status = yearStatus(card, years)
  if (status.kind === 'checked') return null
  if (status.kind === 'different') {
    const { result } = status
    return (
      <span class="choice">
        <span class="meta">{result.sure ? 'pewny' : 'niepewny'}</span>
        {result.recording && <a href={`https://musicbrainz.org/recording/${result.recording}`} target="_blank" rel="noreferrer">Źródło</a>}
        <span class="options">
          <button onClick={() => choose((c) => acceptYear(c, result))}><strong>{result.year}</strong> MusicBrainz</button>
          {card.year !== null && <button onClick={() => choose(confirmYear)}><strong>{card.year}</strong> {SOURCE_NAMES[card.yearSource]}</button>}
        </span>
      </span>
    )
  }
  const label = status.kind === 'unchecked' ? '' : STATUS_NAMES[status.kind]
  return (
    <span class="choice">
      {(card.year === null || label) && <span class="meta">{card.year === null ? 'brak roku' : label}</span>}
      {card.year !== null && <button onClick={() => choose(confirmYear)}>Potwierdź</button>}
    </span>
  )
}
