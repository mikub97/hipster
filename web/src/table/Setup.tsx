import { useEffect } from 'preact/hooks'
import { Icon } from '../Icon'
import { cardCount } from '../text'
import type { TableView } from './link'
import type { Send } from './Lobby'

const GOALS = [
  { cards: 10, name: '10 kart', note: 'zwykła gra' },
  { cards: 5, name: '5 kart', note: 'krótsza gra' },
]

const MODES = [
  { mode: 'AXIS', name: 'Oś czasu', note: 'Po kolei układacie utwory według roku.' },
  { mode: 'MELODY', name: 'Jaka to melodia?', note: 'Wszyscy naraz wybierają tytuł. Liczy się czas.' },
  { mode: 'SAMPLED', name: 'Who sampled?', note: 'Gra oryginał, a Wy zgadujecie hip-hop, który wziął z niego sampel.' },
] as const

const ROUNDS = {
  MELODY: [
    { rounds: 10, name: '10 utworów', note: 'krótsza gra' },
    { rounds: 20, name: '20 utworów', note: 'dłuższa gra' },
  ],
  SAMPLED: [
    { rounds: 5, name: '5 utworów', note: 'krótsza gra' },
    { rounds: 10, name: '10 utworów', note: 'dłuższa gra' },
  ],
}

/** Czy DJ ma już z czego grać. */
export const isReady = (view: TableView) => (view.mode === 'SAMPLED' ? !!view.pairs?.count : !!view.game && !view.library?.loading)

/** DJ wybiera, w co gracie, jakie utwory i jak długo. */
export function Setup({ view, send, onDone }: { view: TableView; send: Send; onDone: () => void }) {
  useEffect(() => {
    if (!view.library!.games.length) send({ type: 'library' })
  }, [])
  return (
    <main class="lobby">
      <section class="stack">
        <h1>W co gracie?</h1>
        <div class="choices modes">
          {MODES.map(({ mode, name, note }) => (
            <button aria-pressed={view.mode === mode} onClick={() => send({ type: 'mode', mode })}>
              <span class="who"><strong>{name}</strong><span class="hint">{note}</span></span>
              {view.mode === mode && <Icon name="check" />}
            </button>
          ))}
        </div>
      </section>
      {view.mode === 'SAMPLED' ? <Pairs view={view} send={send} /> : <Games view={view} send={send} />}
      <section class="stack">
        <h2>{view.mode === 'AXIS' ? 'Kto pierwszy zbierze' : 'Ile utworów'}</h2>
        <div class="choices two">
          {view.mode === 'AXIS'
            ? GOALS.map(({ cards, ...text }) => <Length key={cards} {...text} chosen={view.goal === cards} onChoose={() => send({ type: 'goal', goal: cards })} />)
            : ROUNDS[view.mode].map(({ rounds, ...text }) => <Length key={rounds} {...text} chosen={view.rounds === rounds} onChoose={() => send({ type: 'rounds', rounds })} />)}
        </div>
      </section>
      <div class="bar"><button class="primary big" disabled={!isReady(view)} onClick={onDone}>Dalej</button></div>
    </main>
  )
}

function Games({ view, send }: { view: TableView; send: Send }) {
  const { games, loading, offline, problem } = view.library!
  return (
    <section class="stack">
      <h2>Z jakiej gry są utwory</h2>
      {problem && <Problem text={problem} onRetry={() => send({ type: 'library' })} />}
      {loading && <progress aria-label="Wczytywanie" />}
      <ul class="choices games">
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
  )
}

/** „Who sampled?” ma jedną wspólną listę utworów, więc nie ma czego wybierać. Widać ją tylko, dopóki się nie wczyta. */
function Pairs({ view, send }: { view: TableView; send: Send }) {
  const { count, loading, problem } = view.pairs!
  if (problem) return <section class="stack"><Problem text={problem} onRetry={() => send({ type: 'mode', mode: 'SAMPLED' })} /></section>
  return !count && loading ? <section class="stack"><progress aria-label="Wczytywanie utworów" /></section> : null
}

const Problem = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div class="alert" role="alert">
    <p>{text}</p>
    <button class="small" onClick={onRetry}>Spróbuj ponownie</button>
  </div>
)

const Length = ({ name, note, chosen, onChoose }: { name: string; note: string; chosen: boolean; onChoose: () => void }) => (
  <button aria-pressed={chosen} onClick={onChoose}>
    <span class="who"><strong>{name}</strong><span class="hint">{note}</span></span>
  </button>
)
