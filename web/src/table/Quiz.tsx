import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../Icon'
import { Record } from '../Record'
import { Flip, MUSIC } from './Board'
import type { Quiz, Seat, TableView } from './link'
import type { Send } from './Lobby'

// Wspólne części gier na punkty, w których wszyscy odpowiadają naraz.

/** Czas, który minął od chwili at. Odświeża się kilka razy na sekundę, dopóki running. */
export function useElapsed(at: number, running: boolean): number {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    setNow(performance.now())
    if (!running) return
    const timer = setInterval(() => setNow(performance.now()), 200)
    return () => clearInterval(timer)
  }, [at, running])
  return running ? Math.max(0, now - at) : 0
}

/** Kurczący się pasek czasu. Klucz zaczyna animację od nowa przy każdym stanie z telefonu DJ-a, więc zegary się nie rozjeżdżają. */
export const Clock = ({ quiz, at }: { quiz: Quiz; at: number }) => (
  <div class="clock" aria-hidden="true">
    <i key={at} style={{ animationDuration: `${quiz.limit}ms`, animationDelay: `${-quiz.elapsed}ms`, animationPlayState: quiz.running ? 'running' : 'paused' }} />
  </div>
)

/** Zanim ruszy muzyka, nikt nie może odpowiadać, więc wolne wczytywanie nikomu nie szkodzi. */
export const Ready = ({ view }: { view: TableView }) => (
  <section class="status" role="status">
    <Record paused />
    <Count view={view} />
    <h1>Uwaga…</h1>
    <p class="lead">{view.music === 'FAILED' ? MUSIC.FAILED : 'Za chwilę usłyszycie utwór.'}</p>
  </section>
)

export const Count = ({ view }: { view: TableView }) => <p class="count">Utwór {view.round} z {view.quiz!.rounds}</p>

/** Co jest na dolnym pasku, gdy ta osoba nie może teraz odpowiadać. */
export function standstill(view: TableView): string | null {
  const { started, taking, running } = view.quiz!
  if (!started) return view.music === 'FAILED' ? 'Chwila przerwy' : 'Słuchajcie'
  if (!taking) return 'Grasz od następnego utworu'
  if (running) return null
  return view.music === 'FAILED' ? MUSIC.FAILED : view.music === 'LOADING' ? 'Muzyka zaraz wróci' : 'Pauza'
}

export const Accepted = () => <p class="next">Odpowiedź przyjęta<span class="hint">Czekamy na pozostałych</span></p>

/** Kto ile ma punktów i kto już odpowiedział. Ty na początku, bo przy pełnym stole reszta się nie mieści. */
export function Scores({ view }: { view: TableView }) {
  const { answered, card } = view.quiz!
  return (
    <ul class="seats">
      {[...view.players].sort((one, other) => Number(other.id === view.you) - Number(one.id === view.you)).map(({ id, name, points, away }) => {
        const done = !card && answered.includes(id)
        return (
          <li key={id}>
            <span class={`chip ${done ? 'done' : ''} ${away ? 'away' : ''}`}>
              {done && <Icon name="check" />}
              <strong>{id === view.you ? 'Ty' : name}</strong>
              <b>{points}</b>
              {done && <span class="sr">, odpowiedź jest</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Dolny pasek po odsłonięciu: odliczanie do następnego utworu, a u DJ-a przyciski. */
export function Onward({ view, at, send }: { view: TableView; at: number; send: Send }) {
  const { nextIn, rounds } = view.quiz!
  const waited = useElapsed(at, nextIn !== undefined)
  const left = nextIn === undefined ? null : Math.max(1, Math.ceil((nextIn - waited) / 1000))
  const last = view.round >= rounds || view.left === 0
  if (!view.isHost)
    return <p class="next">{left === null ? 'DJ zatrzymał grę na chwilę' : last ? `Wyniki za ${left} s` : `Następny utwór za ${left} s`}</p>
  return (
    <>
      {left !== null && <button class="big" onClick={() => send({ type: 'hold', round: view.round })}>Poczekaj</button>}
      <button class="primary big" onClick={() => send({ type: 'next', round: view.round })}>{last ? 'Wyniki' : 'Dalej'}{left !== null && ` (${left})`}</button>
    </>
  )
}

const byPoints = (players: Seat[]) => [...players].sort((one, other) => other.points - one.points)

/** Koniec gry: ostatni utwór i miejsca wszystkich. */
export function Ranking({ view, send }: { view: TableView; send: Send }) {
  const { players, winners, you, isHost, quiz } = view
  const best = players.filter(({ id }) => winners.includes(id))
  useEffect(() => scrollTo({ top: 0 }), [])
  return (
    <main class="board">
      <section class="status" role="status">
        {quiz?.card && <Flip card={quiz.card} />}
        <h1 class="verdict">{!best.length ? 'Nikt nic nie trafił!' : best.length > 1 ? `Remis: ${best.map(({ name }) => name).join(', ')}` : best[0].id === you ? 'Wygrywasz!' : `Wygrywa ${best[0].name}!`}</h1>
      </section>
      <ol class="queue ranking">
        {byPoints(players).map(({ id, name, points }) => (
          <li key={id} class={winners.includes(id) ? 'best' : ''}>
            {/* Przy tej samej liczbie punktów jest to samo miejsce. */}
            <span class="place">{players.filter((other) => other.points > points).length + 1}</span>
            <span class="who"><strong>{name}</strong>{id === you && <span class="hint">to Ty</span>}</span>
            <span class="score">{points}</span>
          </li>
        ))}
      </ol>
      <div class="bar">
        {isHost ? <button class="primary big" onClick={() => send({ type: 'again' })}>Jeszcze jedna partia</button> : <p class="next">DJ może zacząć następną partię</p>}
      </div>
    </main>
  )
}
