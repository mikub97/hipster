import { useEffect, useMemo, useState } from 'preact/hooks'
import { Chart } from './Chart'
import type { Card } from './deck'
import { download } from './download'
import boldUrl from './fonts/FiraSans-ExtraBold.ttf?url'
import mediumUrl from './fonts/FiraSans-Medium.ttf?url'
import japaneseBoldUrl from './fonts/NotoSansJP-ExtraBold.ttf?url'
import japaneseMediumUrl from './fonts/NotoSansJP-Medium.ttf?url'
import koreanBoldUrl from './fonts/NotoSansKR-ExtraBold.ttf?url'
import koreanMediumUrl from './fonts/NotoSansKR-Medium.ttf?url'
// Bez no-inline tak mały plik trafiłby do kodu jako data:, a tego nie przepuszcza polityka bezpieczeństwa strony.
import displayUrl from './fonts/Fraunces-digits.ttf?no-inline'
import { CARD_SIZES, gridFor, layoutCards, layoutTestSheet, PAPERS, printOrder, type Measure, type Mode, type Page, type PrintSettings, type Shape } from './layout'
import type { Fonts } from './pdf'
import { reloadIfOutdated } from './outdated'
import { loadPrint, savePrint } from './storage'
import { cardCount, message } from './text'

interface Props {
  name: string
  cards: Card[]
  deckLink: string
}

const MODES: Record<Mode, string> = {
  long: 'Dwustronnie, długa krawędź',
  short: 'Dwustronnie, krótka krawędź',
  single: 'Jednostronnie, do zgięcia',
}
const MODE_HINTS: Record<Mode, string> = {
  long: 'Najczęstsze ustawienie. W drukarce wybierz druk dwustronny i obracanie wzdłuż długiej krawędzi.',
  short: 'W drukarce wybierz obracanie wzdłuż krótkiej krawędzi. Tył jest na podglądzie do góry nogami i tak ma być.',
  single: 'Przód i tył są obok siebie. Wytnij parę, zegnij na linii przerywanej i sklej.',
}

async function failed(): Promise<never> {
  // Strona zaraz się odświeży, więc nie pokazuję błędu.
  if (await reloadIfOutdated()) await new Promise(() => {})
  throw new Error('Nie udało się przygotować druku. Sprawdź internet i odśwież stronę, Twoje gry zostaną.')
}

/** Biblioteka PDF i fonty są duże, więc pobierają się dopiero, gdy jest co drukować. */
async function loadTools(titles: string, artists: string) {
  const font = async (url: string) => {
    const response = await fetch(url).catch(failed)
    return response.ok ? response.arrayBuffer() : failed()
  }
  const library = import('./pdf').catch(failed)
  const [pdf, medium, bold, display] = await Promise.all([library, font(mediumUrl), font(boldUrl), font(displayUrl)])
  const fonts: Fonts = { medium, bold, display }
  const { missing } = pdf.textTools(fonts)
  // Koreański font ma tylko hangul. Resztę, także znaki takie jak ★, ma japoński.
  const hangul = (char: string) => /\p{Script=Hangul}/u.test(char)
  const extra = [['medium', missing(titles, 'medium'), japaneseMediumUrl, koreanMediumUrl], ['bold', missing(artists, 'bold'), japaneseBoldUrl, koreanBoldUrl]] as const
  await Promise.all(extra.map(async ([name, chars, japanese, korean]) => {
    if (!chars.every(hangul)) fonts[`${name}-jp`] = await font(japanese)
    if (chars.some(hangul)) fonts[`${name}-kr`] = await font(korean)
  }))
  for (const [name, data] of Object.entries(fonts)) document.fonts.add(await new FontFace(`karta-${name}`, data).load())
  return { ...pdf.textTools(fonts), render: (pages: Page[], title: string, mode: Mode) => pdf.renderPdf(pages, fonts, title, mode) }
}

/** Ekran druku nie zdradza odpowiedzi, więc podgląd pokazuje sam układ karty. Prawdziwe teksty są tylko w PDF. */
const withoutAnswer = (card: Card): Card => ({ ...card, artist: 'Wykonawca', title: 'Tytuł', year: null, addedBy: card.addedBy && 'Imię' })

export function Print({ name, cards, deckLink }: Props) {
  const [settings, setSettings] = useState(loadPrint)
  const [tools, setTools] = useState<Awaited<ReturnType<typeof loadTools>> | null>(null)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState(0)

  // Imię dodającego jest drukowane tym samym fontem co tytuł.
  const titles = useMemo(() => cards.map((card) => `${card.title} ${card.addedBy}`).join(' '), [cards])
  const artists = useMemo(() => cards.map((card) => card.artist).join(' '), [cards])
  useEffect(() => {
    let current = true
    loadTools(titles, artists).then((loaded) => current && setTools(loaded), (reason) => current && setError(message(reason)))
    return () => { current = false }
  }, [titles, artists])

  function change(next: Partial<PrintSettings>) {
    const all = { ...settings, ...next }
    setSettings(all)
    savePrint(all)
  }

  const ordered = useMemo(() => printOrder(cards), [cards])
  const { perPage } = gridFor(settings)
  const sheets = Math.ceil(ordered.length / perPage)
  const current = Math.min(sheet, Math.max(0, sheets - 1))
  const preview = useMemo(() => {
    if (!tools) return []
    const pages = settings.mode === 'single' ? 1 : 2
    return layoutCards(ordered.map(withoutAnswer), settings, tools.measure).slice(current * pages, (current + 1) * pages)
  }, [tools, ordered, settings, current])

  const withoutYear = cards.filter((card) => card.year === null)
  const unchecked = cards.filter((card) => card.year !== null && !card.yearChecked).length

  function printCards() {
    if (!tools) return
    if (unchecked && !confirm(`Niesprawdzony rok: ${cardCount(unchecked)}. Na kartach mogą być błędne odpowiedzi. Mimo to pobrać PDF?`)) return
    download(tools.render(layoutCards(ordered, settings, tools.measure), name || 'Hipster', settings.mode), 'application/pdf', name || 'karty', 'pdf')
  }

  const offset = (key: 'offsetX' | 'offsetY', label: string) => (
    <label class="field">
      {label}
      <input
        type="number" step="0.5" min="-10" max="10" value={settings[key]}
        onChange={(event) => change({ [key]: Math.max(-10, Math.min(10, event.currentTarget.valueAsNumber || 0)) })}
      />
    </label>
  )

  const single = settings.mode === 'single'
  const sample = useMemo(() => (tools && ordered.length ? sampleCard(withoutAnswer(ordered[0]), settings, tools.measure) : null), [tools, ordered, settings])
  const ready = cards.length > 0 && !withoutYear.length && !unchecked

  return (
    <main class="print">
      <div class="sample">{sample?.map((side) => <CardView side={side} size={settings.card} />)}</div>

      <div class="stack">
        <h1>{ready ? 'Gra gotowa do druku' : cards.length ? 'Jeszcze chwila' : 'W grze nie ma kart'}</h1>
        {cards.length > 0 && <p class="lead">{cardCount(cards.length)} na {sheets} {sheets === 1 ? 'kartce' : 'kartkach'} {PAPERS[settings.paper].name}, {single ? 'jednostronnie' : 'dwustronnie'}.</p>}

        {withoutYear.length > 0 && <p class="alert">Brak roku: {cardCount(withoutYear.length)}. <a href={deckLink}>Uzupełnij lata</a></p>}
        {unchecked > 0 && <p class="alert">Niesprawdzony rok: {cardCount(unchecked)}. Na kartach mogą być błędne odpowiedzi. <a href={deckLink}>Sprawdź lata</a></p>}
        {error && <p class="alert" role="alert">{error}</p>}
        <Chart cards={cards} />

        <div class="actions">
          <button class="primary big" disabled={!tools || !cards.length || withoutYear.length > 0} onClick={printCards}>Pobierz PDF</button>
        </div>
        <p>W pliku są już wykonawcy, tytuły i lata. Jeśli chcesz potem grać, drukuj bez przeglądania.</p>
        <p><strong>Drukuj w skali 100%, bez dopasowania do strony.</strong> Weź papier co najmniej 200 g/m², bo przez cienki prześwituje rok.</p>

        <details>
          <summary>Zmień papier, rozmiar lub drukarkę</summary>
          <div class="stack">
            <div class="fields">
              <label class="field">
                Papier
                <select value={settings.paper} onChange={(event) => change({ paper: event.currentTarget.value as PrintSettings['paper'] })}>
                  {Object.entries(PAPERS).map(([key, paper]) => <option value={key}>{paper.name}</option>)}
                </select>
              </label>
              <label class="field">
                Rozmiar karty
                <select value={settings.card} onChange={(event) => change({ card: Number(event.currentTarget.value) })}>
                  {CARD_SIZES.map((card) => <option value={card}>{card} × {card} mm ({gridFor({ ...settings, card }).perPage} na stronie)</option>)}
                </select>
              </label>
              <label class="field">
                Sposób druku
                <select value={settings.mode} onChange={(event) => change({ mode: event.currentTarget.value as Mode })}>
                  {Object.entries(MODES).map(([key, label]) => <option value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <p class="hint">{MODE_HINTS[settings.mode]}</p>
            <label class="check"><input type="checkbox" checked={settings.saveInk} onChange={() => change({ saveInk: !settings.saveInk })} /> Oszczędzaj tusz</label>
            <label class="check"><input type="checkbox" checked={settings.showPerson} onChange={() => change({ showPerson: !settings.showPerson })} /> Imię osoby z tyłu karty</label>
            {!single && (
              <>
                <p>Tył nie trafia w przód? Wydrukuj stronę testową i wpisz odczytane z niej liczby.</p>
                <div class="fields">
                  {offset('offsetX', 'Przesuń tył w prawo (mm)')}
                  {offset('offsetY', 'Przesuń tył w dół (mm)')}
                </div>
                <div class="actions">
                  <button disabled={!tools} onClick={() => tools && download(tools.render(layoutTestSheet(settings), 'Strona testowa', settings.mode), 'application/pdf', 'strona-testowa', 'pdf')}>Pobierz stronę testową</button>
                </div>
              </>
            )}
          </div>
        </details>

        {sheets > 0 && (
          <details>
            <summary>Zobacz kartki przed drukiem</summary>
            <div class="stack">
              <div class="actions">
                <button disabled={current === 0} onClick={() => setSheet(current - 1)}>Poprzednia</button>
                <span>Kartka {current + 1} z {sheets}</span>
                <button disabled={current >= sheets - 1} onClick={() => setSheet(current + 1)}>Następna</button>
              </div>
              <div class="pages">
                {preview.map((page) => (
                  <figure>
                    <PageView page={page} />
                    <figcaption class="hint">{{ front: 'Przód', back: 'Tył', both: 'Przód i tył obok siebie' }[page.side]}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </details>
        )}
      </div>
    </main>
  )
}

interface CardSide { shapes: Shape[]; x: number; y: number; name: string }

/** Jedna karta wycięta z arkusza, więc wygląda dokładnie tak, jak na wydruku. */
function sampleCard(card: Card, settings: PrintSettings, measure: Measure): CardSide[] {
  const flat: PrintSettings = { ...settings, mode: 'long', offsetX: 0, offsetY: 0 }
  const grid = gridFor(flat)
  const [front, back] = layoutCards([card], flat, measure).map((page) => page.shapes.filter((shape) => shape.kind !== 'line'))
  return [
    { shapes: front, x: grid.left, y: grid.top, name: 'Przód karty' },
    { shapes: back, x: grid.left + (grid.cols - 1) * grid.cellWidth, y: grid.top, name: 'Tył karty' },
  ]
}

/** Sama karta, bez białego marginesu na cięcie. */
function CardView({ side, size }: { side: CardSide; size: number }) {
  const edge = size * 0.03
  return (
    <svg viewBox={`${side.x + edge} ${side.y + edge} ${size - 2 * edge} ${size - 2 * edge}`} role="img" aria-label={side.name}>
      <Shapes shapes={side.shapes} />
    </svg>
  )
}

const ANCHORS = { left: 'start', center: 'middle', right: 'end' } as const

function PageView({ page }: { page: Page }) {
  const { width, height } = page
  const turn = page.rotated ? `rotate(180 ${width / 2} ${height / 2}) ` : ''
  return (
    <svg class="page" viewBox={`0 0 ${width} ${height}`} style={{ aspectRatio: `${width} / ${height}` }} role="img" aria-label="Podgląd strony">
      <g transform={`${turn}translate(${page.offsetX} ${page.offsetY})`}>
        <Shapes shapes={page.shapes} />
      </g>
    </svg>
  )
}

function Shapes({ shapes }: { shapes: Shape[] }) {
  return (
    <>
      {shapes.map((shape) => {
        if (shape.kind === 'rect')
          return <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.radius} fill={shape.fill ?? 'none'} stroke={shape.stroke} stroke-width={shape.lineWidth} />
        if (shape.kind === 'line')
          return <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke={shape.color} stroke-width={shape.lineWidth} stroke-dasharray={shape.dashed ? '2 1.5' : undefined} />
        if (shape.kind === 'qr')
          return <path d={shape.bars.map(([col, row, length]) => `M${shape.x + col * shape.module} ${shape.y + row * shape.module}h${length * shape.module}v${shape.module}h${-length * shape.module}z`).join('')} />
        if (shape.kind === 'path') return <path d={shape.d} fill={shape.fill} transform={`translate(${shape.x} ${shape.y}) scale(${shape.scale})`} />
        return <text x={shape.x} y={shape.y} font-size={shape.size} font-family={['', '-jp', '-kr'].map((end) => `karta-${shape.font}${end}`).join()} fill={shape.color} text-anchor={ANCHORS[shape.align]}>{shape.text}</text>
      })}
    </>
  )
}
