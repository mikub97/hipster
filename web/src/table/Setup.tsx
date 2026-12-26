import { useEffect } from 'preact/hooks'
import { Icon } from '../Icon'
import { cardCount } from '../text'
import type { TableView } from './link'
import type { Send } from './Lobby'

const GOALS = [
  { cards: 10, name: '10 kart', note: 'zwykła gra' },
  { cards: 5, name: '5 kart', note: 'krótsza gra' },
]

/** DJ wybiera, w co i do ilu kart gracie. */
export function Setup({ view, send, onDone }: { view: TableView; send: Send; onDone: () => void }) {
  const { games, loading, offline, problem } = view.library!
  useEffect(() => {
    if (!games.length) send({ type: 'library' })
  }, [])
  return (
    <main class="lobby">
      <section class="stack">
        <h1>W co gracie?</h1>
        {problem && (
          <div class="alert" role="alert">
            <p>{problem}</p>
            <button class="small" onClick={() => send({ type: 'library' })}>Spróbuj ponownie</button>
          </div>
        )}
        {loading && <progress aria-label="Wczytywanie" />}
        <ul class="choices">
          {games.map(({ id, name, count }) => (
            <li key={id}>
              <button aria-pressed={view.game?.id === id} disabled={loading} onClick={() => send({ type: 'pick', game: id })}>
                <span class="who"><strong>{name}</strong><span class="hint">{cardCount(count)}</span></span>
                {view.game?.id === id && <Icon name="check" />}
              </button>
            </li>
          ))}
        </ul>
        {offline && <p class="hint">Nie ma internetu, więc widać gry pobrane wcześniej.</p>}
      </section>
      <section class="stack">
        <h2>Kto pierwszy zbierze</h2>
        <div class="choices two">
          {GOALS.map(({ cards, name, note }) => (
            <button aria-pressed={view.goal === cards} onClick={() => send({ type: 'goal', goal: cards })}>
              <span class="who"><strong>{name}</strong><span class="hint">{note}</span></span>
            </button>
          ))}
        </div>
      </section>
      <div class="bar"><button class="primary big" disabled={!view.game || loading} onClick={onDone}>Dalej</button></div>
    </main>
  )
}
