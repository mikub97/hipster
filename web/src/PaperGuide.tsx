import { CardFace } from './CardFace'
import type { Card } from './deck'
import { At, Badge, HIT, Listening, MISS, type Scene, Timeline, Victory, WON } from './Guide'
import { MOUSTACHE } from './layout'

// Instrukcja gry na kartkach papieru. Pokazuje ją strona i apka.

/** Cyfry pisane długopisem, każda w polu 20 × 32. Kolejność kreski jest taka jak przy pisaniu. */
const DIGITS = [
  'M11 1C4 1 1 8 1 16s3 15 9 15 9-7 9-15S16 1 9 2',
  'M4 9L12 1V31',
  'M2 8C2 3 6 1 10 1s8 3 8 8C18 17 7 23 2 31H19',
  'M2 4C4 2 7 1 10 1c5 0 8 3 8 7s-4 7-9 7c6 0 10 3 10 8s-4 8-9 8c-4 0-7-1-9-4',
  'M12 1L1 22H19M14 13V31',
  'M17 1H5L3 14c2-1 4-2 7-2 5 0 9 4 9 9s-4 10-10 10c-3 0-6-1-8-4',
  'M16 1C8 5 2 13 2 21c0 6 4 10 9 10s8-4 8-9-4-8-8-8-8 3-9 7',
  'M1 2H19C13 10 9 20 7 31M5 16H16',
  'M17 6C16 3 13 1 10 1 6 1 3 4 3 8 3 15 19 15 19 24c0 4-4 7-9 7s-9-3-9-7C1 15 17 15 17 7',
  'M18 9c0-5-3-8-8-8S2 5 2 10s3 8 8 8 8-4 8-9c0 9-3 17-9 22',
]

/** Kartka w kratkę. Bez [year] jest jeszcze pusta, a z [writing] rok pisze się na oczach. */
const Slip = ({ year, writing = false }: { year?: number; writing?: boolean }) => (
  <div class={`slip ${writing ? 'writing' : ''}`}>
    {year && (
      <svg viewBox="0 0 100 100">
        {[...`${year}`].map((digit, index) => <path key={index} pathLength={1} style={{ '--n': index }} transform={`translate(${10 + index * 21} ${35 + (index % 2)}) scale(.92)`} d={DIGITS[+digit]} />)}
      </svg>
    )}
  </div>
)

const Pen = ({ x, y, w, class: name = '' }: { x: number; y: number; w: number; class?: string }) => (
  <At x={x} y={y} w={w} class={`pen ${name}`}>
    <svg viewBox="0 0 60 60">
      <path fill="#fff6e0" d="M2 58l4.500-14L16 53.500z" />
      <path fill="#f2472b" d="M6.500 44L43 7.500 52.500 17 16 53.500z" />
      <path fill="#ffc21a" d="M43 7.500l4-4a4 4 0 0 1 5.700 0l3.800 3.800a4 4 0 0 1 0 5.700l-4 4z" />
    </svg>
  </At>
)

/** Ekran apki po naciśnięciu „Odkryj rok”: odwraca się karta z odpowiedzią. */
const Answer = ({ card }: { card: Card }) => (
  <At x={50} y={24} w={37} class="answer">
    <div class="flip">
      <div class="cover"><svg viewBox="-160 -110 320 220"><path fill="#ffc21a" d={MOUSTACHE} /></svg></div>
      <CardFace card={card} showYear />
    </div>
  </At>
)

const OWN = [1974, 1988, 2006].map((year) => <Slip year={year} />)
const FIRST = [1974, 1988, 1995, 2011]

export const PAPER_SCENES: Scene[] = [
  {
    title: 'Weźcie kartki', text: 'Każdy potrzebuje 10 małych kartek i czegoś do pisania. Wystarczy pocięta strona z zeszytu.', seconds: 5,
    draw: () => (
      <>
        {[0, 1, 2, 3, 4].map((index) => <At x={26 + index * 11} y={52 - Math.sin((index / 4) * Math.PI) * 7} w={34} class={`fan fan-${index}`}><Slip /></At>)}
        <Pen x={77} y={27} w={27} class="laid" />
      </>
    ),
  },
  {
    title: 'Zapiszcie pierwszy rok', text: 'Apka losuje tyle lat, ilu jest graczy. Każdy bierze jeden, zapisuje go na kartce i kładzie ją przed sobą.', seconds: 7.5,
    draw: () => (
      <>
        <At x={29} y={33} w={48} class="phone">
          <svg viewBox="-1 -1 48 90">
            <rect x="0" y="0" width="46" height="88" rx="7" fill="#2a2148" stroke="#fff6e0" stroke-width="1.400" />
            <rect x="4" y="7" width="38" height="72" rx="4" fill="#ffc21a" />
            {FIRST.map((year, index) => (
              <g class={`first ${index === 1 ? 'mine' : ''}`}>
                <rect x="8" y={12 + index * 16} width="30" height="13" rx="3" />
                <text x="23" y={21.8 + index * 16}>{year}</text>
              </g>
            ))}
          </svg>
        </At>
        <At x={75} y={56} w={36} class="own-first"><Slip year={FIRST[1]} writing /></At>
        <Pen x={83} y={49} w={24} class="moving" />
      </>
    ),
  },
  { title: 'Posłuchaj', text: 'W swojej kolejce losujesz utwór w apce. Telefon go gra, ale nie pokaże ani tytułu, ani roku.', seconds: 7, draw: (paused) => <Listening paused={paused} /> },
  {
    title: 'Połóż pustą kartkę', text: 'Każdy ma przed sobą swoją oś: starsze piosenki po lewej, nowsze po prawej. Połóż kartkę tam, gdzie według Ciebie pasuje.', seconds: 7.5,
    draw: () => <Timeline own={OWN} opening><At x={62} y={62} w={21} class="choosing"><Slip /></At></Timeline>,
  },
  {
    title: 'Odkryj rok', text: 'Naciśnij „Odkryj rok”. Pasuje do sąsiednich kartek? Zapisz go. Kartka zostaje na Twojej osi.', seconds: 7.5,
    draw: () => (
      <Timeline own={OWN}>
        <Answer card={HIT} />
        <At x={62} y={62} w={21} class="kept"><Slip year={HIT.year!} writing /></At>
        <Pen x={68} y={57} w={17} class="moving" />
        <Badge x={79} y={24} good />
      </Timeline>
    ),
  },
  {
    title: 'Pudło?', text: 'Rok nie pasuje, więc niczego nie zapisujesz. Zabierz pustą kartkę, przyda się w następnej kolejce.', seconds: 7,
    draw: () => (
      <Timeline own={OWN}>
        <Answer card={MISS} />
        <At x={62} y={62} w={21} class="taken-back"><Slip /></At>
        <Badge x={79} y={24} good={false} />
      </Timeline>
    ),
  },
  { title: 'Zbierz 10 kartek', text: 'Kto pierwszy ma na swojej osi 10 zapisanych kartek, wygrywa.', seconds: 6.5, draw: () => <Victory cards={WON.map((year) => <Slip year={year} />)} /> },
]

export const PaperRules = () => (
  <>
    <div>
      <h2>Zanim zaczniecie</h2>
      <ul>
        <li>Potrzebujecie jednego telefonu z apką Hipster i kontem Spotify Premium. Do tego małe kartki, po 10 na osobę, i coś do pisania.</li>
        <li>W apce naciśnijcie „Gra na kartkach, bez druku”, wybierzcie, z jakiej gry są utwory, i podajcie, ilu was gra.</li>
        <li>Każdy bierze jeden z wylosowanych lat, zapisuje go na kartce i kładzie ją przed sobą. To początek jego osi czasu.</li>
      </ul>
    </div>
    <div>
      <h2>Twoja kolej</h2>
      <ol>
        <li>Wylosuj w apce utwór i posłuchaj.</li>
        <li>Połóż pustą kartkę na swojej osi: przed inną kartką, za nią albo pomiędzy.</li>
        <li>Naciśnij „Odkryj rok”. Jeśli pasuje, zapisz go na kartce. Jeśli nie, zabierz pustą kartkę.</li>
        <li>Podaj telefon następnej osobie.</li>
      </ol>
    </div>
    <div>
      <h2>Dobrze wiedzieć</h2>
      <ul>
        <li>Wygrywa osoba, która pierwsza ma na osi 10 zapisanych kartek. Na krótszą grę umówcie się na 5.</li>
        <li>Ten sam rok co na sąsiedniej kartce też jest dobry.</li>
        <li>Kolejki i wyniku pilnujecie sami, apka ich nie liczy. Ile czasu jest na odpowiedź, też ustalcie sami.</li>
      </ul>
    </div>
  </>
)
