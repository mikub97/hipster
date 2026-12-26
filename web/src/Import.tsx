import { useEffect, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import { parseExportify } from './csv'
import { addTracks, mergeDeck, parseDeck, splitRemoved, type Card, type Skipped, type Track } from './deck'
import { Head } from './Head'
import { Icon } from './Icon'
import { parseLinks } from './links'
import { isLoggedIn, login, LoginNeeded, logout, myPlaylists, playlistTracks, tracksByIds, type Playlist } from './spotify'
import { rememberPlace } from './storage'
import { message, plural } from './text'

interface Props {
  update: UpdateCards
  onDeckName: (name: string) => void
  loggedIn: boolean
  setLoggedIn: (value: boolean) => void
  cards: Card[]
  /** Id kart usuniętych z tej gry. */
  removed?: string[]
  deckLink: string
}

interface Report {
  text: string
  skipped: Skipped[]
  /** Utwory z playlisty, które ktoś wcześniej usunął z gry. */
  gone: Track[]
  errors: string[]
}

type Source = 'spotify' | 'links' | 'file'

export function Import({ update, onDeckName, loggedIn, setLoggedIn, cards, removed, deckLink }: Props) {
  const [source, setSource] = useState<Source>('spotify')
  const [person, setPerson] = useState('')
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [links, setLinks] = useState('')
  const [busy, setBusy] = useState('')
  const [report, setReport] = useState<Report | null>(null)

  /** Wykonuje import, a w razie błędu zachowuje to, co udało się pobrać wcześniej. */
  async function run(label: string, work: (report: Report) => Promise<string>) {
    const result: Report = { text: '', skipped: [], gone: [], errors: [] }
    setBusy(label)
    setReport(null)
    try {
      result.text = await work(result)
    } catch (error) {
      result.errors.push(message(error))
      if (error instanceof LoginNeeded) setLoggedIn(isLoggedIn())
    }
    setBusy('')
    if (result.text || result.errors.length) setReport(result)
  }

  function add(tracks: Track[]): string {
    let summary = ''
    update((cards) => {
      const result = addTracks(cards, tracks, person.trim())
      summary = `Nowe utwory: ${result.added}.` + (result.repeated ? ` Już w grze: ${result.repeated}.` : '')
      return result.cards
    }, 'import')
    return summary
  }

  /** O utwory usunięte wcześniej pyta. Wklejony link przywraca je od razu, bo to już świadomy wybór. */
  function addNew(tracks: Track[], result: Report): string {
    const { fresh, gone } = splitRemoved(tracks, removed)
    result.gone.push(...gone)
    return add(fresh)
  }

  const loadPlaylists = () => run('Pobieram listę playlist…', async () => { setPlaylists(await myPlaylists()); return '' })
  useEffect(() => {
    if (loggedIn && !playlists) void loadPlaylists()
  }, [loggedIn])

  const importPlaylists = () => run('Pobieram utwory…', async (result) => {
    const tracks: Track[] = []
    for (const playlist of playlists!.filter((p) => chosen.has(p.id))) {
      try {
        const part = await playlistTracks(playlist, (done) => setBusy(`${playlist.name}: ${done}${playlist.total ? ` z ${playlist.total}` : ''}`))
        tracks.push(...part.tracks)
        result.skipped.push(...part.skipped)
      } catch (error) {
        if (error instanceof LoginNeeded) throw error
        result.errors.push(message(error))
      }
    }
    setChosen(new Set())
    return addNew(tracks, result)
  })

  const importLinks = () => run('Pobieram utwory…', async (result) => {
    const { ids, bad } = parseLinks(links)
    const found = await tracksByIds(ids, (done) => setBusy(`Pobieram utwory: ${done} z ${ids.length}`))
    result.skipped.push(...bad.map((what) => ({ reason: 'zły link' as const, what })), ...found.skipped)
    setLinks('')
    return add(found.tracks)
  })

  /** Plik gry to JSON, wszystko inne czytam jako CSV z exportify.net. */
  const importFiles = (input: HTMLInputElement) => run('Czytam plik…', async (result) => {
    const texts: string[] = []
    for (const file of input.files ?? []) {
      try {
        const text = await file.text()
        texts.push(/^\uFEFF?\s*\{/.test(text) ? readDeck(text, result) : readCsv(text, result))
      } catch (error) {
        result.errors.push(`${file.name}: ${message(error)}`)
      }
    }
    input.value = ''
    return texts.join(' ')
  })

  const readCsv = (text: string, result: Report) => {
    const { tracks, skipped } = parseExportify(text)
    result.skipped.push(...skipped)
    return addNew(tracks, result)
  }

  const readDeck = (text: string, result: Report) => {
    const deck = parseDeck(text)
    result.skipped.push(...deck.skipped)
    let summary = ''
    update((cards) => {
      const merged = mergeDeck(cards, deck.cards)
      summary = `Wczytano „${deck.name || 'grę bez nazwy'}”. Nowe utwory: ${merged.added}.` + (merged.updated ? ` Zastąpione wersją z pliku: ${merged.updated}.` : '')
      return merged.cards
    }, 'wczytanie pliku')
    onDeckName(deck.name)
    return summary
  }

  const toggle = (id: string) => setChosen((set) => new Set(set.has(id) ? [...set].filter((other) => other !== id) : [...set, id]))
  const readable = playlists?.filter((playlist) => playlist.readable) ?? []
  const locked = playlists?.filter((playlist) => !playlist.readable) ?? []
  const totals = readable.filter((playlist) => chosen.has(playlist.id)).map((playlist) => playlist.total)
  const total = totals.includes(null) ? 0 : totals.reduce<number>((sum, count) => sum + count!, 0)

  const loginPrompt = (
    <>
      <p class="lead">Połącz stronę ze Spotify, żeby wybrać swoje playlisty. Dostanie tylko zgodę na ich odczyt.</p>
      <button class="primary big" onClick={() => { rememberPlace(); void login() }}>Połącz ze Spotify</button>
    </>
  )
  const personField = (
    <label class="field">
      Czyje to utwory? (opcjonalnie)
      <input value={person} onInput={(event) => setPerson(event.currentTarget.value)} placeholder="np. Ola" />
    </label>
  )
  const other = (key: Source, label: string) => source !== key && <button class="link" onClick={() => { setSource(key); setReport(null) }}>{label}</button>

  return (
    <main class="split">
      <div class="split-text">
        <h1>{cards.length ? 'Dodaj utwory' : 'Skąd bierzemy muzykę?'}</h1>
        {cards.length > 0 && <p class="lead">Nowe utwory dołączą do kart, które już są w grze ({cards.length}). Powtórki pominę.</p>}

        {source === 'spotify' && (loggedIn ? (
          <>
            {playlists && (
              <ul class="playlists">
                {readable.map((playlist) => (
                  <li>
                    <label>
                      <input type="checkbox" disabled={!!busy} checked={chosen.has(playlist.id)} onChange={() => toggle(playlist.id)} />
                      <span class="name">{playlist.name}</span>
                      <span>{playlist.total ?? ''}</span>
                    </label>
                  </li>
                ))}
                {!readable.length && <li class="nothing">Na tym koncie nie ma własnych playlist.</li>}
              </ul>
            )}
            {chosen.size > 0 && personField}
            <div class="actions">
              <button class="primary big" disabled={!chosen.size || !!busy} onClick={importPlaylists}>
                {total ? `Dodaj ${plural(total, 'utwór', 'utwory', 'utworów')}` : 'Dodaj utwory'} <Icon name="next" />
              </button>
            </div>
            {locked.length > 0 && (
              <details>
                <summary>Nie widzisz playlisty? {plural(locked.length, 'cudza jest niedostępna', 'cudze są niedostępne', 'cudzych jest niedostępnych')}</summary>
                <div class="stack">
                  <p>Spotify nie udostępnia zawartości cudzych playlist. Skopiuj taką do własnej (w Spotify zaznacz utwory i dodaj je do nowej playlisty) albo wczytaj ją z pliku CSV.</p>
                  <ul>{locked.map((playlist) => <li>{playlist.name} <span class="hint">{playlist.owner}</span></li>)}</ul>
                </div>
              </details>
            )}
          </>
        ) : loginPrompt)}

        {source === 'links' && (loggedIn ? (
          <>
            <label class="field">
              Linki do utworów, po jednym w wierszu
              <textarea rows={6} value={links} onInput={(event) => setLinks(event.currentTarget.value)} placeholder="https://open.spotify.com/track/…" />
            </label>
            {links.trim() && personField}
            <div class="actions"><button class="primary big" disabled={!links.trim() || !!busy} onClick={importLinks}>Dodaj utwory <Icon name="next" /></button></div>
          </>
        ) : loginPrompt)}

        {source === 'file' && (
          <>
            <p class="lead">Wybierz playlistę pobraną jako CSV z <a href="https://exportify.net" target="_blank" rel="noreferrer">exportify.net</a> albo plik gry z tej strony.</p>
            {personField}
            <label class="file button primary big">
              Wybierz pliki
              <input type="file" accept=".csv,.json,text/csv,application/json" multiple disabled={!!busy} onChange={(event) => void importFiles(event.currentTarget)} />
            </label>
          </>
        )}

        <div class="stack" role="status">
          {busy && <p>{busy}</p>}
          {report && (
            <div class="strip">
              {report.text && <p><strong>{report.text}</strong></p>}
              {report.errors.map((error) => <p>{error}</p>)}
              {report.gone.length > 0 && (
                <div class="actions">
                  <span>{plural(report.gone.length, 'utwór z tej listy był', 'utwory z tej listy były', 'utworów z tej listy było')} już kiedyś w grze i ktoś je usunął.</span>
                  <button onClick={() => setReport({ ...report, text: add(report.gone), gone: [] })}>Dodaj je z powrotem</button>
                </div>
              )}
              {report.skipped.length > 0 && <SkippedList skipped={report.skipped} />}
              {report.text && <a class="button" href={deckLink}>Przejdź do kart <Icon name="next" /></a>}
            </div>
          )}
        </div>

        <p class="others">
          Inne sposoby: {other('spotify', 'playlisty Spotify')} {other('links', 'wklej linki')} {other('file', 'wczytaj plik')}
          {loggedIn && source === 'spotify' && <> <button class="link" disabled={!!busy} onClick={loadPlaylists}>odśwież listę</button> <button class="link" onClick={() => { logout(); setLoggedIn(false); setPlaylists(null) }}>wyloguj ze Spotify</button></>}
        </p>
      </div>
      <Head />
    </main>
  )
}

function SkippedList({ skipped }: { skipped: Skipped[] }) {
  const groups = [...Map.groupBy(skipped, (item) => item.reason)]
  return (
    <details>
      <summary>Pominięto {plural(skipped.length, 'pozycję', 'pozycje', 'pozycji')} ({groups.map(([reason, items]) => `${reason}: ${items.length}`).join(', ')})</summary>
      <ul>{groups.flatMap(([reason, items]) => items.map((item) => <li>{item.what} <span class="hint">{reason}</span></li>))}</ul>
    </details>
  )
}
