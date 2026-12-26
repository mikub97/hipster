import { encode } from 'uqr'
import { decadeOf, trackUrl, type Card } from './deck'

// Układ stron do druku. Wszystkie wymiary są w milimetrach, od lewego górnego rogu strony.
// Z tej samej listy kształtów powstaje PDF i podgląd.

export type Mode = 'long' | 'short' | 'single'
export type FontName = 'medium' | 'bold'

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
const GREY = '#777777'
/** Drukarki zwykle nie zadrukowują samego brzegu kartki. */
const MIN_MARGIN = 5
const MIN_QR = 30
const QUIET = 4
const LINE_HEIGHT = 1.15
/** Wysokość cyfr w foncie Fira Sans. */
const DIGIT_HEIGHT = 0.689

const DECADE_COLORS: [number, string][] = [
  [1950, '#f2a7a0'], [1960, '#ffb066'], [1970, '#ffd24a'], [1980, '#c3dc62'], [1990, '#76d3aa'], [2000, '#79cbea'], [2010, '#b3b0f4'], [2020, '#f2a6d6'],
]
export const decadeColor = (year: number) => DECADE_COLORS.findLast(([decade]) => decadeOf(year) >= decade)?.[1] ?? '#d3cbbe'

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

/** Dzieli tekst na wiersze. Zwraca null, gdy słowo jest szersze niż wiersz i nie wolno go dzielić. */
function wrap(text: string, width: number, measure: (text: string) => number, breakWords: boolean): string[] | null {
  const lines: string[] = []
  let line = ''
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word
    if (measure(joined) <= width) {
      line = joined
      continue
    }
    if (line) lines.push(line)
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

function front(card: Card, number: number, x: number, y: number, side: number): Shape[] {
  // Biały margines dodaję sam, bo tło karty jest białe.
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
  const inset = (side - size * module) / 2
  return [
    { kind: 'qr', x: x + inset, y: y + inset, module, bars },
    { kind: 'text', x: x + side / 2, y: y + side * 0.965, text: String(number), size: side * 0.038, font: 'medium', color: GREY, align: 'center' },
  ]
}

function back(card: Card, number: number, x: number, y: number, side: number, settings: PrintSettings, measure: Measure): Shape[] {
  const inset = side * 0.05
  const padding = side * 0.06
  const width = side - 2 * (inset + padding)
  const middle = x + side / 2
  const year = String(card.year ?? '????')
  const color = decadeColor(card.year ?? 0)

  const yearSize = Math.min(side * 0.3, width / measure(year, 'bold'))
  const yearTop = y + (side - yearSize * DIGIT_HEIGHT) / 2
  const yearBottom = yearTop + yearSize * DIGIT_HEIGHT
  const gap = side * 0.045
  const footer = side * 0.04

  const artistTop = y + inset + padding
  const artist = fitText(card.artist, width, yearTop - gap - artistTop, side * 0.088, 'bold', measure)
  const titleBottom = y + side - inset - padding - footer
  const title = fitText(card.title, width, titleBottom - yearBottom - gap, side * 0.088, 'medium', measure)

  // Wykonawca opiera się o rok od góry, tytuł od dołu.
  const lines = (block: { lines: string[]; size: number }, top: number, font: FontName): Shape[] =>
    block.lines.map((text, index) => ({
      kind: 'text', x: middle, y: top + block.size * (0.93 + index * LINE_HEIGHT), text, size: block.size, font, color: INK, align: 'center',
    }))

  const shapes: Shape[] = [
    {
      kind: 'rect', x: x + inset, y: y + inset, width: side - 2 * inset, height: side - 2 * inset, radius: side * 0.05,
      ...(settings.saveInk ? { stroke: color, lineWidth: side * 0.014 } : { fill: color }),
    },
    ...lines(artist, yearTop - gap - artist.lines.length * artist.size * LINE_HEIGHT, 'bold'),
    { kind: 'text', x: middle, y: yearBottom, text: year, size: yearSize, font: 'bold', color: INK, align: 'center' },
    ...lines(title, yearBottom + gap, 'medium'),
  ]
  const footerY = y + side - inset - padding * 0.7
  const small = side * 0.038
  shapes.push({ kind: 'text', x: x + side - inset - padding, y: footerY, text: String(number), size: small, font: 'medium', color: INK, align: 'right' })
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
    const fronts = cells.flatMap(({ card, number, x, y }) => front(card, number, x, y, side))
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
