import { CardFace, CardFront } from './CardFace'
import type { Card } from './deck'
import { At, Badge, Guide, HIT, Listening, MISS, sample, type Scene, Timeline, Victory, WON } from './Guide'
import { Icon } from './Icon'
import { MOUSTACHE } from './layout'
import { Logo } from './Logo'
import { PaperRules, PAPER_SCENES } from './PaperGuide'
import { PhoneApp } from './PhoneApp'

const OWN = [sample('Broda', 'Winyl w kieszeni', 1974), sample('Wąs i Spółka', 'Kawa o północy', 1988), sample('Rogowe Oprawki', 'Sweter po dziadku', 2006)].map((card) => <CardFace card={card} showYear />)
/** Następna karta na stosie. Inne id to inny kod. */
const NEXT = { ...HIT, id: '1'.repeat(22) }

const Flip = ({ card, class: name }: { card: Card; class: string }) => (
  <At x={62} y={62} w={21} class={name}><div class="flip"><CardFront card={card} /><CardFace card={card} showYear /></div></At>
)

const CARD_SCENES: Scene[] = [
  {
    title: 'Weź kartę', text: 'Z przodu jest tylko kod. Odpowiedź jest z tyłu, więc nie odwracaj karty i nie podglądaj.', seconds: 5,
    draw: () => (
      <>
        {[0, 1, 2].map((index) => <At x={27 + index} y={54 - index * 1.5} w={36} class="pile">{index === 2 && <CardFront card={NEXT} />}</At>)}
        <At x={66} y={47} w={46} class="taken"><CardFront card={HIT} /></At>
      </>
    ),
  },
  {
    title: 'Zeskanuj kod', text: 'Otwórz apkę Hipster, naciśnij „Graj” i skieruj aparat na kartę.', seconds: 6,
    draw: () => (
      <>
        <At x={50} y={37} w={34}><CardFront card={HIT} /></At>
        <At x={50} y={29} w={46} class="phone">
          <svg viewBox="-1 -1 48 90">
            <path fill="#2a2148" stroke="#fff6e0" stroke-width="1.400" fill-rule="evenodd" d="M7 0H39A7 7 0 0 1 46 7V81A7 7 0 0 1 39 88H7A7 7 0 0 1 0 81V7A7 7 0 0 1 7 0ZM8 8H38A4 4 0 0 1 42 12V50A4 4 0 0 1 38 54H8A4 4 0 0 1 4 50V12A4 4 0 0 1 8 8Z" />
            <path fill="#fff6e0" transform="translate(23 59.500) scale(.075)" d={MOUSTACHE} />
            <rect x="9" y="72" width="28" height="9" rx="4.500" fill="#ffc21a" />
          </svg>
          <div class="scan" />
        </At>
        <Badge x={50} y={37} good />
      </>
    ),
  },
  { title: 'Posłuchaj', text: 'Telefon gra cały utwór. Apka nie pokaże ani tytułu, ani roku.', seconds: 7, draw: (paused) => <Listening paused={paused} /> },
  {
    title: 'Połóż na osi czasu', text: 'Każdy ma przed sobą swoją oś: starsze piosenki po lewej, nowsze po prawej. Połóż kartę tam, gdzie według Ciebie pasuje.', seconds: 7.5,
    draw: () => <Timeline own={OWN} opening><At x={62} y={62} w={21} class="choosing"><CardFront card={HIT} /></At></Timeline>,
  },
  {
    title: 'Odwróć i sprawdź', text: 'Rok pasuje do sąsiednich kart? Karta zostaje na Twojej osi.', seconds: 6.5,
    draw: () => <Timeline own={OWN}><Flip card={HIT} class="turned" /><Badge x={62} y={37} good /></Timeline>,
  },
  {
    title: 'Pudło?', text: 'Rok nie pasuje, więc karta odpada. Teraz kolej następnej osoby.', seconds: 7.5,
    draw: () => <Timeline own={OWN}><Flip card={MISS} class="turned missed" /><Badge x={62} y={37} good={false} /></Timeline>,
  },
  {
    title: 'Zbierz 10 kart', text: 'Kto pierwszy ma na swojej osi 10 kart, wygrywa.', seconds: 6.5,
    draw: () => <Victory cards={WON.map((year) => <CardFace card={sample('Wykonawca', 'Tytuł', year)} showYear />)} />,
  },
]

const CardRules = () => (
  <>
    <div>
      <h2>Zanim zaczniecie</h2>
      <ul>
        <li>Potrzebujecie wydrukowanych kart, jednego telefonu z apką Hipster i konta Spotify Premium.</li>
        <li>Potasujcie karty i połóżcie je na stosie, kodem do góry.</li>
        <li>Każdy bierze jedną kartę i kładzie ją przed sobą rokiem do góry. To początek jego osi czasu.</li>
      </ul>
    </div>
    <div>
      <h2>Twoja kolej</h2>
      <ol>
        <li>Weź kartę ze stosu i zeskanuj kod.</li>
        <li>Posłuchaj i połóż kartę na swojej osi: przed inną kartą, za nią albo pomiędzy.</li>
        <li>Odwróć kartę. Jeśli rok pasuje, karta zostaje. Jeśli nie, odpada.</li>
        <li>Podaj telefon następnej osobie.</li>
      </ol>
    </div>
    <div>
      <h2>Dobrze wiedzieć</h2>
      <ul>
        <li>Wygrywa osoba, która pierwsza ma na osi 10 kart. Na krótszą grę umówcie się na 5.</li>
        <li>Ten sam rok co na sąsiedniej karcie też jest dobry.</li>
        <li>Ile czasu jest na odpowiedź, ustalcie sami. Utwór gra do końca.</li>
      </ul>
    </div>
  </>
)

/** Instrukcja na stronie, osobno dla gry z wydrukowanymi kartami i na kartkach papieru ([paper]). */
export function HowTo({ back, paper }: { back: string; paper: boolean }) {
  return (
    <div class="scene sun">
      <header class="top">
        <a class="home" href="#/gry" aria-label="Hipster, strona główna"><Logo /></a>
        <div class="side">
          <PhoneApp />
          <a class="button round" href={back} aria-label="Zamknij instrukcję" title="Zamknij"><Icon name="close" /></a>
        </div>
      </header>
      <Guide
        key={`${paper}`}
        scenes={paper ? PAPER_SCENES : CARD_SCENES}
        heading={
          <>
            <h1>Jak grać</h1>
            <nav class="ways" aria-label="Sposób gry">
              <a href="#/jak-grac" aria-current={paper ? undefined : 'page'}>Wydrukowane karty</a>
              <a href="#/jak-grac/kartki" aria-current={paper ? 'page' : undefined}>Zwykłe kartki</a>
            </nav>
          </>
        }
      >
        {paper ? <PaperRules /> : <CardRules />}
      </Guide>
    </div>
  )
}
