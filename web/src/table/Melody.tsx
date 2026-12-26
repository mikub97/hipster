import { useEffect, useState } from 'preact/hooks'
import { Controls, Flip } from './Board'
import type { TableView } from './link'
import type { Send } from './Lobby'
import { Accepted, Clock, Count, Onward, Ready, Scores, standstill, useElapsed } from './Quiz'

const MOST = 100
const LEAST = 50

/** „Jaka to melodia?”: cztery odpowiedzi, a im szybciej, tym więcej punktów. */
export function Melody({ view, at, send, onInvite }: { view: TableView; at: number; send: Send; onInvite: () => void }) {
  const quiz = view.quiz!
  useEffect(() => scrollTo({ top: 0 }), [view.round, !quiz.card])
  return (
    <main class="board">
      <Scores view={view} />
      {quiz.card ? <Answer key={view.round} view={view} /> : <Question key={view.round} view={view} at={at} send={send} />}
      {view.isHost && quiz.card && <p><button class="link" onClick={onInvite}>Pokaż kod do dołączenia</button></p>}
      <div class="bar">
        {view.isHost && <Controls view={view} send={send} onlyPause />}
        {quiz.card ? <Onward view={view} at={at} send={send} /> : <Worth view={view} at={at} />}
      </div>
    </main>
  )
}

function Question({ view, at, send }: { view: TableView; at: number; send: Send }) {
  const quiz = view.quiz!
  /** Odpowiedź z tego telefonu. Widać ją od razu, a stół dowiaduje się chwilę później. */
  const [mine, setMine] = useState<number>()
  const yours = quiz.yours ?? mine

  async function answer(choice: number) {
    setMine(choice)
    if (!(await send({ type: 'answer', round: view.round, choice }))) setMine(undefined)
  }

  if (!quiz.choices) return <Ready view={view} />
  return (
    <>
      <section class="status" role="status">
        <Count view={view} />
        <h1>Co to za utwór?</h1>
        <Clock quiz={quiz} at={at} />
      </section>
      <div class="answers">
        {quiz.choices.map(({ artist, title }, choice) => (
          <button key={choice} aria-pressed={yours === choice} disabled={!quiz.taking || !quiz.running || yours !== undefined} onClick={() => answer(choice)}>
            <span class="who"><strong>{title}</strong><span class="hint">{artist}</span></span>
          </button>
        ))}
      </div>
    </>
  )
}

/** Dolny pasek w trakcie rundy: ile jeszcze można zdobyć albo na co czekamy. */
function Worth({ view, at }: { view: TableView; at: number }) {
  const quiz = view.quiz!
  const passed = quiz.elapsed + useElapsed(at, quiz.running)
  if (quiz.yours !== undefined) return <Accepted />
  const still = standstill(view)
  if (still) return <p class="next">{still}</p>
  const worth = Math.max(LEAST, Math.round(MOST - ((MOST - LEAST) * passed) / quiz.limit))
  return <p class="next">Do zdobycia: {worth}</p>
}

function Answer({ view }: { view: TableView }) {
  const { card, results, right, choices, yours, taking } = view.quiz!
  const mine = results!.find(({ player }) => player === view.you)
  const name = (id: number) => (id === view.you ? 'Ty' : view.players.find((player) => player.id === id)?.name)
  return (
    <>
      <section class="status" role="status">
        <Flip card={card!} />
        <h1 class="verdict">{!taking ? 'Oto odpowiedź' : yours === undefined ? 'Czas minął' : yours === right ? `Dobrze! +${mine?.points ?? 0}` : 'Pudło!'}</h1>
      </section>
      <ul class="queue ranking">
        {[...results!].sort((one, other) => other.points - one.points).filter(({ player }) => name(player)).map(({ player, choice, points }) => (
          <li key={player}>
            <span class="who">
              <strong>{name(player)}</strong>
              {choice !== right && <span class="hint">{choice === undefined ? 'bez odpowiedzi' : choices![choice].title}</span>}
            </span>
            <span class="score">{points ? `+${points}` : '0'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
