import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Card } from './deck'
import { Icon } from './Icon'
import { Record } from './Record'

// Animowana instrukcja. Ruch scen jest w style.css, a stan końcowy każdej sceny to zwykły wygląd bez animacji.
// Dzięki temu przy wyłączonych animacjach w systemie widać po prostu nieruchomy obrazek.

export interface Scene {
  title: string
  text: string
  seconds: number
  draw: (paused: boolean) => ComponentChildren
}

/** Wymyślone utwory, żeby instrukcja nie zdradzała żadnej karty z prawdziwej gry. */
export const sample = (artist: string, title: string, year: number): Card =>
  ({ id: '0'.repeat(22), artist, title, year, yearSource: 'manual', yearChecked: true, addedBy: '', tags: [], selected: true, pinned: false })
export const HIT = sample('Adapter', 'Ostatni tramwaj', 1997)
export const MISS = sample('Igła w Rowku', 'Pocztówka z molo', 1969)
/** Lata dziesięciu kart, które wygrywają. */
export const WON = [1958, 1966, 1974, 1979, 1988, 1997, 2003, 2006, 2014, 2021]

/** Miejsce na scenie: środek i szerokość w procentach jej szerokości. */
export function At({ x, y, w, class: name = '', children }: { x: number; y: number; w: number; class?: string; children?: ComponentChildren }) {
  return <div class={`at ${name}`} style={{ '--x': x, '--y': y, '--w': w }}>{children}</div>
}

export const Badge = ({ x, y, w = 13, good }: { x: number; y: number; w?: number; good: boolean }) => <At x={x} y={y} w={w} class={`badge ${good ? 'good' : 'bad'}`}><Icon name={good ? 'check' : 'close'} /></At>

/** Oś czasu z trzema kartami i pustym miejscem między drugą a trzecią. */
export function Timeline({ opening = false, own, children }: { opening?: boolean; own: ComponentChildren[]; children: ComponentChildren }) {
  return (
    <div class={opening ? 'opening' : ''}>
      <div class="axis" />
      <span class="older">starsze</span>
      <span class="newer">nowsze</span>
      {own.map((card, index) => <At x={[14, 38, 86][index]} y={62} w={21} class={`own own-${index}`}>{card}</At>)}
      {children}
    </div>
  )
}

const Note = ({ x, y, w }: { x: number; y: number; w: number }) => (
  <At x={x} y={y} w={w} class="note"><svg viewBox="0 0 24 24"><path d="M9 18.500V5l11-2.500V16M9 18.500a3 2.500 0 1 1-6 0 3 2.500 0 0 1 6 0zM20 16a3 2.500 0 1 1-6 0 3 2.500 0 0 1 6 0z" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linejoin="round" /></svg></At>
)

export const Listening = ({ paused }: { paused: boolean }) => <><Record paused={paused} /><Note x={14} y={26} w={11} /><Note x={87} y={20} w={14} /><Note x={88} y={72} w={9} /></>

export const Victory = ({ cards }: { cards: ComponentChildren[] }) => (
  <>
    {cards.map((card, index) => <At x={14 + (index % 5) * 18} y={index < 5 ? 27 : 47} w={16} class={`won won-${index}`}>{card}</At>)}
    <strong class="win">Wygrana!</strong>
  </>
)

/** Odtwarza kolejne [scenes], a pod nimi pokazuje zasady do przeczytania. */
export function Guide({ scenes, heading, children }: { scenes: Scene[]; heading: ComponentChildren; children: ComponentChildren }) {
  const [step, setStep] = useState(0)
  // Zmienia się przy każdym przejściu, więc ta sama scena też zaczyna się od nowa.
  const [run, setRun] = useState(0)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  const last = scenes.length - 1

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
    <main class="how">
      <div class="how-title">{heading}</div>
      <div class={`stage ${paused ? 'paused' : ''}`} key={run} aria-hidden="true">{scenes[step].draw(paused)}</div>
      <div class={`how-steps ${paused ? 'paused' : ''}`}>
        <div class="track" aria-hidden="true">
          {scenes.map(({ seconds }, index) => (
            <i key={`${index}-${run}`} class={index < step ? 'full' : index === step ? 'now' : ''} style={{ '--time': `${seconds}s` }} onAnimationEnd={() => (step < last ? go(step + 1) : setEnded(true))} />
          ))}
        </div>
        {/* Wszystkie opisy leżą w jednym miejscu, więc przyciski pod nimi nie skaczą. */}
        <div class="captions">
          {scenes.map(({ title, text }, index) => <div class={index === step ? 'shown' : ''}><h2>{index + 1}. {title}</h2><p class="lead">{text}</p></div>)}
        </div>
        <div class="actions">
          <button class="round" disabled={step === 0} aria-label="Poprzedni krok" title="Poprzedni krok" onClick={() => go(step - 1)}><Icon name="back" /></button>
          <button class="play" onClick={toggle}><Icon name={ended || paused ? 'play' : 'pause'} /> {ended ? 'Od początku' : paused ? 'Odtwarzaj' : 'Pauza'}</button>
          <button class="round" disabled={step === last} aria-label="Następny krok" title="Następny krok" onClick={() => go(step + 1)}><Icon name="next" /></button>
        </div>
      </div>
      <section class="rules">{children}</section>
    </main>
  )
}
