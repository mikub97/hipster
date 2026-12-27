import { useState } from 'preact/hooks'
import { Dialog } from './Dialog'
import { Head } from './Head'
import { Icon } from './Icon'
import { Logo } from './Logo'
import { PhoneApp } from './PhoneApp'
import { PublicGames } from './Public'
import { SyncPanel, type Sync } from './SyncPanel'

/** Strona dla graczy. Gry zmienia tylko osoba z kluczem do repozytorium. */
export function Visitor({ sync }: { sync: Sync }) {
  const [entering, setEntering] = useState(false)
  return (
    <div class="scene sun">
      <header class="top"><span class="home"><Logo /></span><div class="side"><PhoneApp primary /></div></header>
      <main class="split">
        <div class="split-text">
          <h1>Posłuchaj. Zgadnij rok.</h1>
          <p class="lead">Hipster to karciana gra muzyczna. Skanujesz kod z karty, Spotify gra utwór, a wy ustalacie, z którego jest roku.</p>
          <PublicGames empty="Pierwsza gra jest w przygotowaniu." />
          <a class="button big" href="#/jak-grac"><Icon name="play" /> Zobacz, jak grać</a>
          <p>Nie masz drukarki? <a href="#/jak-grac/kartki">Zagraj na zwykłych kartkach</a>, wystarczy apka.</p>
          <button class="link" onClick={() => setEntering(true)}>Wejście dla twórcy gry</button>
        </div>
        <Head />
      </main>
      {entering && <Dialog title="Wejście dla twórcy gry" onClose={() => setEntering(false)}><SyncPanel sync={sync} /></Dialog>}
    </div>
  )
}
