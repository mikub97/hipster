import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import scene from '../../branding/animacja/scena.svg?raw'
import { CardFace, CardFront } from './CardFace'
import type { Card } from './deck'
import { calm } from './Head'
import { Icon } from './Icon'
import { MOUSTACHE } from './layout'
import { Logo } from './Logo'
import { Motion, painter } from './motion'
import { PhoneApp } from './PhoneApp'

// Animowana instrukcja. Ruch scen jest w style.css, a stan końcowy każdej sceny to zwykły wygląd bez animacji.
// Dzięki temu przy wyłączonych animacjach w systemie widać po prostu nieruchomy obrazek.

/** Wymyślone utwory, żeby instrukcja nie zdradzała żadnej karty z prawdziwej gry. */
const sample = (artist: string, title: string, year: number): Card =>
  ({ id: '0'.repeat(22), artist, title, year, yearSource: 'manual', yearChecked: true, addedBy: '', tags: [], selected: true, pinned: false })
const OWN = [sample('Broda', 'Winyl w kieszeni', 1974), sample('Wąs i Spółka', 'Kawa o północy', 1988), sample('Rogowe Oprawki', 'Sweter po dziadku', 2006)]
const HIT = sample('Adapter', 'Ostatni tramwaj', 1997)
const MISS = sample('Igła w Rowku', 'Pocztówka z molo', 1969)
/** Następna karta na stosie. Inne id to inny kod. */
const NEXT = { ...HIT, id: '1'.repeat(22) }
const WON = [1958, 1966, 1974, 1979, 1988, 1997, 2003, 2006, 2014, 2021].map((year) => sample('Wykonawca', 'Tytuł', year))

/** Miejsce na scenie: środek i szerokość w procentach jej szerokości. */
function At({ x, y, w, class: name = '', children }: { x: number; y: number; w: number; class?: string; children?: ComponentChildren }) {
  return <div class={`at ${name}`} style={{ '--x': x, '--y': y, '--w': w }}>{children}</div>
}

const Badge = ({ x, y, good }: { x: number; y: number; good: boolean }) => <At x={x} y={y} w={13} class={`badge ${good ? 'good' : 'bad'}`}><Icon name={good ? 'check' : 'close'} /></At>

/** Oś czasu z trzema kartami i pustym miejscem między drugą a trzecią. */
function Timeline({ opening = false, children }: { opening?: boolean; children: ComponentChildren }) {
  return (
    <div class={opening ? 'opening' : ''}>
      <div class="axis" />
      <span class="older">starsze</span>
      <span class="newer">nowsze</span>
      {OWN.map((card, index) => <At x={[14, 38, 86][index]} y={62} w={21} class={`own own-${index}`}><CardFace card={card} showYear /></At>)}
      {children}
    </div>
  )
}

const Flip = ({ card, class: name }: { card: Card; class: string }) => (
  <At x={62} y={62} w={21} class={name}><div class="flip"><CardFront card={card} /><CardFace card={card} showYear /></div></At>
)

/** Hipster z grającą płytą, ten sam co w apce. */
function Record({ paused }: { paused: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const still = useRef(paused)
  still.current = paused
  useEffect(() => {
    const motion = new Motion()
    const paint = painter(box.current!)
    motion.start('play', () => 1)
    if (calm.matches) {
      for (let frame = 0; frame < 180; frame++) motion.step(1 / 60)
      return paint(motion)
    }
    let last = performance.now()
    let frame = requestAnimationFrame(function draw(now) {
      if (!still.current) {
        motion.step(Math.min(0.05, Math.max(0, (now - last) / 1000)))
        paint(motion)
      }
      last = now
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div ref={box} class="record" dangerouslySetInnerHTML={{ __html: scene }} />
}

const Note = ({ x, y, w }: { x: number; y: number; w: number }) => (
  <At x={x} y={y} w={w} class="note"><svg viewBox="0 0 24 24"><path d="M9 18.500V5l11-2.500V16M9 18.500a3 2.500 0 1 1-6 0 3 2.500 0 0 1 6 0zM20 16a3 2.500 0 1 1-6 0 3 2.500 0 0 1 6 0z" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linejoin="round" /></svg></At>
)

const SCENES: { title: string; text: string; seconds: number; draw: (paused: boolean) => ComponentChildren }[] = [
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
  {
    title: 'Posłuchaj', text: 'Telefon gra cały utwór. Apka nie pokaże ani tytułu, ani roku.', seconds: 7,
    draw: (paused) => <><Record paused={paused} /><Note x={14} y={26} w={11} /><Note x={87} y={20} w={14} /><Note x={88} y={72} w={9} /></>,
  },
  {
    title: 'Połóż na osi czasu', text: 'Każdy ma przed sobą swoją oś: starsze piosenki po lewej, nowsze po prawej. Połóż kartę tam, gdzie według Ciebie pasuje.', seconds: 7.5,
    draw: () => <Timeline opening><At x={62} y={62} w={21} class="choosing"><CardFront card={HIT} /></At></Timeline>,
  },
  {
    title: 'Odwróć i sprawdź', text: 'Rok pasuje do sąsiednich kart? Karta zostaje na Twojej osi.', seconds: 6.5,
    draw: () => <Timeline><Flip card={HIT} class="turned" /><Badge x={62} y={37} good /></Timeline>,
  },
  {
    title: 'Pudło?', text: 'Rok nie pasuje, więc karta odpada. Teraz kolej następnej osoby.', seconds: 7.5,
    draw: () => <Timeline><Flip card={MISS} class="turned missed" /><Badge x={62} y={37} good={false} /></Timeline>,
  },
  {
    title: 'Zbierz 10 kart', text: 'Kto pierwszy ma na swojej osi 10 kart, wygrywa.', seconds: 6.5,
    draw: () => (
      <>
        {WON.map((card, index) => <At x={14 + (index % 5) * 18} y={index < 5 ? 27 : 47} w={16} class={`won won-${index}`}><CardFace card={card} showYear /></At>)}
        <strong class="win">Wygrana!</strong>
      </>
    ),
  },
]

export function HowTo({ back }: { back: string }) {
  const [step, setStep] = useState(0)
  // Zmienia się przy każdym przejściu, więc ta sama scena też zaczyna się od nowa.
  const [run, setRun] = useState(0)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  const last = SCENES.length - 1

  function go(next: number) {
    setStep(next)
    setRun(run + 1)
    setEnded(false)
  }
  function toggle() {
    if (ended) {
      setPaused(false)
      go(0)
    } else setPaused(!paused)
  }

  return (
    <div class="scene sun">
      <header class="top">
        <a class="home" href="#/gry" aria-label="Hipster, strona główna"><Logo /></a>
        <div class="side">
          <PhoneApp />
          <a class="button round" href={back} aria-label="Zamknij instrukcję" title="Zamknij"><Icon name="close" /></a>
        </div>
      </header>
      <main class="how">
        <h1>Jak grać</h1>
        <div class={`stage ${paused ? 'paused' : ''}`} key={run} aria-hidden="true">{SCENES[step].draw(paused)}</div>
        <div class={`how-steps ${paused ? 'paused' : ''}`}>
          <div class="track" aria-hidden="true">
            {SCENES.map(({ seconds }, index) => (
              <i key={`${index}-${run}`} class={index < step ? 'full' : index === step ? 'now' : ''} style={{ '--time': `${seconds}s` }} onAnimationEnd={() => (step < last ? go(step + 1) : setEnded(true))} />
            ))}
          </div>
          {/* Wszystkie opisy leżą w jednym miejscu, więc przyciski pod nimi nie skaczą. */}
          <div class="captions">
            {SCENES.map(({ title, text }, index) => <div class={index === step ? 'shown' : ''}><h2>{index + 1}. {title}</h2><p class="lead">{text}</p></div>)}
          </div>
          <div class="actions">
            <button class="round" disabled={step === 0} aria-label="Poprzedni krok" title="Poprzedni krok" onClick={() => go(step - 1)}><Icon name="back" /></button>
            <button class="play" onClick={toggle}><Icon name={ended || paused ? 'play' : 'pause'} /> {ended ? 'Od początku' : paused ? 'Odtwarzaj' : 'Pauza'}</button>
            <button class="round" disabled={step === last} aria-label="Następny krok" title="Następny krok" onClick={() => go(step + 1)}><Icon name="next" /></button>
          </div>
        </div>
        <section class="rules">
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
        </section>
      </main>
    </div>
  )
}
