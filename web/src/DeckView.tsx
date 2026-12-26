import { useMemo, useRef, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import { CardDialog } from './CardDialog'
import { CardFace } from './CardFace'
import type { Card } from './deck'
import { gameLink } from './Games'
import { Icon } from './Icon'
import { bestOf, cleanTitle, duplicateGroups, fold, withCleanTitle } from './normalize'
import { countByYear, pickDeck } from './pick'
import { useRemoval } from './removal'
import { Share } from './Share'
import { gameName, loadLimits, saveLimits, type Game } from './storage'
import type { Sync } from './SyncPanel'
import { cardCount, plural, splitTags } from './text'
import { YearStrip, type useYearCheck } from './YearCheck'
import { YearsSwitch } from './YearsSwitch'
import { yearStatus, type YearCache } from './years'

interface Props {
  game: Game
  rename: (name: string) => void
  years: YearCache
  check: ReturnType<typeof useYearCheck>
  update: UpdateCards
  /** Dodaje osobną grę i zwraca jej id. */
  addGame: (name: string, cards: Card[]) => string
  sync: Sync
  setShared: (shared: boolean) => void
}

const FILTERS = { all: 'Wszystkie', different: 'Dwa możliwe lata', unchecked: 'Niesprawdzony rok', duplicates: 'Powtórzone piosenki', pinned: 'Zostające przy zmniejszaniu', aside: 'Odłożone wcześniej' }
type Filter = keyof typeof FILTERS
const SORTS = { added: 'Kolejność dodania', artist: 'Wykonawca', title: 'Tytuł', year: 'Rok', addedBy: 'Osoba' }
type Sort = keyof typeof SORTS

const USUAL_SIZE = 60
const PAGE = 120
const number = (text: string) => (Number.parseInt(text, 10) > 0 ? Number.parseInt(text, 10) : undefined)

export function DeckView({ game, rename, years, check, update, addGame, sync, setShared }: Props) {
  // Nie zapamiętuję tych wyborów: po każdym wejściu tytuły i lata są schowane, żeby nikt nie podejrzał ich przypadkiem.
  const [listed, setListed] = useState(false)
  const [showYears, setShowYears] = useState(false)
  const list = useRef<HTMLDetailsElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [chosenSort, setSort] = useState<Sort>('added')
  // Kolejność według roku i szukanie po roku też by go zdradziły.
  const sort = chosenSort === 'year' && !showYears ? 'added' : chosenSort
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<string | null>(null)
  const removal = useRemoval(game.cards, update)

  const cards = useMemo(() => game.cards.filter((card) => card.selected), [game.cards])
  const aside = useMemo(() => game.cards.filter((card) => !card.selected), [game.cards])
  const groups = useMemo(() => duplicateGroups(cards), [cards])
  const messy = useMemo(() => cards.filter((card) => cleanTitle(card.title) !== card.title).length, [cards])
  const cleaned = cards.filter((card) => card.originalTitle !== undefined).length

  const shown = useMemo(() => {
    const words = fold(query).split(' ').filter(Boolean)
    const source = filter === 'duplicates' ? groups.flat() : filter === 'aside' ? aside : [...cards]
    const result = source.filter((card) => {
      if (filter === 'unchecked' && card.yearChecked) return false
      if (filter === 'different' && yearStatus(card, years).kind !== 'different') return false
      if (filter === 'pinned' && !card.pinned) return false
      if (!words.length) return true
      const text = fold([card.artist, card.title, showYears ? card.year : '', card.addedBy, ...card.tags].join(' '))
      return words.every((word) => text.includes(word))
    })
    return sort === 'added' ? result : result.sort((a, b) => (sort === 'year' ? (a.year ?? 0) - (b.year ?? 0) : a[sort].localeCompare(b[sort], 'pl')))
  }, [cards, aside, groups, years, query, filter, sort, showYears])
  const shownIds = new Set(shown.map((card) => card.id))

  const change = (id: string, edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (card.id === id ? edit(card) : card)), label)
  const changeShown = (edit: (card: Card) => Card, label: string) => update((list) => list.map((card) => (shownIds.has(card.id) ? edit(card) : card)), label)

  const keepBest = () => {
    const drop = new Set(groups.flatMap((group) => group.filter((card) => card !== bestOf(group)).map((card) => card.id)))
    update((list) => list.filter((card) => !drop.has(card.id)), 'usunięcie powtórek')
  }
  const addAside = () => { update((list) => list.map((card) => (card.selected ? card : { ...card, selected: true })), 'dodanie odłożonych'); setFilter('all') }
  const dropAside = () => { update((list) => list.filter((card) => card.selected), 'usunięcie odłożonych'); setFilter('all') }

  function showOnly(next: Filter) {
    setFilter(next)
    setListed(true)
    // Lista jest pod paskami, na telefonie zwykle poza ekranem.
    requestAnimationFrame(() => list.current?.scrollIntoView())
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

  const edited = game.cards.find((card) => card.id === editing)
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
      <Overview game={game} cards={cards} rename={rename} update={update} addGame={addGame} />
      {sync.canShare && <Share game={game} sync={sync} setShared={setShared} />}
      {aside.length > 0 && (
        <div class="strip">
          <p><strong>{plural(aside.length, 'karta jest', 'karty są', 'kart jest')} poza grą.</strong> To karty odłożone wcześniej. Teraz kart już się nie odkłada, więc dodaj je do gry albo usuń.</p>
          <div class="actions">
            <button onClick={() => showOnly('aside')}>Pokaż</button>
            <button onClick={addAside}>Dodaj do gry</button>
            <button onClick={dropAside}>Usuń</button>
          </div>
        </div>
      )}
      <YearStrip game={game.id} cards={cards} years={years} check={check} update={update} edit={setEditing} removal={removal} />
      {groups.length > 0 && (
        <div class="strip">
          <p><strong>{plural(groups.length, 'piosenka powtarza', 'piosenki powtarzają', 'piosenek powtarza')} się w grze.</strong></p>
          <div class="actions">
            <button onClick={() => showOnly('duplicates')}>Pokaż</button>
            <button class="primary" onClick={keepBest}>Zostaw po jednej</button>
          </div>
        </div>
      )}

      <details class="list" ref={list} open={listed} onToggle={(event) => setListed(event.currentTarget.open)}>
        <summary>{listed ? 'Schowaj karty' : 'Pokaż karty z tytułami'}</summary>
        {/* Zamknięta lista nie istnieje na stronie, więc nie znajdzie jej nawet szukanie w przeglądarce. */}
        {listed && (
          <>
            <div class="bar">
              <input type="search" value={query} placeholder="Szukaj kart" aria-label="Szukaj kart" onInput={(event) => { setQuery(event.currentTarget.value); setLimit(PAGE) }} />
            </div>
            <details class="tools">
              <summary>Filtry i zmiany w wielu kartach</summary>
              <div class="stack">
                <div class="fields">
                  {select('Pokaż', filter, Object.entries(FILTERS).filter(([key]) => key !== 'aside' || aside.length > 0), setFilter)}
                  {select('Ułóż według', sort, Object.entries(SORTS).filter(([key]) => showYears || key !== 'year'), setSort)}
                </div>
                <YearsSwitch show={showYears} setShow={setShowYears} />
                <form class="fields" onSubmit={editMany}>
                  <label class="field">Osoba dla {cardCount(shown.length)} poniżej<input name="person" placeholder="np. Ola" /></label>
                  <label class="field">Dodaj im tagi<input name="tags" placeholder="np. rap, lato" /></label>
                  <button disabled={!shown.length}>Zapisz</button>
                </form>
                <div class="actions">
                  {messy > 0 && <button onClick={() => update((list) => list.map(withCleanTitle), 'czyszczenie tytułów')}>Usuń dopiski z tytułów ({messy})</button>}
                  {cleaned > 0 && <button onClick={() => update((list) => list.map((card) => (card.originalTitle === undefined ? card : { ...card, title: card.originalTitle, originalTitle: undefined })), 'przywrócenie tytułów')}>Przywróć oryginalne tytuły ({cleaned})</button>}
                  {game.shared
                    ? <span class="hint">Gra jest publiczna, więc karty usuwa się z niej tylko pojedynczo.</span>
                    : <button class="danger" disabled={!shown.length} onClick={() => update((list) => list.filter((card) => !shownIds.has(card.id)), 'usunięcie kart')}>Usuń pokazane ({shown.length})</button>}
                </div>
              </div>
            </details>

            {filter !== 'all' && <p class="filter-note">{FILTERS[filter]}: {cardCount(shown.length)}. <button class="link" onClick={() => setFilter('all')}>Pokaż wszystkie</button></p>}

            <ul class="cards">
              {shown.slice(0, limit).map((card, index) => {
                const name = [card.title || card.id, card.artist].filter(Boolean).join(', ')
                const flag = card.year === null ? 'brak roku' : yearStatus(card, years).kind === 'different' ? 'dwa lata' : ''
                return (
                  <li key={card.id} style={{ '--turn': `${[-1.6, 0.9, -0.5, 1.5, -1, 0.6, 1.8, -1.3][index % 8]}deg` }}>
                    <button class="card" aria-label={`Popraw: ${name}${flag && ` (${flag})`}`} onClick={() => setEditing(card.id)}>
                      <CardFace card={card} showYear={showYears} />
                      {flag && <span class="flag">{flag}</span>}
                      {card.pinned && <span class="pinned" title="Zostaje przy zmniejszaniu gry"><Icon name="pin" /></span>}
                    </button>
                    {card.selected
                      ? <button class="toggle" aria-label={`Usuń: ${name}`} title="Usuń" onClick={() => removal.remove(card)}><Icon name="trash" /></button>
                      : <button class="toggle" aria-label={`Dodaj do gry: ${name}`} title="Dodaj do gry" onClick={() => change(card.id, (c) => ({ ...c, selected: true }), 'dodanie karty')}><Icon name="plus" /></button>}
                  </li>
                )
              })}
            </ul>
            {!shown.length && <p class="nothing">{query || filter !== 'all' ? 'Żadna karta nie pasuje.' : 'W grze nie ma jeszcze kart.'}</p>}
            {shown.length > limit && <button class="show-more" onClick={() => setLimit(limit + PAGE)}>Pokaż kolejne ({shown.length - limit})</button>}
          </>
        )}
      </details>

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

/** Nazwa gry, liczba kart i zmniejszanie. Publiczna gra zostaje cała, a mniejsza jest jej osobną kopią. */
function Overview({ game, cards, rename, update, addGame }: Pick<Props, 'game' | 'rename' | 'update' | 'addGame'> & { cards: Card[] }) {
  const [form, setForm] = useState(loadLimits)
  const [size, setSize] = useState(String(USUAL_SIZE))
  // Opis dotyczy tylko gry w tej wielkości. Po cofnięciu zmniejszenia znika.
  const [result, setResult] = useState<{ size: number; text: string; copy?: { id: string; name: string } }>({ size: 0, text: '' })
  const count = number(size) ?? 0

  function shrink() {
    const picked = pickDeck(cards, { count, perDecade: number(form.perDecade), perArtist: number(form.perArtist), perPerson: number(form.perPerson) })
    const keep = new Set(picked.map((card) => card.id))
    let copy
    if (game.shared) {
      const name = `${gameName(game)}, ${cardCount(picked.length)}`
      copy = { name, id: addGame(name, cards.filter((card) => keep.has(card.id))) }
    } else update((list) => list.filter((card) => !card.selected || keep.has(card.id)), 'zmniejszenie gry')
    const perYear = [...countByYear(picked).values()]
    const [least, most] = [Math.min(...perYear), Math.max(...perYear)]
    setResult({ copy, size: copy ? cards.length : picked.length, text: [
      copy ? 'Ta gra się nie zmieniła.' : `Usunięte karty: ${cards.length - picked.length}.`,
      picked.length < count && `W tych limitach mieści się tylko ${cardCount(picked.length)}.`,
      picked.length > count && `Wyszło ${cardCount(picked.length)}, bo tyle jest przypiętych.`,
      perYear.length > 0 && `Różnych lat: ${perYear.length}, na każdy ${least === most ? cardCount(least) : `od ${least} do ${most} kart`}.`,
      !copy && 'Jeśli to nie to, kliknij „Cofnij” u góry strony.',
    ].filter(Boolean).join(' ') })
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
        <div>
          <label class="game-name">
            <input
              key={game.name} defaultValue={gameName(game)} maxLength={60} aria-label="Nazwa gry"
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              onChange={(event) => {
                const name = event.currentTarget.value.trim()
                if (name) rename(name)
                else event.currentTarget.value = gameName(game)
              }}
            />
            <Icon name="pencil" />
          </label>
          <h1>{cardCount(cards.length)}</h1>
        </div>
        <div class="actions">
          <a class="button big" href={gameLink(game.id, 'utwory')}><Icon name="plus" /> Dodaj utwory</a>
          <a class="button primary big to-print" href={gameLink(game.id, 'druk')}>Do druku <Icon name="next" /></a>
        </div>
      </div>
      {cards.length > 1 && (
        <details>
          <summary>{game.shared ? 'Zrób mniejszą kopię' : 'Zmniejsz grę'}</summary>
          <div class="stack">
            <p class="hint">{game.shared
              ? 'Ta gra jest publiczna, więc zostanie cała. Powstanie z niej osobna gra z tyloma kartami, ile wpiszesz, mniej więcej po równo z każdego roku.'
              : 'Zostawię tyle kart, ile wpiszesz, mniej więcej po równo z każdego roku. Resztę usunę.'}</p>
            <div class="fields">
              <label class="field">{game.shared ? 'Ile kart w kopii' : 'Ile kart zostawić'}<input inputMode="numeric" value={size} maxLength={4} onInput={(event) => setSize(event.currentTarget.value)} /></label>
              {field('perArtist', 'Najwięcej na wykonawcę')}
              {field('perDecade', 'Najwięcej na dekadę')}
              {field('perPerson', 'Najwięcej na osobę')}
            </div>
            <div class="actions">
              <button class="primary" disabled={!count || count >= cards.length} onClick={shrink}>{game.shared ? 'Zrób kopię' : 'Zmniejsz'}{count > 0 && count < cards.length && `: ${cardCount(count)}`}</button>
              <span role="status">
                {result.size === cards.length ? <>{result.copy && <>Gotowa: <a href={gameLink(result.copy.id, 'talia')}>{result.copy.name}</a>. </>}{result.text}</>
                  : count >= cards.length ? `W grze jest ${cardCount(cards.length)}, więc wpisz mniejszą liczbę.` : ''}
              </span>
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
