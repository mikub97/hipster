import { render } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { Head } from '../Head'
import { Logo } from '../Logo'
import '../style.css'
import { Board, Results } from './Board'
import { Invite, Join, Lobby, type Send } from './Lobby'
import { TableLink, type Hints, type Link, type TableView } from './link'
import { Melody } from './Melody'
import { Ranking } from './Quiz'
import { Sampled } from './Sampled'
import { isReady, Setup } from './Setup'
import './table.css'

function Screen({ view, at, send, hints }: { view: TableView; at: number; send: Send; hints: () => Promise<Hints> }) {
  const [setup, setSetup] = useState(!isReady(view))
  /** DJ pokazuje kod w trakcie gry, bo ktoś się spóźnił albo zgubił stronę. */
  const [inviting, setInviting] = useState(false)
  if (view.you === undefined) return <Join isHost={view.isHost} send={send} />
  if (view.phase === 'GAME' && inviting)
    return (
      <main class="lobby">
        <Invite link={view.invite} />
        <div class="bar"><button class="primary big" onClick={() => setInviting(false)}>Wróć do gry</button></div>
      </main>
    )
  if (view.quiz && view.phase === 'OVER') return <Ranking view={view} send={send} />
  if (view.quiz && view.mode === 'SAMPLED') return <Sampled view={view} at={at} send={send} hints={hints} onInvite={() => setInviting(true)} />
  if (view.quiz) return <Melody view={view} at={at} send={send} onInvite={() => setInviting(true)} />
  if (view.phase === 'GAME') return <Board view={view} send={send} onInvite={() => setInviting(true)} />
  if (view.phase === 'OVER') return <Results view={view} send={send} />
  if (view.isHost && setup) return <Setup view={view} send={send} onDone={() => setSetup(false)} />
  return <Lobby view={view} send={send} onSetup={() => setSetup(true)} />
}

function Table() {
  const [link, setLink] = useState<Link>({ kind: 'connecting', lost: false })
  const [problem, setProblem] = useState('')
  const table = useMemo(() => new TableLink(location.hash, setLink), [])

  useEffect(() => {
    const wake = () => document.visibilityState === 'visible' && table.refresh()
    const leave = () => table.leave()
    // Ten sam telefon zeskanował kod nowego stołu, a strona była jeszcze otwarta.
    const reload = () => location.reload()
    document.addEventListener('visibilitychange', wake)
    addEventListener('pageshow', wake)
    addEventListener('pagehide', leave)
    addEventListener('online', wake)
    addEventListener('hashchange', reload)
    table.follow()
    return () => {
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('pageshow', wake)
      removeEventListener('pagehide', leave)
      removeEventListener('online', wake)
      removeEventListener('hashchange', reload)
      table.stop()
    }
  }, [])

  const send: Send = async (move) => {
    try {
      await table.send(move)
      setProblem('')
      return true
    } catch (error) {
      setProblem((error as Error).message)
      return false
    }
  }

  return (
    <div class="scene sun">
      {/* W trakcie gry miejsce na górze jest potrzebne na oś. */}
      {link.kind === 'open' && link.view.phase === 'GAME' && link.view.you !== undefined ? <div class="notch" /> : <header class="top"><Logo /></header>}
      {link.kind === 'open' && link.lost && <p class="alert page-alert" role="alert">Czekam na telefon DJ-a. Sprawdź, czy jesteś w tej samej sieci <span class="whole">Wi-Fi</span> i czy DJ ma Hipstera na ekranie.</p>}
      {problem && <p class="alert page-alert" role="alert">{problem}</p>}
      {link.kind === 'open' ? (
        <Screen view={link.view} at={link.at} send={send} hints={() => table.hints()} />
      ) : (
        <main class="join">
          <Head />
          {link.kind === 'closed' ? (
            <div class="stack" role="status"><h1>Tego stołu już nie ma</h1><p class="lead">Zeskanuj kod z telefonu DJ-a jeszcze raz.</p></div>
          ) : (
            <div class="stack" role="status">
              <h1>Szukam stołu…</h1>
              {link.lost && <p class="lead">Telefon DJ-a nie odpowiada. Sprawdź, czy jesteś w tej samej sieci <span class="whole">Wi-Fi</span> i czy DJ ma Hipstera na ekranie.</p>}
            </div>
          )}
        </main>
      )}
    </div>
  )
}

render(<Table />, document.getElementById('app')!)
