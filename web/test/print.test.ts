import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import type { Card } from '../src/deck'
import { CARD_SIZES, DEFAULT_SETTINGS, decadeColor, fitText, gridFor, layoutCards, layoutTestSheet, PAPERS, printOrder, type Mode, type PrintSettings } from '../src/layout'
import { renderPdf, textTools } from '../src/pdf'

const font = (name: string) => new Uint8Array(readFileSync(new URL(`../src/fonts/${name}.ttf`, import.meta.url))).buffer
const fonts = { medium: font('FiraSans-Medium'), bold: font('FiraSans-ExtraBold'), display: font('Fraunces-digits') }
const { measure, missing } = textTools(fonts)

const id = (n: number) => `${n}`.padStart(4, '0') + 'QwErTyUiOpAsDfGhJk'
/** Tytuł zawiera numer, po którym test rozpoznaje tył karty. */
const deck = (count: number): Card[] =>
  Array.from({ length: count }, (_, n) => ({
    id: id(n), title: `T${n}`, artist: `Zażółć Gęślą & Coração ${n}`, year: 1950 + (n % 77), yearSource: 'manual', yearChecked: true,
    addedBy: 'Ola', tags: [], selected: true, pinned: false,
  }))

const DPI = 200
const PX = DPI / 25.4
type Spot = { x: number; y: number }
type RenderedPage = { width: number; height: number; codes: ({ text: string } & Spot)[]; texts: ({ text: string; angle: number } & Spot)[] }

/** Rysuje gotowy PDF, odczytuje z obrazu kody QR i podaje miejsca kodów i tekstów w mm. */
async function render(pdf: ArrayBuffer): Promise<RenderedPage[]> {
  const loading = getDocument({ data: new Uint8Array(pdf), verbosity: 0 })
  const doc = await loading.promise
  const pages: RenderedPage[] = []
  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number)
    const viewport = page.getViewport({ scale: DPI / 72 })
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height))
    const context = canvas.getContext('2d')
    await page.render({ canvas: canvas as never, canvasContext: context as never, viewport }).promise
    const image = context.getImageData(0, 0, canvas.width, canvas.height)
    const codes = await readBarcodes(image as never, { formats: ['QRCode'], maxNumberOfSymbols: 255 })
    const { items } = await page.getTextContent()
    pages.push({
      width: viewport.width / PX,
      height: viewport.height / PX,
      codes: codes.map(({ text, position: p }) => ({
        text,
        x: (p.topLeft.x + p.topRight.x + p.bottomLeft.x + p.bottomRight.x) / 4 / PX,
        y: (p.topLeft.y + p.topRight.y + p.bottomLeft.y + p.bottomRight.y) / 4 / PX,
      })),
      texts: items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim()) return []
        const [a, b, , , e, f] = item.transform
        const angle = Math.round((Math.atan2(b, a) * 180) / Math.PI)
        const middle = (item.width / 2) * (Math.abs(angle) === 180 ? -1 : 1)
        const [x, y] = viewport.convertToViewportPoint(e + middle, f)
        return [{ text: item.str, angle, x: x / PX, y: y / PX }]
      }),
    })
  }
  await loading.destroy()
  return pages
}

beforeAll(async () => {
  const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'))
  await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer }, fireImmediately: true })
})

const make = (cards: Card[], settings: PrintSettings) => renderPdf(layoutCards(cards, settings, measure), fonts, 'Talia', settings.mode)

/** Gdzie na przedniej stronie kartki leży punkt z tyłu, gdy ktoś obróci kartkę zgodnie z trybem. */
const throughPaper: Record<Mode, (spot: Spot, page: RenderedPage, card: number) => Spot> = {
  long: ({ x, y }, page) => ({ x: page.width - x, y }),
  short: ({ x, y }, page) => ({ x, y: page.height - y }),
  // Zgięcie leży w połowie pola: tył trafia na przód, który ma po lewej.
  single: ({ x, y }, page, card) => {
    const cell = card * 2
    const left = (page.width - Math.floor((page.width - 10) / cell) * cell) / 2
    const fold = left + Math.floor((x - left) / cell) * cell + card
    return { x: 2 * fold - x, y }
  },
}

describe('każdy przód trafia na swój tył', () => {
  const cases = (['long', 'short', 'single'] as const).flatMap((mode) =>
    ([['a4', 63, 17], ['a4', 50, 23], ['letter', 63, 13], ['a4', 85, 7], ['letter', 55, 14]] as const).map((rest) => [mode, ...rest] as const))

  it.each(cases)('%s, %s, karta %i mm, %i kart', async (mode, paper, card, count) => {
    const cards = deck(count)
    const pages = await render(make(cards, { ...DEFAULT_SETTINGS, mode, paper, card }))
    const found = new Map<string, string>()
    const step = mode === 'single' ? 1 : 2
    expect(pages).toHaveLength(Math.ceil(count / gridFor({ mode, paper, card }).perPage) * step)
    expect(count % gridFor({ mode, paper, card }).perPage, 'ostatnia strona ma być niepełna').not.toBe(0)

    for (let index = 0; index < pages.length; index += step) {
      const [front, back] = [pages[index], pages[index + step - 1]]
      for (const { text, x, y } of back.texts.filter((item) => /^T\d+$/.test(item.text))) {
        const spot = throughPaper[mode]({ x, y }, back, card)
        const under = front.codes.filter((code) => Math.abs(code.x - spot.x) < card / 2 && Math.abs(code.y - spot.y) < card / 2)
        expect(under, `kod pod tyłem ${text}`).toHaveLength(1)
        found.set(under[0].text, text)
      }
    }
    expect(found).toEqual(new Map(cards.map((c) => [`https://open.spotify.com/track/${c.id}`, c.title])))
  })
})

describe('zawartość kart', () => {
  it('przód ma tylko kod i numer, a kolejność nie zależy od roku', async () => {
    const cards = printOrder(deck(24))
    const pages = await render(make(cards, { ...DEFAULT_SETTINGS, showPerson: true }))
    expect(pages.filter((_, i) => i % 2 === 0).flatMap((p) => p.texts.map((t) => t.text))).toEqual(cards.map((_, i) => `${i + 1}`))
    // Każda karta wydrukowana osobno ma ten sam przód. Różnią się tylko pola kodu.
    const fronts = cards.map((card) => layoutCards([card], { ...DEFAULT_SETTINGS, showPerson: true }, measure)[0].shapes.map((shape) => (shape.kind === 'qr' ? { ...shape, bars: [] } : shape)))
    for (const front of fronts) expect(front).toEqual(fronts[0])
    expect(fronts[0].filter((shape) => shape.kind === 'text').map((shape) => shape.text)).toEqual(['1'])
    expect(cards.map((c) => c.year)).not.toEqual(cards.map((c) => c.year).sort())
    expect(printOrder([...cards].reverse())).toEqual(cards)
    expect(pages[1].texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Ola', '1', '12']))
  })

  it('kod ma co najmniej 30 mm i margines 4 pól na każdej karcie', () => {
    for (const card of CARD_SIZES) {
      const [page] = layoutCards(deck(1), { ...DEFAULT_SETTINGS, card }, measure)
      const code = page.shapes.find((shape) => shape.kind === 'qr')!
      const size = Math.max(...code.bars.map(([col, , length]) => col + length))
      const grid = gridFor({ ...DEFAULT_SETTINGS, card })
      expect(size * code.module).toBeGreaterThanOrEqual(30)
      expect(code.x - grid.left).toBeGreaterThanOrEqual(4 * code.module - 1e-9)
      const number = page.shapes.find((shape) => shape.kind === 'text')!
      expect(number.y - number.size * 0.7 - (code.y + size * code.module)).toBeGreaterThanOrEqual(4 * code.module - 1e-9)
      // Białe pole sięga 4 pola poza kod z każdej strony, a wąsy na nie nie wchodzą.
      const margin = page.shapes.find((shape) => shape.kind === 'rect' && shape.fill === '#ffffff') as Extract<(typeof page.shapes)[number], { kind: 'rect' }>
      for (const space of [code.x - margin.x, code.y - margin.y, margin.x + margin.width - code.x - size * code.module, margin.y + margin.height - code.y - size * code.module])
        expect(space).toBeGreaterThanOrEqual(4 * code.module - 1e-9)
      const over = page.shapes.slice(page.shapes.indexOf(margin) + 1).filter((shape) => shape.kind !== 'qr' && shape.kind !== 'text' && shape.kind !== 'line')
      expect(over.map((shape) => shape.kind)).toEqual(['path'])
      for (const { y, scale, d } of page.shapes.filter((shape) => shape.kind === 'path')) {
        const ys = [...d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((match) => y + Number(match[1]) * scale)
        // Punkty sterujące krzywych wystają trochę poza sam kształt, stąd 0,5 mm.
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(margin.y + margin.height - 0.5)
      }
    }
  })

  it('nie ucina długich tekstów i mieści je w polu', () => {
    const texts = ['Supercalifragilisticexpialidocious'.repeat(3), 'Bardzo długi tytuł piosenki, który nie ma końca '.repeat(6), 'Ich bin ein Donaudampfschifffahrtsgesellschaftskapitän', 'X', '']
    for (const text of texts) {
      const { lines, size } = fitText(text, 49, 14, 4.7, 'bold', measure)
      expect(lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
      for (const line of lines) expect(measure(line, 'bold') * size).toBeLessThanOrEqual(49 + 1e-6)
      expect(lines.length * size * 1.15).toBeLessThanOrEqual(14)
    }
  })

  it('teksty na tyle nie nachodzą na siebie', () => {
    const long = { artist: 'Bardzo Długa Nazwa Zespołu, Drugi Wykonawca, Trzeci Wykonawca i Orkiestra Symfoniczna', title: 'Piosenka o bardzo długim tytule, która ma jeszcze podtytuł (i dopisek w nawiasie)' }
    for (const card of CARD_SIZES) {
      const page = layoutCards([{ ...deck(1)[0], ...long }], { ...DEFAULT_SETTINGS, card, showPerson: true }, measure)[1]
      const texts = page.shapes.filter((shape) => shape.kind === 'text')
      const box = (t: (typeof texts)[number]) => {
        const width = measure(t.text, t.font) * t.size
        const left = t.align === 'left' ? t.x : t.align === 'right' ? t.x - width : t.x - width / 2
        return { left, right: left + width, top: t.y - t.size * 0.7, bottom: t.y + (/^\d+$/.test(t.text) ? 0 : t.size * 0.2) }
      }
      for (const [i, a] of texts.map(box).entries())
        for (const [j, b] of texts.map(box).entries())
          if (i < j) expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, `${card} mm: ${texts[i].text} / ${texts[j].text}`).toBe(false)
    }
  })

  it('ma polskie i portugalskie znaki, a braki w foncie zgłasza', () => {
    for (const font of ['medium', 'bold'] as const) {
      expect(missing('ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ãõáéíóúâêôàçÃÕÁÉÍÓÚÂÊÔÀÇ ñüößåæøčřžđőű „”–—’…&!?', font)).toEqual([])
      expect(missing('Кино Μίκης', font)).toEqual([])
      expect(missing('A 東京', font)).toEqual(['東', '京'])
    }
  })

  it('tekst na każdym kolorze dekady jest czytelny', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const colors = [1920, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map(decadeColor)
    expect(new Set(colors).size).toBe(colors.length)
    for (const color of colors) expect((light(color) + 0.05) / (light('#1d1633') + 0.05)).toBeGreaterThan(7)
  })

  it('krawędź wspólna dla dwóch kart ma jedną linię', () => {
    const lines = layoutCards(deck(12), DEFAULT_SETTINGS, measure)[0].shapes.filter((shape) => shape.kind === 'line')
    expect(lines).toHaveLength(3 * 5 + 4 * 4)
  })
})

describe('japońskie i koreańskie znaki', () => {
  const both = { ...fonts, 'medium-jp': font('NotoSansJP-Medium'), 'bold-jp': font('NotoSansJP-ExtraBold'), 'medium-kr': font('NotoSansKR-Medium'), 'bold-kr': font('NotoSansKR-ExtraBold') }
  const tools = textTools(both)

  it('dodatkowe fonty mają kanę, kanji, hangul i znaki przestankowe', () => {
    for (const font of ['medium', 'bold'] as const) {
      expect(tools.missing('心臓の扉 夜に駆ける ドライフラワー 残酷な天使のテーゼ 髙橋 山﨑 剝 塡 「」『』、。・ー～ ！？ ★♪ ｶﾀｶﾅ', font)).toEqual([])
      expect(tools.missing('강남스타일 사랑을 했다 뚫훍송 ㅋㅋ', font)).toEqual([])
      // macOS zapisuje nazwy z sylabami rozłożonymi na litery.
      expect(tools.missing('봄날'.normalize('NFD'), font)).toEqual([])
      expect(tools.missing('Hej 🎸', font)).toEqual(['🎸'])
    }
  })

  it('tekst bez japońskich znaków ma taką samą szerokość jak dotąd', () => {
    for (const text of ['Zażółć Gęślą & Coração', 'AVA To 11', '']) expect(tools.measure(text, 'bold')).toBe(measure(text, 'bold'))
  })

  it.each([['心臓の扉', '山田 Trio 東京'], ['강남스타일', '아이유 Trio 山田']])('drukuje %s obok znaków łacińskich, w środku karty', async (title, artist) => {
    const card = { ...deck(1)[0], title, artist, year: 1987 }
    const layout = layoutCards([card], DEFAULT_SETTINGS, tools.measure)
    const pages = await render(renderPdf(layout, both, 'Talia', 'long'))
    const texts = pages[1].texts
    const middle = pages[1].texts.find((item) => item.text === '1987')!.x
    expect(texts.find((item) => item.text === title)!.x).toBeCloseTo(middle, 1)
    const line = texts.filter((item) => artist.includes(item.text.trim()))
    expect(line.map((item) => item.text.trim()).join(' ')).toBe(artist)
    expect(line[0].y).toBe(line.at(-1)!.y)
  })

  it('długi japoński tytuł łamie bez spacji i nie zaczyna wiersza od znaku przestankowego', () => {
    const text = '残酷な天使のテーゼ、少年よ神話になれ。窓辺からやがて飛び立つ「ほとばしる熱いパトス」'
    const { lines, size } = fitText(text, 49, 14, 5.5, 'medium', tools.measure)
    expect(lines.join('')).toBe(text)
    expect(lines.length).toBeGreaterThan(1)
    expect(size).toBeGreaterThan(5.5 * 0.5)
    for (const line of lines) {
      expect(tools.measure(line, 'medium') * size).toBeLessThanOrEqual(49 + 1e-6)
      expect(line).not.toMatch(/^[ーッャュョっゃゅょ、。！？」』）]|[「『（]$/)
    }
    expect(fitText('Live at 武道館', 200, 14, 5.5, 'medium', tools.measure).lines).toEqual(['Live at 武道館'])
  })
})

describe('wymiary i przesunięcie', () => {
  it('siatki mieszczą się na kartce, a domyślna ma 3 × 4 karty', () => {
    expect(gridFor(DEFAULT_SETTINGS)).toMatchObject({ cols: 3, rows: 4 })
    for (const paper of Object.keys(PAPERS) as (keyof typeof PAPERS)[]) for (const mode of ['long', 'short', 'single'] as const) for (const card of CARD_SIZES) {
      const grid = gridFor({ paper, mode, card })
      expect(grid.perPage).toBeGreaterThan(0)
      expect(Math.min(grid.left, grid.top)).toBeGreaterThanOrEqual(5 - 1e-9)
    }
  })

  it.each(['long', 'short'] as const)('przesuwa tylko tył, zgodnie z kierunkiem czytania tekstu (%s)', async (mode) => {
    const at = async (offsetX: number, offsetY: number) => {
      const pages = await render(make(deck(2), { ...DEFAULT_SETTINGS, mode, offsetX, offsetY }))
      return { code: pages[0].codes.find((c) => c.text.endsWith(id(0)))!, title: pages[1].texts.find((t) => t.text === 'T0')! }
    }
    const [before, after] = [await at(0, 0), await at(2, 1.5)]
    const sign = mode === 'short' ? -1 : 1
    expect(Math.abs(before.title.angle)).toBe(mode === 'short' ? 180 : 0)
    expect(after.title.x - before.title.x).toBeCloseTo(2 * sign, 1)
    expect(after.title.y - before.title.y).toBeCloseTo(1.5 * sign, 1)
    expect(after.code.x).toBeCloseTo(before.code.x, 1)
  })

  it('strona testowa ma krzyżyki w tych samych miejscach z obu stron i odcinek 100 mm', () => {
    const [front, back] = layoutTestSheet({ ...DEFAULT_SETTINGS, offsetX: 1 })
    const long = front.shapes.filter((s) => s.kind === 'line').map((s) => s.x2 - s.x1)
    expect(Math.max(...long)).toBe(100)
    const centers = (page: typeof front, half: number) =>
      page.shapes.filter((s) => s.kind === 'line').filter((s) => s.y1 === s.y2 && Math.abs(s.x2 - s.x1 - 2 * half) < 1e-9).map((s) => `${(s.x1 + s.x2) / 2},${s.y1}`)
    const mirrored = centers(back, 6).map((spot) => spot.split(',').map(Number)).map(([x, y]) => `${front.width - x},${y}`)
    expect(new Set(mirrored)).toEqual(new Set(centers(front, 8)))
    expect(back.offsetX).toBe(1)
  })

  it('PDF prosi drukarkę o skalę 100% i właściwą krawędź', () => {
    const text = (mode: Mode) => Buffer.from(make(deck(1), { ...DEFAULT_SETTINGS, mode })).toString('latin1')
    expect(text('long')).toMatch(/\/PrintScaling \/None[\s\S]*\/DuplexFlipLongEdge/)
    expect(text('short')).toMatch(/\/DuplexFlipShortEdge/)
  })
})
