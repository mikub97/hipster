/**
 * Ruch hipstera ze strony, ten sam co w apce (HipsterScene.kt). Tutaj dochodzi spoczynek: hipster chwilę nic nie robi,
 * a potem pije herbatę albo puszcza płytę.
 */
export type Act = 'rest' | 'drink' | 'play'

/** Jeden łyk trwa tyle sekund. */
const SIP_SECONDS = 5.6
/** 33 i 1/3 obrotu na minutę. */
const DEGREES_PER_SECOND = 200
/** Schowana płyta i spodek są wielkości brody, więc zza niej nie wystają. */
const HIDDEN_SCALE = 170 / 332

class Spring {
  x = 0
  private speed = 0

  step(out: boolean, dt: number) {
    this.speed += (((out ? 1 : 0) - this.x) * 110 - this.speed * 14) * dt
    this.x += this.speed * dt
  }

  get hidden() {
    return Math.abs(this.x) < 0.004 && Math.abs(this.speed) < 0.05
  }
}

export class Motion {
  readonly disc = new Spring()
  readonly sticker = new Spring()
  readonly saucer = new Spring()
  readonly cup = new Spring()
  act: Act = 'rest'
  angle = 0
  speed = 0
  time = 0
  sip = 0
  private left = 0

  /** Zaczyna picie albo granie. Herbata trwa jeden lub dwa łyki, płyta od 7 do 12 sekund. */
  start(act: Exclude<Act, 'rest'>, random = Math.random) {
    this.act = act
    this.sip = 0
    this.left = act === 'drink' ? SIP_SECONDS * (random() < 0.5 ? 1 : 2) : 7 + 5 * random()
  }

  step(dt: number) {
    const playing = this.act === 'play'
    const drinking = this.act === 'drink'
    this.speed += ((playing ? DEGREES_PER_SECOND : 0) - this.speed) * (1 - Math.exp(-dt / 0.45))
    this.angle = (this.angle + this.speed * dt) % 360
    // Najpierw wyskakuje płyta, zaraz po niej naklejka. Chowają się w odwrotnej kolejności, tak samo spodek i filiżanka.
    this.disc.step(playing ? this.saucer.x < 0.35 : this.sticker.x > 0.5, dt)
    this.sticker.step(playing && this.disc.x > 0.7, dt)
    this.saucer.step(drinking ? this.disc.x < 0.35 : this.cup.x > 0.5, dt)
    this.cup.step(drinking && this.saucer.x > 0.6, dt)
    this.time += dt
    if (drinking && this.cup.x > 0.05) this.sip = (this.sip + dt) % SIP_SECONDS
    if (playing || this.cup.x > 0.05) this.left -= dt
    if (this.left <= 0 && this.act !== 'rest') {
      this.act = 'rest'
      this.sip = 0
    }
  }

  /** Wszystko schowane, więc nie ma czego rysować aż do następnego razu. */
  get still() {
    return this.act === 'rest' && [this.disc, this.sticker, this.saucer, this.cup].every((spring) => spring.hidden)
  }
}

/** Kolejne [wartości] w [czasie]. Przy numerach z [overshoot] ruch lekko przestrzeliwuje cel. */
const track = (times: number[], values: number[], ...overshoot: number[]) => (time: number) => {
  let next = 1
  while (next < times.length - 1 && time > times[next]) next++
  const part = Math.min(1, Math.max(0, (time - times[next - 1]) / (times[next] - times[next - 1])))
  const eased = overshoot.includes(next) ? 1 + 2.9 * (part - 1) ** 3 + 1.9 * (part - 1) ** 2 : part * part * (3 - 2 * part)
  return values[next - 1] + (values[next] - values[next - 1]) * eased
}

/** Łyk: zamach, podniesienie, łyk, odstawienie i zadowolony wąs. */
const sipping = {
  cupX: track([0.95, 1.45, 3.2, 3.65], [256, 268, 268, 256]),
  cupY: track([0.7, 0.95, 1.45, 3.2, 3.65], [398, 412, 300, 300, 398], 2, 4),
  cupTilt: track([1.3, 1.75, 2.9, 3.35, 3.65, 3.76, 3.95], [0, -22, -31, 0, 0, 3, 0]),
  fog: track([1.55, 2.15, 3.7, 4.4], [0, 1, 1, 0]),
  hat: track([1.9, 2.06, 2.32, 2.5, 2.76], [0, -16, 0, -10, 0], 1, 3),
  moustacheHeight: track([1.9, 2.05, 2.2, 2.35, 2.5, 2.65], [1, 0.84, 1, 1, 0.84, 1]),
  moustacheTilt: track([3.95, 4.1, 4.28, 4.46, 4.62], [0, 5, -5, 3, 0]),
  mouth: track([3.6, 3.85, 4.6], [1, 1.22, 1], 1),
  head: track([1.3, 1.8, 3.1, 3.6], [0, -4, -5, 0], 3),
  steam: track([0.95, 1.4, 3.7, 4.3], [1, 0, 0, 1]),
}

/** Sinus, w którym pełny okres to 1. */
const wave = (turns: number) => Math.sin(turns * 2 * Math.PI)
const round = (value: number) => Math.round(value * 1000) / 1000
/** Skaluje i obraca wokół punktu. Środek płyty i głowy to (256, 270). */
const around = (x: number, y: number, scaleX: number, scaleY = scaleX, degrees = 0) =>
  `translate(${x} ${y}) rotate(${round(degrees)}) scale(${round(scaleX)} ${round(scaleY)}) translate(${-x} ${-y})`

/** Ustawia warstwy z branding/animacja/scena.svg według [motion]. */
export function painter(root: Element) {
  const part = (name: string) => root.querySelector(`.${name}`)!
  const [saucer, disc, grooves, label, figure, lower, outline, mouth, cup, upper, moustache, fog, hat] =
    ['saucer', 'disc', 'grooves', 'label', 'figure', 'lower', 'outline', 'mouth', 'cup', 'upper', 'moustache', 'fog', 'hat'].map(part)
  const steam = [...root.querySelectorAll('.steam')]
  const show = (element: Element, visible: boolean) => element.setAttribute('visibility', visible ? 'visible' : 'hidden')
  const place = (element: Element, transform: string) => element.setAttribute('transform', transform)
  const fade = (element: Element, opacity: number) => element.setAttribute('opacity', `${round(Math.min(1, Math.max(0, opacity)))}`)

  return (motion: Motion) => {
    const { sip, angle, time } = motion
    const grown = (spring: Spring) => HIDDEN_SCALE + (1 - HIDDEN_SCALE) * Math.max(0, spring.x)
    const sticker = Math.max(0, motion.sticker.x)
    const mug = motion.cup.x < 0.04 ? 0 : motion.cup.x
    const drinking = Math.min(1, mug)
    const sway = (2.2 * wave(time / 1.8) * motion.speed) / DEGREES_PER_SECOND + sipping.head(sip) * drinking

    show(saucer, !motion.saucer.hidden)
    place(saucer, around(256, 270, grown(motion.saucer)))
    show(disc, !motion.disc.hidden)
    place(disc, around(256, 270, grown(motion.disc)))
    place(grooves, around(256, 270, 1, 1, angle))
    show(label, !motion.disc.hidden)
    place(label, around(256, 270, 0.5 + 0.5 * sticker, undefined, angle))

    place(figure, `translate(0 ${round(40 * sticker)}) ${around(256, 230, 1 - 0.48 * sticker)}`)
    place(lower, around(256, 270, 1, 1, sway))
    fade(outline, motion.disc.x * 1.6)
    place(mouth, around(256, 262, 1 + (sipping.mouth(sip) - 1) * drinking))
    show(cup, mug > 0)
    const cupY = 320 + (sipping.cupY(sip) - 320) * mug
    place(cup, `translate(${round(sipping.cupX(sip))} ${round(cupY)}) rotate(${round(sipping.cupTilt(sip))}) scale(${round(mug)})`)
    steam.forEach((wisp, index) => {
      const rise = (time / 1.7 + (index + 1) * 0.37) % 1
      place(wisp, `translate(${34 * (index - 1)} ${round(-6 - 34 * rise)})`)
      fade(wisp, wave(rise / 2) * sipping.steam(sip) * drinking)
    })
    place(upper, around(256, 270, 1, 1, sway))
    place(moustache, around(256, 264, 1, 1 + (sipping.moustacheHeight(sip) - 1) * drinking, sipping.moustacheTilt(sip) * drinking))
    fade(fog, sipping.fog(sip) * drinking)
    place(hat, `translate(0 ${round(sipping.hat(sip) * drinking)})`)
  }
}
