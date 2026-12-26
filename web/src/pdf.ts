import { jsPDF } from 'jspdf'
import type { FontName, Measure, Mode, Page } from './layout'

/** Fonty japoński i koreański są duże, więc są tylko wtedy, gdy na kartach są znaki, których nie ma główny font. */
export type Fonts = Record<FontName, ArrayBuffer> & Partial<Record<`${'medium' | 'bold'}-${'jp' | 'kr'}`, ArrayBuffer>>

const PT = 72 / 25.4
const FAMILY = 'Fira Sans'

function base64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  return btoa(text)
}

function createDocument(fonts: Fonts, width = 210, height = 297): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: [width, height], orientation: width > height ? 'landscape' : 'portrait', compress: true, putOnlyUsedFonts: true })
  for (const [name, data] of Object.entries(fonts)) {
    doc.addFileToVFS(`${name}.ttf`, base64(data))
    doc.addFont(`${name}.ttf`, FAMILY, name)
  }
  return doc
}

function hasGlyph(doc: jsPDF, font: string, char: string): boolean {
  const { metadata } = doc.setFont(FAMILY, font).getFont() as unknown as { metadata: { characterToGlyph: (code: number) => number } }
  return metadata.characterToGlyph(char.codePointAt(0)!) > 0
}

/** Główny font, a po nim te, które uzupełniają jego braki. */
const withFallbacks = (fonts: Fonts, font: FontName) => [font, `${font}-jp`, `${font}-kr`].filter((name) => name in fonts)

/** Dzieli tekst na kawałki z jednym fontem. Dodatkowe fonty dostają tylko te znaki, których nie ma główny. */
function split(doc: jsPDF, fonts: Fonts, text: string, font: FontName): { text: string; font: string; width: number }[] {
  const names = withFallbacks(fonts, font)
  const parts: { text: string; font: string }[] = []
  for (const char of text.normalize('NFC')) {
    const own = names.length === 1 ? font : names.find((name) => hasGlyph(doc, name, char)) ?? font
    const last = parts.at(-1)
    if (last?.font === own) last.text += char
    else parts.push({ text: char, font: own })
  }
  return parts.map((part) => ({ ...part, width: doc.setFont(FAMILY, part.font).getStringUnitWidth(part.text) }))
}

const total = (parts: { width: number }[]) => parts.reduce((sum, part) => sum + part.width, 0)

/** Mierzy tekst dokładnie tak, jak zostanie zapisany w PDF, i szuka znaków, których nie ma w foncie. */
export function textTools(fonts: Fonts): { measure: Measure; missing: (text: string, font: FontName) => string[] } {
  const doc = createDocument(fonts)
  return {
    measure: (text, font) => total(split(doc, fonts, text, font)),
    missing: (text, font) => [...new Set(text.normalize('NFC').replace(/\s/g, ''))]
      .filter((char) => !withFallbacks(fonts, font).some((name) => hasGlyph(doc, name, char))),
  }
}

export function renderPdf(pages: Page[], fonts: Fonts, title: string, mode: Mode): ArrayBuffer {
  const doc = createDocument(fonts, pages[0].width, pages[0].height)
  doc.setProperties({ title })
  // Programy, które to respektują, same ustawią skalę 100% i właściwą krawędź.
  doc.viewerPreferences({ PrintScaling: 'None', Duplex: { long: 'DuplexFlipLongEdge', short: 'DuplexFlipShortEdge', single: 'Simplex' }[mode] as 'Simplex' })

  pages.forEach((page, index) => {
    if (index) doc.addPage([page.width, page.height], page.width > page.height ? 'landscape' : 'portrait')
    const write = (command: string) => (doc.internal as unknown as { write: (command: string) => void }).write(command)
    // PDF liczy oś Y od dołu, stąd minus przy przesunięciu w dół.
    const [dx, dy] = [page.offsetX * PT, -page.offsetY * PT]
    write('q')
    if (page.rotated) write(`-1 0 0 -1 ${(page.width * PT).toFixed(4)} ${(page.height * PT).toFixed(4)} cm`)
    write(`1 0 0 1 ${dx.toFixed(4)} ${dy.toFixed(4)} cm`)

    for (const shape of page.shapes) {
      if (shape.kind === 'rect') {
        if (shape.fill) doc.setFillColor(shape.fill)
        if (shape.stroke) doc.setDrawColor(shape.stroke).setLineWidth(shape.lineWidth ?? 0.2)
        doc.roundedRect(shape.x, shape.y, shape.width, shape.height, shape.radius, shape.radius, shape.fill ? (shape.stroke ? 'FD' : 'F') : 'S')
      } else if (shape.kind === 'line') {
        doc.setDrawColor(shape.color).setLineWidth(shape.lineWidth)
        if (shape.dashed) doc.setLineDashPattern([2, 1.5], 0)
        doc.line(shape.x1, shape.y1, shape.x2, shape.y2)
        doc.setLineDashPattern([], 0)
      } else if (shape.kind === 'qr') {
        // Sama czerń (skala szarości) i jedna ścieżka, żeby między polami nie było przerw.
        doc.setFillColor('#000000')
        for (const [col, row, length] of shape.bars) doc.rect(shape.x + col * shape.module, shape.y + row * shape.module, length * shape.module, shape.module, null)
        doc.fill()
      } else if (shape.kind === 'path') {
        // W PDF oś Y idzie w górę, więc skala Y jest ujemna. Stan jest osobny, żeby nie przesunąć następnych kształtów.
        const scale = shape.scale * PT
        doc.setFillColor(shape.fill)
        write(`q ${scale.toFixed(6)} 0 0 ${(-scale).toFixed(6)} ${(shape.x * PT).toFixed(4)} ${((page.height - shape.y) * PT).toFixed(4)} cm`)
        for (const [, command, numbers] of shape.d.matchAll(/([MLCZ])([^MLCZ]*)/g)) write(`${numbers} ${{ M: 'm', L: 'l', C: 'c', Z: 'h' }[command]}`)
        write('f Q')
      } else {
        const parts = split(doc, fonts, shape.text, shape.font)
        let x = shape.x - total(parts) * shape.size * { left: 0, center: 0.5, right: 1 }[shape.align]
        doc.setFontSize(shape.size * PT).setTextColor(shape.color)
        for (const part of parts) {
          doc.setFont(FAMILY, part.font).text(part.text, x, shape.y)
          x += part.width * shape.size
        }
      }
    }
    write('Q')
  })
  return doc.output('arraybuffer')
}
