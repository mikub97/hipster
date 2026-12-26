import { useMemo, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import { CardDialog } from './CardDialog'
import { CardFace } from './CardFace'
import { Chart } from './Chart'
import type { Card } from './deck'
import { gameLink } from './Games'
import { Icon } from './Icon'
import { bestOf, cleanTitle, duplicateGroups, fold, withCleanTitle } from './normalize'
import { countByYear, pickDeck } from './pick'
import { useRemoval } from './removal'
import { resizeDeck } from './resize'
import { loadLimits, saveLimits } from './storage'
import { cardCount, plural, splitTags } from './text'
import { YearStrip, type useYearCheck } from './YearCheck'
import { YearsSwitch } from './YearsSwitch'
import { yearStatus, type YearCache } from './years'

interface Props {
  game: string
  cards: Card[]
  years: YearCache
  check: ReturnType<typeof useYearCheck>
  update: UpdateCards
  showYears: boolean
  setShowYears: (show: boolean) => void
}

const FILTERS = { all: 'Wszystkie', different: 'Dwa możliwe lata', unchecked: 'Niesprawdzony rok', duplicates: 'Powtórzone piosenki', pinned: 'Zostające przy losowaniu' }
type Filter = keyof typeof FILTERS
const SORTS = { added: 'Kolejność dodania', artist: 'Wykonawca', title: 'Tytuł', year: 'Rok', addedBy: 'Osoba' }
type Sort = keyof typeof SORTS

const USUAL_DECK = 60
const PAGE = 120
const number = (text: string) => (Number.parseInt(text, 10) > 0 ? Number.parseInt(text, 10) : undefined)

export function DeckView({ game, cards, years, check, update, showYears, setShowYears }: Props) {
  const [place, setPlace] = useState<'in' | 'out'>('in')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [chosenSort, setSort] = useState<Sort>('added')
  // Kolejność według roku i szukanie po roku też by go zdradziły.
  const sort = chosenSort === 'year' && !showYears ? 'added' : chosenSort
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<string | null>(null)
  const removal = useRemoval(cards, update)

  const chosen = cards.filter((card) => card.selected)
  const out = cards.length - chosen.length
  const groups = useMemo(() => duplicateGroups(cards), [cards])
  const crowded = groups.filter((group) => group.filter((card) => card.selected).length > 1)
  const messy = useMemo(() => cards.filter((card) => cleanTitle(card.title) !== card.title).length, [cards])
  const cleaned = cards.filter((card) => card.originalTitle !== undefined).length

  const shown = useMemo(() => {
    const words = fold(query).split(' ').filter(Boolean)
    // Szukanie i filtry obejmują całą grę, także karty odłożone.
    const everywhere = words.length > 0 || filter !== 'all'
    const source = filter === 'duplicates' ? groups.flat() : cards
    const result = source.filter((card) => {
      if (!everywhere && card.selected !== (place === 'in')) return false
      if (filter === 'unchecked' && card.yearChecked) return false
      if (filter === 'different' && yearStatus(card, years).kind !== 'different') return false
      if (filter === 'pinned' && !card.pinned) return false
      if (!words.length) return true
      const text = fold([card.artist, card.title, showYears ? card.year : '', card.addedBy, ...card.tags].join(' '))
      return words.every((word) => text.includes(word))
    })
    return sort === 'added' ? result : result.sort((a, b) => (sort === 'year' ? (a.year ?? 0) - (b.year ?? 0) : a[sort].localeCompare(b[sort], 'pl')))
  }, [cards, years, query, filter, sort, place, showYears])
  const shownIds = new Set(shown.map((card) => card.id))

  const change = (id: string, edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (card.id === id ? edit(card) : card)), label)
  const changeShown = (edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (shownIds.has(card.id) ? edit(card) : card)), label)

  const keepBest = () => {
    const drop = new Set(crowded.flatMap((group) => {
      const selected = group.filter((card) => card.selected)
      const best = bestOf(selected)
      return selected.filter((card) => card !== best).map((card) => card.id)
    }))
    update((list) => list.map((card) => (drop.has(card.id) ? { ...card, selected: false } : card)), 'odłożenie powtórek')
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

  const edited = cards.find((card) => card.id === editing)
  const select = <T extends string>(label: string, value: T, options: [string, string][], set: (value: T) => void) => (
    <label class="field">
      {label}
      <select value={value} onChange={(event) => { set(event.currentTarget.value as T); setLimit(PAGE) }}>
        {options.map(([key, text]) => <option value={key}>{text}</option>)}
      </select>
    </label>
  )

  return (
    <main class="deck">
      <Size cards={cards} chosen={chosen} update={update} printLink={gameLink(game, 'druk')} />
      <YearStrip game={game} cards={cards} years={years} check={check} update={update} edit={setEditing} removal={removal} />
      {crowded.length > 0 && (
        <div class="strip">
          <p><strong>{plural(crowded.length, 'piosenka powtarza', 'piosenki powtarzają', 'piosenek powtarza')} się w talii.</strong></p>
          <div class="actions">
            <button onClick={() => setFilter('duplicates')}>Pokaż</button>
            <button class="primary" onClick={keepBest}>Zostaw po jednej</button>
          </div>
        </div>
      )}

      <div class="bar">
        <div class="chips">
          <button aria-pressed={place === 'in'} onClick={() => { setPlace('in'); setLimit(PAGE) }}>W talii <span>{chosen.length}</span></button>
          <button aria-pressed={place === 'out'} onClick={() => { setPlace('out'); setLimit(PAGE) }}>Odłożone <span>{out}</span></button>
        </div>
        <input type="search" value={query} placeholder="Szukaj w całej grze" aria-label="Szukaj w całej grze" onInput={(event) => { setQuery(event.currentTarget.value); setLimit(PAGE) }} />
      </div>
      <details class="tools">
        <summary>Filtry i zmiany w wielu kartach</summary>
        <div class="stack">
          <div class="fields">
            {select('Pokaż', filter, Object.entries(FILTERS), setFilter)}
            {select('Ułóż według', sort, Object.entries(SORTS).filter(([key]) => showYears || key !== 'year'), setSort)}
          </div>
          <YearsSwitch show={showYears} setShow={setShowYears} />
          <form class="fields" onSubmit={editMany}>
            <label class="field">Osoba dla {cardCount(shown.length)} poniżej<input name="person" placeholder="np. Ola" /></label>
            <label class="field">Dodaj im tagi<input name="tags" placeholder="np. rap, lato" /></label>
            <button disabled={!shown.length}>Zapisz</button>
          </form>
          <div class="actions">
            <button disabled={!shown.some((card) => !card.selected)} onClick={() => changeShown((card) => ({ ...card, selected: true }), 'dodanie kart')}>Dodaj pokazane do talii</button>
            <button disabled={!shown.some((card) => card.selected)} onClick={() => changeShown((card) => ({ ...card, selected: false }), 'odłożenie kart')}>Odłóż pokazane</button>
            {messy > 0 && <button onClick={() => update((list) => list.map(withCleanTitle), 'czyszczenie tytułów')}>Usuń dopiski z tytułów ({messy})</button>}
            {cleaned > 0 && <button onClick={() => update((list) => list.map((card) => (card.originalTitle === undefined ? card : { ...card, title: card.originalTitle, originalTitle: undefined })), 'przywrócenie tytułów')}>Przywróć oryginalne tytuły ({cleaned})</button>}
            <button class="danger" disabled={!shown.length} onClick={() => update((list) => list.filter((card) => !shownIds.has(card.id)), 'usunięcie kart')}>Usuń pokazane na stałe</button>
          </div>
          <Chart cards={chosen} showYears={showYears} />
        </div>
      </details>

      {filter !== 'all' && <p class="filter-note">{FILTERS[filter]}: {cardCount(shown.length)}. <button class="link" onClick={() => setFilter('all')}>Pokaż wszystkie</button></p>}

      <ul class="cards">
        {shown.slice(0, limit).map((card, index) => {
          const name = [card.title || card.id, card.artist].filter(Boolean).join(', ')
          const flag = card.year === null ? 'brak roku' : yearStatus(card, years).kind === 'different' ? 'dwa lata' : ''
          return (
            <li key={card.id} class={card.selected ? '' : 'off'} style={{ '--turn': `${[-1.6, 0.9, -0.5, 1.5, -1, 0.6, 1.8, -1.3][index % 8]}deg` }}>
              <button class="card" aria-label={`Popraw: ${name}${flag && ` (${flag})`}`} onClick={() => setEditing(card.id)}>
                <CardFace card={card} showYear={showYears} />
                {flag && <span class="flag">{flag}</span>}
                {card.pinned && <span class="pinned" title="Zostaje w talii przy losowaniu"><Icon name="pin" /></span>}
              </button>
              <button class="toggle" aria-label={`${card.selected ? 'Odłóż' : 'Dodaj do talii'}: ${name}`} title={card.selected ? 'Odłóż' : 'Dodaj do talii'} onClick={() => change(card.id, (c) => ({ ...c, selected: !c.selected }), card.selected ? 'odłożenie karty' : 'dodanie karty')}>
                <Icon name={card.selected ? 'minus' : 'plus'} />
              </button>
              <button class="toggle discard" aria-label={`Usuń z gry na stałe: ${name}`} title="Usuń z gry na stałe" onClick={() => removal.remove(card)}><Icon name="trash" /></button>
            </li>
          )
        })}
      </ul>
      {!shown.length && <p class="nothing">{query || filter !== 'all' ? 'Żadna karta nie pasuje.' : place === 'in' ? 'Talia jest pusta. Wylosuj karty albo dodaj je z odłożonych.' : 'Nie ma odłożonych kart. Wszystkie zebrane utwory są w talii.'}</p>}
      {shown.length > limit && <button class="show-more" onClick={() => setLimit(limit + PAGE)}>Pokaż kolejne ({shown.length - limit})</button>}

      {removal.notice}
      {edited && (
        <CardDialog
          card={edited}
          years={years}
          showYears={showYears}
          change={(edit, label) => change(edited.id, edit, label)}
          remove={() => { setEditing(null); removal.remove(edited) }}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  )
}

/** Liczba kart, losowanie i jego limity. */
function Size({ cards, chosen, update, printLink }: { cards: Card[]; chosen: Card[]; update: UpdateCards; printLink: string }) {
  const [form, setForm] = useState(loadLimits)
  const [result, setResult] = useState('')
  const limits = { perDecade: number(form.perDecade), perArtist: number(form.perArtist), perPerson: number(form.perPerson) }
  const all = chosen.length === cards.length
  const count = all ? USUAL_DECK : chosen.length
  // Pole ma stałą szerokość, żeby przyciski + i − nie uciekały spod palca, gdy przybywa cyfr.
  const digits = Math.max(2, String(cards.length).length)

  function resize(size: number) {
    const target = Math.max(0, Math.min(size, cards.length))
    if (target === chosen.length) return setResult('')
    const next = resizeDeck(cards, { count: target, ...limits })
    const reached = next.filter((card) => card.selected).length
    if (reached !== chosen.length) update(() => next, 'liczba kart')
    setResult(reached < target ? 'Pozostałe utwory nie mają roku albo powtarzają się w talii.' : reached > target ? `Zostało ${cardCount(reached)}, bo tyle jest przypiętych.` : '')
  }

  function draw() {
    const picked = pickDeck(cards, { count, ...limits })
    const ids = new Set(picked.map((card) => card.id))
    update((list) => list.map((card) => ({ ...card, selected: ids.has(card.id) })), 'losowanie')
    const perYear = [...countByYear(picked).values()]
    const [least, most] = [Math.min(...perYear), Math.max(...perYear)]
    setResult([
      picked.length < count && `Pasuje tylko ${cardCount(picked.length)}. Zwiększ limity albo dodaj utwory.`,
      perYear.length > 0 && `Różnych lat: ${perYear.length}, na każdy ${least === most ? cardCount(least) : `od ${least} do ${most} kart`}.`,
    ].filter(Boolean).join(' '))
  }

  const field = (key: keyof typeof form, label: string) => (
    <label class="field">
      {label}
      <input inputMode="numeric" value={form[key]} placeholder="bez limitu" onInput={(event) => { const next = { ...form, [key]: event.currentTarget.value }; setForm(next); saveLimits(next) }} />
    </label>
  )

  return (
    <div class="size">
      <div class="size-main">
        <div class="counter" style={{ '--digits': digits }}>
          <button class="round" aria-label="Jedna karta mniej" disabled={!chosen.length} onClick={() => resize(chosen.length - 1)}><Icon name="minus" /></button>
          <h1>
            <input
              key={chosen.length}
              inputMode="numeric"
              aria-label="Liczba kart w talii"
              maxLength={4}
              style={{ width: `${digits + 0.06}ch` }}
              defaultValue={String(chosen.length)}
              onInput={(event) => { event.currentTarget.style.width = `${Math.max(digits, event.currentTarget.value.length) + 0.06}ch` }}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              onChange={(event) => {
                const size = Number.parseInt(event.currentTarget.value, 10)
                // Gdy talia się nie zmieni, np. po wpisaniu liczby większej niż wszystkie karty, wraca poprzednia.
                event.currentTarget.value = String(chosen.length)
                event.currentTarget.style.width = `${digits + 0.06}ch`
                if (!Number.isNaN(size)) resize(size)
              }}
            />
            {' '}<span class="word">{plural(chosen.length, 'karta', 'karty', 'kart').split(' ').at(-1)}</span>
          </h1>
          <button class="round" aria-label="Jedna karta więcej" disabled={all} onClick={() => resize(chosen.length + 1)}><Icon name="plus" /></button>
        </div>
        <div class="actions">
          {(!all || cards.length > USUAL_DECK) && (
            <button class="big" onClick={draw}><Icon name="mix" /> {all ? `Wylosuj ${USUAL_DECK} kart` : 'Losuj jeszcze raz'}</button>
          )}
          <a class="button primary big to-print" href={printLink}>Do druku <Icon name="next" /></a>
        </div>
      </div>
      <p class="lead" role="status">
        {all ? 'W talii są wszystkie zebrane utwory.' : `Z ${plural(cards.length, 'zebranego utworu', 'zebranych utworów', 'zebranych utworów')}.`} {result}
      </p>
      <details>
        <summary>Limity losowania</summary>
        <div class="stack">
          <p class="hint">Losuję tak, żeby na każdy rok przypadało mniej więcej tyle samo kart. Limity obowiązują przy losowaniu, a przyciskami + i − możesz je przekroczyć.</p>
          <div class="fields">
            {field('perArtist', 'Najwięcej na wykonawcę')}
            {field('perDecade', 'Najwięcej na dekadę')}
            {field('perPerson', 'Najwięcej na osobę')}
          </div>
        </div>
      </details>
    </div>
  )
}
