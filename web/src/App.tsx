import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Card } from './deck'
import { DeckView } from './DeckView'
import { gameLink, Games } from './Games'
import { HowTo } from './HowTo'
import { Icon } from './Icon'
import { Import } from './Import'
import { Loading } from './Loading'
import { Logo } from './Logo'
import { Menu } from './Menu'
import { isRated } from './compose'
import { Mix } from './Mix'
import { PhoneApp } from './PhoneApp'
import { Print } from './Print'
import { PublicGame } from './Public'
import { finishLogin, isLoggedIn } from './spotify'
import { DECK_KEY, forgetSynced, gameName, GAMES_KEY, hasOwnDeck, loadDeleted, loadGames, loadSynced, loadYears, MAIN_GAME, removeGame, saveDeleted, saveGame, saveSynced, saveYears, takePlace, withCards, type Deck, type Game } from './storage'
import type { GameStore } from './sync'
import { useSync } from './SyncPanel'
import { message } from './text'
import { Visitor } from './Visitor'
import { useYearCheck } from './YearCheck'
import type { YearCache } from './years'

/** Zmienia karty. Z opisem trafia na listę „Cofnij”, bez opisu nie (zmiany w tle). */
export type UpdateCards = (change: (cards: Card[]) => Card[], undoLabel?: string) => void

const UNDO_LIMIT = 50
const HOW_TO = 'jak-grac'
const PUBLIC = 'publiczna'
const MIX = 'zloz'
const STEPS = { utwory: 'Dodaj utwory', talia: 'Karty', druk: 'Druk' }
type Step = keyof typeof STEPS
const SCENES = { utwory: 'sun', talia: 'paper', druk: 'ink' }

/** Adres ma postać #/gra/krok, więc przycisk „wstecz” w przeglądarce działa. */
function usePlace(): string[] {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const onChange = () => { setHash(location.hash); scrollTo(0, 0) }
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return hash.split('/').slice(1)
}

export function App() {
  const [games, setGames] = useState(loadGames)
  const [years, setYears] = useState(loadYears)
  const [undo, setUndo] = useState<{ label: string; game: Game }[]>([])
  const [loggedIn, setLoggedIn] = useState(isLoggedIn)
  const [notice, setNotice] = useState('')
  const [saved, setSaved] = useState(true)
  const [menu, setMenu] = useState(false)
  // Najświeższy stan, także dla zmian, które kończą się po następnym renderowaniu.
  const live = useRef(games)
  const liveYears = useRef(years)

  function show(next: Game[]) {
    live.current = next
    setGames(next)
  }
  function put(game: Game) {
    // Zapis od razu, żeby odświeżenie strony nie zgubiło ostatniej zmiany.
    setSaved(saveGame(game))
    show(live.current.some(({ id }) => id === game.id) ? live.current.map((other) => (other.id === game.id ? game : other)) : [...live.current, game])
  }
  function change(id: string, edit: (game: Game) => Game, undoLabel?: string) {
    const before = live.current.find((game) => game.id === id)
    // Sprawdzanie lat może się skończyć już po usunięciu gry.
    if (!before) return
    put(edit(before))
    if (undoLabel) setUndo((stack) => [...stack, { label: undoLabel, game: before }].slice(-UNDO_LIMIT))
  }
  function changeYears(edit: (years: YearCache) => YearCache) {
    liveYears.current = edit(liveYears.current)
    setYears(liveYears.current)
    saveYears(liveYears.current)
  }
  function drop(id: string) {
    removeGame(id)
    show(live.current.filter((game) => game.id !== id))
    setUndo((stack) => stack.filter(({ game }) => game.id !== id))
  }

  const store = useMemo<GameStore>(() => ({
    ids: () => live.current.map((game) => game.id),
    read(id) {
      const game: Deck = live.current.find((other) => other.id === id) ?? loadSynced(id) ?? { name: '', cards: [] }
      return { name: game.name, cards: game.cards, removed: game.removed, shared: game.shared, years: id === MAIN_GAME ? liveYears.current : {} }
    },
    apply(id, { name, cards, years, removed, shared }) {
      put({ id, name, cards, removed, shared })
      if (id === MAIN_GAME) changeYears(() => years)
      // Cofnięcie do stanu sprzed połączenia skasowałoby zmiany z drugiego urządzenia.
      setUndo((stack) => stack.filter(({ game }) => game.id !== id))
    },
    drop,
    synced: { load: loadSynced, save: saveSynced, forget: forgetSynced },
    deleted: { load: loadDeleted, save: saveDeleted },
  }), [])
  const sync = useSync(store, [games, years])
  const check = useYearCheck(years, changeYears)

  useEffect(() => {
    finishLogin()
      .then((finished) => {
        if (!finished) return
        setLoggedIn(true)
        location.hash = takePlace()
      })
      .catch((error) => setNotice(message(error)))

    // Strona otwarta w drugiej karcie przeglądarki pokazuje te same dane.
    const onStorage = ({ key }: StorageEvent) => {
      if (key !== GAMES_KEY && !key?.startsWith(DECK_KEY)) return
      show(loadGames())
      setUndo([])
    }
    addEventListener('storage', onStorage)
    return () => removeEventListener('storage', onStorage)
  }, [])

  // Gdy pobieranie się nie uda, a w przeglądarce są już jakieś gry, można na nich pracować dalej.
  const loading = sync.connected && !sync.ready && (sync.status.kind !== 'error' || !hasOwnDeck())
  useEffect(() => { if (loading) setMenu(false) }, [loading])

  const [place, placeStep, publicStep] = usePlace()
  const lastPlace = useRef('#/gry')
  if (place === HOW_TO) return <HowTo back={lastPlace.current} paper={placeStep === 'kartki'} />
  lastPlace.current = location.hash || '#/gry'
  if (place === PUBLIC && placeStep) return <PublicGame key={placeStep} id={placeStep} printing={publicStep === 'druk'} copy={copy} />
  if (loading) return <Loading sync={sync} />
  if (!sync.connected && !hasOwnDeck()) return <Visitor sync={sync} />

  // Dopóki gra jest jedna, półka tylko by przeszkadzała.
  // Pierwsza gra istnieje zawsze, ale pusta nie ma po co stać obok innych.
  const shelf = games.length > 1 ? games.filter(({ id, name, cards }) => id !== MAIN_GAME || name || cards.length) : games
  const game = games.find(({ id }) => id === (place || (shelf.length === 1 ? shelf[0].id : '')))
  // Bez oznaczeń, kto zna utwór, nie ma z czego składać.
  const mixable = shelf.some(({ cards }) => cards.some((card) => card.selected && isRated(card)))
  const step: Step = placeStep in STEPS ? (placeStep as Step) : game?.cards.length ? 'talia' : 'utwory'

  // „Cofnij” jest tylko tam, gdzie edytuje się karty, i dotyczy tylko otwartej gry.
  const lastChange = step === 'talia' ? undo.findLast((entry) => entry.game.id === game?.id) : undefined
  function undoLast() {
    if (!lastChange) return
    // Cofnięcie zmiany w kartach nie może przy okazji udostępnić ani wycofać gry.
    put({ ...lastChange.game, shared: game?.shared })
    setUndo(undo.filter((entry) => entry !== lastChange))
  }
  function add(name: string, cards: Card[]) {
    const id = crypto.randomUUID().slice(0, 8)
    put({ id, name, cards })
    return id
  }
  function create(name: string, cards: Card[] = []) {
    location.hash = gameLink(add(name, cards), cards.length ? 'talia' : 'utwory')
  }
  function copy(name: string, cards: Card[]) {
    create(live.current.some((game) => game.name === name) ? `${name} (kopia)` : name, cards)
  }
  function remove({ id, name }: Game) {
    if (!confirm(`Usunąć grę „${name}” ze wszystkimi kartami? ${sync.connected ? 'Odzyskasz ją tylko z historii repozytorium na GitHubie.' : 'Tego nie da się cofnąć.'}`)) return
    // Bez wcześniejszego zapisu na GitHubie nie ma tam czego usuwać.
    if (loadSynced(id)) saveDeleted([...loadDeleted(), id])
    setMenu(false)
    drop(id)
    location.hash = '#/gry'
  }
  function clear(id: string) {
    if (!confirm('Usunąć z tej gry wszystkie karty? Możesz to cofnąć, dopóki nie zamkniesz strony.')) return
    change(id, (now) => ({ ...now, cards: [] }), 'usunięcie kart')
    setMenu(false)
    // Tam jest „Cofnij”.
    location.hash = gameLink(id, 'talia')
  }

  const chosen = game?.cards.filter((card) => card.selected) ?? []
  const done = { utwory: false, talia: chosen.length > 0 && chosen.every((card) => card.yearChecked), druk: false }
  const rename = (name: string) => game && change(game.id, (now) => ({ ...now, name }), 'nazwa gry')
  const update: UpdateCards = (edit, undoLabel) => game && change(game.id, (now) => withCards(now, edit(now.cards)), undoLabel)

  return (
    <div class={`scene ${game ? SCENES[step] : 'sun'}`}>
      <header class="top">
        <a class="home" href="#/gry" aria-label="Hipster, wszystkie gry"><Logo onDark={!!game && step === 'druk'} /></a>
        {game && shelf.length > 1 && <a class="which" href="#/gry" title="Zmień grę">{gameName(game)}</a>}
        {game && (
          <nav class="steps" aria-label="Kroki">
            {Object.entries(STEPS).map(([key, label]) => (
              <a href={gameLink(game.id, key)} aria-current={key === step ? 'step' : undefined}>{key !== step && done[key as Step] && <Icon name="check" />}{label}</a>
            ))}
          </nav>
        )}
        <div class="side">
          {lastChange && <button class="undo" onClick={undoLast} aria-label={`Cofnij: ${lastChange.label}`} title={`Cofnij: ${lastChange.label}`}><Icon name="undo" /> <span>Cofnij</span></button>}
          <PhoneApp />
          <button class="round" aria-label="Nazwa, plik i zapis" onClick={() => setMenu(true)}><Icon name="more" /></button>
        </div>
      </header>

      {notice && <p class="alert page-alert" role="alert">{notice} <button class="link" onClick={() => setNotice('')}>Zamknij</button></p>}
      {!saved && <p class="alert page-alert" role="alert">Przeglądarka nie zapisała ostatnich zmian. Pobierz grę do pliku, żeby ich nie stracić.</p>}
      {sync.status.kind === 'error' && <p class="alert page-alert" role="alert">{sync.status.text} Zmiany są w tej przeglądarce.</p>}

      {!game ? (place === MIX && mixable ? <Mix games={shelf} create={create} canShare={sync.canShare} /> : <Games games={shelf} create={create} mixLink={mixable ? `#/${MIX}` : undefined} withPublic={!sync.canShare} />)
        : step === 'utwory' ? (
          <Import
            key={game.id}
            update={update}
            onDeckName={(name) => change(game.id, (now) => (now.name ? now : { ...now, name }))}
            loggedIn={loggedIn}
            setLoggedIn={setLoggedIn}
            cards={chosen}
            removed={game.removed}
            deckLink={gameLink(game.id, 'talia')}
          />
        ) : !game.cards.length ? (
          <main class="blank"><h1>Najpierw utwory</h1><p class="lead">Ta gra nie ma jeszcze żadnej karty.</p><a class="button primary big" href={gameLink(game.id, 'utwory')}>Dodaj utwory <Icon name="next" /></a></main>
        ) : step === 'talia' ? (
          <DeckView key={game.id} game={game} rename={rename} years={years} check={check} update={update} addGame={add} sync={sync} setShared={(shared) => { change(game.id, (now) => ({ ...now, shared })); sync.syncNow() }} />
        ) : (
          <Print key={game.id} name={gameName(game)} cards={chosen} deckLink={gameLink(game.id, 'talia')} />
        )}

      {menu && (
        <Menu
          game={game}
          rename={rename}
          remove={() => game && remove(game)}
          clear={() => game && clear(game.id)}
          sync={sync}
          onClose={() => setMenu(false)}
        />
      )}
    </div>
  )
}
