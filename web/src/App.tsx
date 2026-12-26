import { useEffect, useRef, useState } from 'preact/hooks'
import { Chart } from './Chart'
import { serializeDeck, type Card } from './deck'
import { Import } from './Import'
import { Logo } from './Logo'
import { Picker } from './Picker'
import { download } from './download'
import { Print } from './Print'
import { finishLogin, isLoggedIn } from './spotify'
import { DECK_KEY, loadDeck, loadYears, saveDeck, saveYears, type Deck } from './storage'
import { SyncPanel, syncText, useSync } from './SyncPanel'
import { Table } from './Table'
import { cardCount, message } from './text'
import { YearCheck } from './YearCheck'

/** Zmienia karty. Z opisem trafia na listę „Cofnij”, bez opisu nie (zmiany w tle). */
export type UpdateCards = (change: (cards: Card[]) => Card[], undoLabel?: string) => void

const UNDO_LIMIT = 50

export function App() {
  const [deck, setDeck] = useState(loadDeck)
  const [years, setYears] = useState(loadYears)
  const [undo, setUndo] = useState<{ label: string; deck: Deck }[]>([])
  const [loggedIn, setLoggedIn] = useState(isLoggedIn)
  const [notice, setNotice] = useState('')
  const [saved, setSaved] = useState(true)
  // Nie zapamiętuję tego wyboru: po każdym otwarciu strony lata są ukryte.
  const [showYears, setShowYears] = useState(false)
  const current = useRef(deck)
  const currentYears = useRef(years)
  currentYears.current = years

  function replace(next: Deck, undoLabel?: string) {
    const before = current.current
    current.current = next
    setDeck(next)
    // Zapis od razu, żeby odświeżenie strony nie zgubiło ostatniej zmiany.
    setSaved(saveDeck(next))
    if (undoLabel) setUndo((stack) => [...stack, { label: undoLabel, deck: before }].slice(-UNDO_LIMIT))
  }
  const update: UpdateCards = (change, undoLabel) => replace({ ...current.current, cards: change(current.current.cards) }, undoLabel)

  const sync = useSync(
    { ...deck, years },
    () => ({ ...current.current, years: currentYears.current }),
    ({ years, ...next }) => {
      replace(next)
      setYears(years)
      // Cofnięcie do stanu sprzed połączenia skasowałoby zmiany z drugiego urządzenia.
      setUndo([])
    },
  )

  useEffect(() => {
    finishLogin()
      .then((finished) => finished && setLoggedIn(true))
      .catch((error) => setNotice(message(error)))

    // Strona otwarta w drugiej karcie przeglądarki pokazuje te same dane.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DECK_KEY) return
      current.current = loadDeck()
      setDeck(current.current)
      setUndo([])
    }
    addEventListener('storage', onStorage)
    return () => removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => void saveYears(years), [years])

  function undoLast() {
    const last = undo.at(-1)
    if (!last) return
    replace(last.deck)
    setUndo(undo.slice(0, -1))
  }

  const chosen = deck.cards.filter((card) => card.selected)
  const unchecked = chosen.filter((card) => !card.yearChecked).length

  const exportDeck = () => download(serializeDeck(deck.name, chosen), 'application/json', deck.name || 'deck', 'json')

  function clear() {
    if (!confirm('Usunąć wszystkie karty i zacząć nową talię? Możesz to cofnąć, dopóki nie zamkniesz strony.')) return
    replace({ name: '', cards: [] }, 'nowa talia')
  }

  return (
    <>
      <header>
        <h1><Logo /></h1>
        <input
          class="deck-name"
          value={deck.name}
          placeholder="Nazwa talii"
          aria-label="Nazwa talii"
          onChange={(event) => replace({ ...current.current, name: event.currentTarget.value }, 'nazwa talii')}
        />
        <button onClick={undoLast} disabled={!undo.length} title={undo.at(-1)?.label}>
          Cofnij{undo.length > 0 && <span class="undo-label">: {undo.at(-1)!.label}</span>}
        </button>
      </header>

      <main class={deck.cards.length ? '' : 'empty'}>
        {notice && <p class="alert" role="alert">{notice} <button class="link" onClick={() => setNotice('')}>Zamknij</button></p>}
        {!saved && <p class="alert" role="alert">Przeglądarka nie zapisała ostatnich zmian. Pobierz talię do pliku, żeby ich nie stracić.</p>}

        <Import
          update={update}
          onDeckName={(name) => !current.current.name && replace({ ...current.current, name })}
          loggedIn={loggedIn}
          setLoggedIn={setLoggedIn}
          empty={!deck.cards.length}
        />

        {deck.cards.length > 0 && (
          <>
            <section>
              <h2>Talia</h2>
              <p class="total">
                <strong>{cardCount(chosen.length)}</strong> w talii
                {deck.cards.length > chosen.length && <> · {deck.cards.length - chosen.length} odznaczonych</>}
              </p>
              {unchecked > 0 && <p class="warning">Niesprawdzony rok: {cardCount(unchecked)}. Sprawdź lata przed drukiem.</p>}
              <Chart cards={chosen} showYears={showYears} />
              <div class="actions">
                <a class="button primary" href="#druk">Karty do druku (PDF)</a>
                <button onClick={exportDeck} disabled={!chosen.length}>Pobierz talię (deck.json)</button>
                <button onClick={clear}>Nowa talia</button>
              </div>
              <p class="hint">
                {syncText(sync.status)} <a href="#zapis">Zapis między urządzeniami</a>. Do pliku i do druku trafiają tylko zaznaczone karty.
              </p>
            </section>

            <YearCheck cards={deck.cards} years={years} setYears={setYears} update={update} />
            <Picker cards={deck.cards} update={update} />
            <Table cards={deck.cards} years={years} update={update} showYears={showYears} setShowYears={setShowYears} />
            <Print name={deck.name} cards={chosen} showYears={showYears} setShowYears={setShowYears} />
          </>
        )}
        <SyncPanel sync={sync} />
      </main>
    </>
  )
}
