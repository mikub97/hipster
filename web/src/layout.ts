import { encode } from 'uqr'
import { decadeOf, trackUrl, type Card } from './deck'

// Układ stron do druku. Wszystkie wymiary są w milimetrach, od lewego górnego rogu strony.
// Z tej samej listy kształtów powstaje PDF i podgląd.

export type Mode = 'long' | 'short' | 'single'
/** display ma tylko cyfry i znak zapytania: służy do roku. */
export type FontName = 'medium' | 'bold' | 'display'

export interface PrintSettings {
  paper: keyof typeof PAPERS
  /** Bok karty. */
  card: number
  mode: Mode
  /** Przesunięcie tyłu, patrząc na tył z tekstem pionowo: w prawo i w dół. */
  offsetX: number
  offsetY: number
  saveInk: boolean
  showPerson: boolean
}

export const PAPERS = {
  a4: { name: 'A4', width: 210, height: 297 },
  letter: { name: 'Letter', width: 215.9, height: 279.4 },
}
export const CARD_SIZES = [50, 55, 63, 85]
export const DEFAULT_SETTINGS: PrintSettings = { paper: 'a4', card: 63, mode: 'long', offsetX: 0, offsetY: 0, saveInk: false, showPerson: false }

export type Shape =
  | { kind: 'rect'; x: number; y: number; width: number; height: number; radius: number; fill?: string; stroke?: string; lineWidth?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; lineWidth: number; dashed?: boolean }
  /** Ciemne pola kodu QR jako poziome paski: kolumna, wiersz, długość. */
  | { kind: 'qr'; x: number; y: number; module: number; bars: [number, number, number][] }
  /** Kształt z logo. d ma tylko bezwzględne M, L, C i Z, a x i y to miejsce jego punktu (0, 0). */
  | { kind: 'path'; x: number; y: number; scale: number; d: string; fill: string }
  /** y to linia bazowa, size to wysokość fontu w mm. */
  | { kind: 'text'; x: number; y: number; text: string; size: number; font: FontName; color: string; align: 'left' | 'center' | 'right' }

export interface Page {
  width: number
  height: number
  side: 'front' | 'back' | 'both'
  shapes: Shape[]
  /** Przesunięcie całej zawartości, potem ewentualny obrót strony o 180°. */
  offsetX: number
  offsetY: number
  rotated: boolean
}

/** Szerokość tekstu przy foncie o wysokości 1. */
export type Measure = (text: string, font: FontName) => number

const INK = '#1d1633'
const SUN = '#ffc21a'
const RED = '#f0452b'
const PAPER = '#fff6e0'
/** Wąsy z branding/svg/znak.svg. Punkt (0, 0) to środek ich górnej krawędzi. */
export const MOUSTACHE = 'M0 24.1C18 -5.9 58 -7.9 88 18.1C108 36.1 130 32.1 134 4.1C156 32.1 142 82.1 96 86.1C56 89.1 22 76.1 0 52.1C-22 76.1 -56 89.1 -96 86.1C-142 82.1 -156 32.1 -134 4.1C-130 32.1 -108 36.1 -88 18.1C-58 -7.9 -18 -5.9 0 24.1Z'
/** Biały brzeg karty i zaokrąglenie kolorowego pola, jako część boku karty. */
const INSET = 0.05
const RADIUS = 0.13
/** Drukarki zwykle nie zadrukowują samego brzegu kartki. */
const MIN_MARGIN = 5
const MIN_QR = 30
const QUIET = 4
const LINE_HEIGHT = 1.15
/** Wysokość cyfr w foncie display. */
const DIGIT_HEIGHT = 0.716

const DECADE_COLORS: [number, string][] = [
  [1950, '#ff9b85'], [1960, '#ffa850'], [1970, '#ffc21a'], [1980, '#d3d05c'], [1990, '#86cfae'], [2000, '#84c6e6'], [2010, '#b9a9f0'], [2020, '#f5a3c7'],
]
export const decadeColor = (year: number) => DECADE_COLORS.findLast(([decade]) => decadeOf(year) >= decade)?.[1] ?? '#e6d3a8'

export interface Grid {
  width: number
  height: number
  cols: number
  rows: number
  /** Szerokość pola: jedna karta albo przód z tyłem obok siebie. */
  cellWidth: number
  left: number
  top: number
  perPage: number
}

export function gridFor({ paper, card, mode }: Pick<PrintSettings, 'paper' | 'card' | 'mode'>): Grid {
  const { width: short, height: long } = PAPERS[paper]
  const cellWidth = mode === 'single' ? card * 2 : card
  const fit = (width: number, height: number): Grid => {
    const cols = Math.floor((width - 2 * MIN_MARGIN) / cellWidth)
    const rows = Math.floor((height - 2 * MIN_MARGIN) / card)
    return { width, height, cols, rows, cellWidth, left: (width - cols * cellWidth) / 2, top: (height - rows * card) / 2, perPage: cols * rows }
  }
  const portrait = fit(short, long)
  if (mode !== 'single') return portrait
  const landscape = fit(long, short)
  return landscape.perPage > portrait.perPage ? landscape : portrait
}

/** Kolejność druku zależy tylko od ID, więc numer karty nie zdradza roku, wykonawcy ani osoby. */
export function printOrder(cards: Card[]): Card[] {
  const hash = (text: string) => {
    let value = 2166136261
    for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
    value = Math.imul(value ^ (value >>> 15), 2246822507)
    return (value ^ (value >>> 13)) >>> 0
  }
  return cards.map((card) => ({ card, order: hash(card.id) })).sort((a, b) => a.order - b.order || (a.card.id < b.card.id ? -1 : 1)).map(({ card }) => card)
}

/**
 * Słowa razem ze spacją przed nimi. Japoński nie ma spacji, więc tam osobnym słowem jest każdy znak, tylko znak
 * przestankowy, przedłużenie i mała kana zostają przy poprzednim, a nawias otwierający przy następnym.
 */
const WORDS = /\s?(?:[「『（【〈《〔]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][ーぁぃぅぇぉっゃゅょァィゥェォッャュョ々、。，．・：；！？!?」』）】〉》〕)]*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+)/gu

/** Dzieli tekst na wiersze. Zwraca null, gdy słowo jest szersze niż wiersz i nie wolno go dzielić. */
function wrap(text: string, width: number, measure: (text: string) => number, breakWords: boolean): string[] | null {
  const lines: string[] = []
  let line = ''
  for (const next of text.trim().replace(/\s+/g, ' ').match(WORDS) ?? []) {
    if (measure(line + next) <= width) {
      line += next
      continue
    }
    if (line) lines.push(line)
    let word = next.trimStart()
    while (measure(word) > width) {
      if (!breakWords) return null
      let length = [...word].length - 1
      while (length > 1 && measure([...word].slice(0, length).join('')) > width) length--
      lines.push([...word].slice(0, length).join(''))
      word = [...word].slice(length).join('')
    }
    line = word
  }
  return line ? [...lines, line] : lines
}

/** Zmniejsza i zawija tekst, aż zmieści się w całości. Niczego nie ucina. */
export function fitText(text: string, width: number, height: number, maxSize: number, font: FontName, measure: Measure): { lines: string[]; size: number } {
  for (let size = maxSize; ; size *= 0.96) {
    const measureLine = (line: string) => measure(line, font) * size
    const breakWords = size < maxSize * 0.5
    const lines = wrap(text, width, measureLine, breakWords)
    if (!lines || lines.length * size * LINE_HEIGHT > height) continue
    // Wyrównuje długość wierszy: szuka najwęższej kolumny z tą samą liczbą wierszy.
    let [narrow, wide, best] = [0, width, lines]
    for (let step = 0; step < 12; step++) {
      const middle = (narrow + wide) / 2
      const attempt = wrap(text, middle, measureLine, breakWords)
      if (attempt && attempt.length === lines.length) [wide, best] = [middle, attempt]
      else narrow = middle
    }
    return { lines: best, size }
  }
}

/** Wypełnione pole albo, przy oszczędzaniu tuszu, sam jego obrys. */
const panel = (box: { x: number; y: number; width: number; height: number; radius: number }, color: string, side: number, saveInk: boolean): Shape =>
  ({ kind: 'rect', ...box, ...(saveInk ? { stroke: color, lineWidth: side * 0.014 } : { fill: color }) })

/** Przód jest taki sam na każdej karcie: kod na musztardowym polu i wąsy z logo pod nim. */
function front(card: Card, number: number, x: number, y: number, side: number, { saveInk }: PrintSettings): Shape[] {
  // Biały margines dodaję sam, bo to on jest białym polem pod kodem.
  const { size, data } = encode(trackUrl(card.id), { ecc: 'M', border: 0 })
  const module = Math.max((MIN_QR + 0.5) / size, (side * 0.75) / (size + 2 * QUIET))
  const bars: [number, number, number][] = []
  data.forEach((row, line) => {
    for (let start = 0; start < size; start++) {
      if (!row[start]) continue
      let end = start
      while (row[end + 1]) end++
      bars.push([start, line, end - start + 1])
      start = end
    }
  })
  const field = (size + 2 * QUIET) * module
  const left = x + (side - field) / 2
  const top = y + (side - field) / 2
  return [
    panel({ x: x + side * INSET, y: y + side * INSET, width: side * (1 - 2 * INSET), height: side * (1 - 2 * INSET), radius: side * RADIUS }, SUN, side, saveInk),
    { kind: 'rect', x: left, y: top, width: field, height: field, radius: side * 0.02, fill: '#ffffff' },
    { kind: 'path', x: x + side / 2, y: top + field + side * 0.005, scale: side * 0.0007, d: MOUSTACHE, fill: INK },
    { kind: 'qr', x: left + QUIET * module, y: top + QUIET * module, module, bars },
    { kind: 'text', x: left + field - side * 0.02, y: top + field + side * 0.048, text: String(number), size: side * 0.04, font: 'medium', color: INK, align: 'right' },
  ]
}

/** Przód jednej karty na ekran. Numeru nie ma, bo nadaje go dopiero druk. */
export const frontOnScreen = (card: Card, side: number) => front(card, 0, 0, 0, side, DEFAULT_SETTINGS).filter((shape) => shape.kind !== 'text')

/** Tył: wykonawca na polu w kolorze dekady, rok na ciemnym pasku przez środek, tytuł na kremowym polu pod nim. */
function back(card: Card, number: number, x: number, y: number, side: number, settings: PrintSettings, measure: Measure): Shape[] {
  const inset = side * INSET
  const padding = side * 0.06
  const width = side - 2 * (inset + padding)
  const middle = x + side / 2
  const year = String(card.year ?? '????')
  const { saveInk } = settings

  const barHeight = side * 0.27
  const barTop = y + (side - barHeight) / 2
  const barBottom = barTop + barHeight
  const band = side * 0.022
  const yearSize = Math.min(side * 0.28, (side * 0.74) / measure(year, 'display'))
  const gap = side * 0.03
  const footer = side * 0.04

  const artistTop = y + inset + padding
  const artistBottom = barTop - band - gap
  const artist = fitText(card.artist, width, artistBottom - artistTop, side * 0.088, 'bold', measure)
  const titleBottom = y + side - inset - padding - footer
  const title = fitText(card.title, width, titleBottom - barBottom - gap, side * 0.088, 'medium', measure)

  const lines = (block: { lines: string[]; size: number }, top: number, bottom: number, font: FontName): Shape[] => {
    const start = (top + bottom - block.lines.length * block.size * LINE_HEIGHT) / 2
    return block.lines.map((text, index) => ({
      kind: 'text', x: middle, y: start + block.size * (0.93 + index * LINE_HEIGHT), text, size: block.size, font, color: INK, align: 'center',
    }))
  }

  // Pasek zasłania miejsce, w którym stykają się oba pola.
  const half = { x: x + inset, width: side - 2 * inset, radius: side * RADIUS }
  const top = y + inset
  const bottom = y + side - inset
  const bar = { x: x + side * 0.03, y: barTop, width: side * 0.94, height: barHeight, radius: barHeight / 2 }
  const shapes: Shape[] = saveInk
    ? [
        panel({ ...half, y: top, height: bottom - top }, decadeColor(card.year ?? 0), side, true),
        { kind: 'rect', ...bar, fill: '#ffffff', stroke: INK, lineWidth: side * 0.008 },
      ]
    : [
        { kind: 'rect', ...half, y: y + side / 2, height: bottom - y - side / 2, fill: PAPER },
        { kind: 'rect', ...half, y: top, height: y + side / 2 + side * 0.05 - top, fill: decadeColor(card.year ?? 0) },
        { kind: 'rect', x: x + inset, y: barTop - band, width: side - 2 * inset, height: barHeight / 2, radius: 0, fill: RED },
        { kind: 'rect', ...bar, fill: INK },
      ]
  shapes.push(
    ...lines(artist, artistTop, artistBottom, 'bold'),
    { kind: 'text', x: middle, y: y + (side + yearSize * DIGIT_HEIGHT) / 2, text: year, size: yearSize, font: 'display', color: saveInk ? INK : PAPER, align: 'center' },
    ...lines(title, barBottom + gap, titleBottom, 'medium'),
  )
  const footerY = bottom - padding * 0.7
  shapes.push({ kind: 'text', x: x + side - inset - padding, y: footerY, text: String(number), size: side * 0.038, font: 'medium', color: INK, align: 'right' })
  if (settings.showPerson && card.addedBy) {
    const size = Math.min(side * 0.045, (width * 0.82) / measure(card.addedBy, 'medium'))
    shapes.push({ kind: 'text', x: x + inset + padding, y: footerY, text: card.addedBy, size, font: 'medium', color: INK, align: 'left' })
  }
  return shapes
}

/** Linie cięcia. Krawędź wspólna dla dwóch kart jest rysowana raz. */
function cutLines(cells: { x: number; y: number }[], width: number, height: number): Shape[] {
  const edges = new Map<string, Shape>()
  const add = (x1: number, y1: number, x2: number, y2: number) =>
    edges.set([x1, y1, x2, y2].map((value) => value.toFixed(3)).join(), { kind: 'line', x1, y1, x2, y2, color: '#999999', lineWidth: 0.15 })
  for (const { x, y } of cells) {
    add(x, y, x + width, y)
    add(x, y + height, x + width, y + height)
    add(x, y, x, y + height)
    add(x + width, y, x + width, y + height)
  }
  return [...edges.values()]
}

/** Karty muszą już być we właściwej kolejności (printOrder). Numer karty to jej miejsce na liście. */
export function layoutCards(cards: Card[], settings: PrintSettings, measure: Measure): Page[] {
  const grid = gridFor(settings)
  const { card: side, mode } = settings
  const pages: Page[] = []
  for (let start = 0; start < cards.length; start += grid.perPage) {
    const cells = cards.slice(start, start + grid.perPage).map((card, index) => {
      const col = index % grid.cols
      const y = grid.top + Math.floor(index / grid.cols) * side
      return { card, number: start + index + 1, x: grid.left + col * grid.cellWidth, y, mirroredX: grid.left + (grid.cols - 1 - col) * grid.cellWidth }
    })
    const page = { width: grid.width, height: grid.height, offsetX: 0, offsetY: 0, rotated: false }
    const fronts = cells.flatMap(({ card, number, x, y }) => front(card, number, x, y, side, settings))
    const lines = cutLines(cells, grid.cellWidth, side)

    if (mode === 'single') {
      const folds = cells.map(({ x, y }): Shape => ({ kind: 'line', x1: x + side, y1: y, x2: x + side, y2: y + side, color: '#999999', lineWidth: 0.15, dashed: true }))
      const backs = cells.flatMap(({ card, number, x, y }) => back(card, number, x + side, y, side, settings, measure))
      pages.push({ ...page, side: 'both', shapes: [...lines, ...folds, ...fronts, ...backs] })
      continue
    }
    pages.push({ ...page, side: 'front', shapes: [...lines, ...fronts] })
    pages.push({ ...backPage(page, settings), shapes: cells.flatMap(({ card, number, mirroredX, y }) => back(card, number, mirroredX, y, side, settings, measure)) })
  }
  return pages
}

/**
 * Tył ma kolumny w lustrzanej kolejności, bo kartka obraca się wokół długiej krawędzi.
 * Obrót wokół krótkiej krawędzi daje to samo, gdy cała strona tyłu jest odwrócona o 180°.
 */
const backPage = (page: Omit<Page, 'side' | 'shapes'>, { offsetX, offsetY, mode }: PrintSettings) => ({ ...page, side: 'back' as const, offsetX, offsetY, rotated: mode === 'short' })

/** Kartka do sprawdzenia skali i tego, jak bardzo drukarka przesuwa tył względem przodu. */
export function layoutTestSheet(settings: PrintSettings): Page[] {
  const { width, height } = PAPERS[settings.paper]
  const page = { width, height, offsetX: 0, offsetY: 0, rotated: false }
  const text = (y: number, value: string, size = 4, font: FontName = 'medium', x = width / 2): Shape => ({ kind: 'text', x, y, text: value, size, font, color: '#000000', align: 'center' })
  const line = (x1: number, y1: number, x2: number, y2: number, lineWidth = 0.2): Shape => ({ kind: 'line', x1, y1, x2, y2, color: '#000000', lineWidth })
  const points = [[25, 35], [width - 25, 35], [width / 2, height / 2], [25, height - 35], [width - 25, height - 35]]

  const crosses = points.flatMap(([x, y]) => [line(x - 8, y, x + 8, y, 0.3), line(x, y - 8, x, y + 8, 0.3)])
  const scales = points.flatMap(([x, y]) => [line(x - 6, y, x + 6, y), line(x, y - 6, x, y + 6)].concat(
    [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].flatMap((tick) => {
      const half = Math.abs(tick) === 5 ? 1.6 : 0.8
      return [line(x + tick, y - half, x + tick, y + half), line(x - half, y + tick, x + half, y + tick)]
    }),
  ))
  const middle = width / 2
  return [
    {
      ...page, side: 'front', shapes: [
        ...crosses, text(20, 'A', 9, 'bold', 25),
        text(60, 'Strona testowa: przód', 7, 'bold'),
        text(72, 'Drukuj w skali 100%, dwustronnie.'),
        line(middle - 50, 90, middle + 50, 90, 0.3), line(middle - 50, 87, middle - 50, 93, 0.3), line(middle + 50, 87, middle + 50, 93, 0.3),
        text(98, 'Zmierz linijką: ten odcinek ma mieć dokładnie 100 mm.'),
      ],
    },
    {
      ...backPage(page, settings), shapes: [
        ...scales, text(20, 'A', 9, 'bold', width - 25),
        text(60, 'Strona testowa: tył', 7, 'bold'),
        text(72, 'Podnieś kartkę pod światło, tą stroną do siebie.'),
        text(79, 'Litery A mają leżeć na sobie. Jeśli nie, zmień krawędź obracania.'),
        text(92, 'Odczytaj z podziałki, gdzie wypada krzyżyk z przodu (co 1 mm):'),
        text(99, 'X: w prawo plus, w lewo minus. Y: w dół plus, w górę minus.'),
        text(106, 'Dodaj te liczby do przesunięcia tyłu na stronie.'),
        text(height / 2 + 22, `Ta strona ma już przesunięcie X ${settings.offsetX} mm, Y ${settings.offsetY} mm.`),
      ],
    },
  ]
}
