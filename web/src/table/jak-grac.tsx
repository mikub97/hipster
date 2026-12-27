import { render } from 'preact'
import { Guide } from '../Guide'
import { Icon } from '../Icon'
import { Logo } from '../Logo'
import { PaperRules, PAPER_SCENES } from '../PaperGuide'
import '../style.css'
import './table.css'
import './jak-grac.css'

/** Instrukcja gry na kartkach w apce. Zamyka ją apka, gdy zobaczy ten adres. */
render(
  <div class="scene sun">
    <header class="top">
      <Logo />
      <div class="side"><a class="button round" href="hipster://zamknij" aria-label="Zamknij instrukcję"><Icon name="close" /></a></div>
    </header>
    <Guide scenes={PAPER_SCENES} heading={<h1>Jak grać</h1>}><PaperRules /></Guide>
  </div>,
  document.getElementById('app')!,
)
