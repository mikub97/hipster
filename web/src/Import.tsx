import { useEffect, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import { parseExportify } from './csv'
import { addTracks, mergeDeck, parseDeck, type Skipped, type Track } from './deck'
import { parseLinks } from './links'
import { isLoggedIn, login, LoginNeeded, logout, myPlaylists, playlistTracks, tracksByIds, type Playlist } from './spotify'
import { cardCount, message, plural } from './text'

interface Props {
  update: UpdateCards
  onDeckName: (name: string) => void
  loggedIn: boolean
  setLoggedIn: (value: boolean) => void
  empty: boolean
}

interface Report {
  text: string
  skipped: Skipped[]
  errors: string[]
}

const SOURCES = { spotify: 'Playlisty Spotify', csv: 'Plik CSV', links: 'Linki', deck: 'Plik talii' }
type Source = keyof typeof SOURCES

export function Import({ update, onDeckName, loggedIn, setLoggedIn, empty }: Props) {
  const [source, setSource] = useState<Source>('spotify')
  const [person, setPerson] = useState('')
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [links, setLinks] = useState('')
  const [busy, setBusy] = useState('')
  const [report, setReport] = useState<Report | null>(null)

  /** Wykonuje import, a w razie błędu zachowuje to, co udało się pobrać wcześniej. */
  async function run(label: string, work: (report: Report) => Promise<string>) {
    const result: Report = { text: '', skipped: [], errors: [] }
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
      summary = `Dodano: ${cardCount(result.added)}.` + (result.repeated ? ` Już na liście: ${result.repeated}.` : '')
      return result.cards
    }, 'import')
    return summary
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
    return add(tracks)
  })

  const importLinks = () => run('Pobieram utwory…', async (result) => {
    const { ids, bad } = parseLinks(links)
    const found = await tracksByIds(ids, (done) => setBusy(`Pobieram utwory: ${done} z ${ids.length}`))
    result.skipped.push(...bad.map((what) => ({ reason: 'zły link' as const, what })), ...found.skipped)
    setLinks('')
    return add(found.tracks)
  })

  const importFiles = (input: HTMLInputElement, read: (text: string, result: Report) => string) => run('Czytam plik…', async (result) => {
    const texts: string[] = []
    for (const file of input.files ?? []) {
      try {
        texts.push(read(await file.text(), result))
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
    return add(tracks)
  }

  const readDeck = (text: string, result: Report) => {
    const deck = parseDeck(text)
    result.skipped.push(...deck.skipped)
    let summary = ''
    update((cards) => {
      const merged = mergeDeck(cards, deck.cards)
      summary = `Wczytano „${deck.name || 'talię bez nazwy'}”. Dodano: ${cardCount(merged.added)}.` + (merged.updated ? ` Zastąpiono: ${merged.updated}.` : '')
      return merged.cards
    }, 'wczytanie talii')
    onDeckName(deck.name)
    return summary
  }

  const loginPrompt = (
    <>
      <p>Zaloguj się, żeby pobrać dane ze Spotify. Strona dostanie tylko zgodę na odczyt playlist.</p>
      <button class="primary" onClick={() => void login()}>Zaloguj się do Spotify</button>
    </>
  )

  return (
    <section>
      <h2>Dodaj utwory</h2>
      <div class="tabs" role="tablist">
        {Object.entries(SOURCES).map(([key, label]) => (
          <button role="tab" aria-selected={source === key} onClick={() => setSource(key as Source)}>{label}</button>
        ))}
      </div>

      <div class="tab-body">
        {source !== 'deck' && (
          <label class="field">
            Czyje to utwory? (opcjonalnie)
            <input value={person} onInput={(event) => setPerson(event.currentTarget.value)} placeholder="np. Ola" />
          </label>
        )}

        {source === 'spotify' && (loggedIn ? (
          <>
            {playlists && (
              <ul class="playlists">
                {playlists.map((playlist) => (
                  <li>
                    <label class={playlist.readable ? '' : 'disabled'}>
                      <input
                        type="checkbox"
                        disabled={!playlist.readable || !!busy}
                        checked={chosen.has(playlist.id)}
                        onChange={() => setChosen((set) => new Set(set.has(playlist.id) ? [...set].filter((id) => id !== playlist.id) : [...set, playlist.id]))}
                      />
                      <span class="name">{playlist.name}</span>
                      <span class="meta">{playlist.readable ? (playlist.total ?? '') : `cudza: ${playlist.owner}`}</span>
                    </label>
                  </li>
                ))}
                {!playlists.length && <li class="hint">Na tym koncie nie ma playlist.</li>}
              </ul>
            )}
            {playlists?.some((playlist) => !playlist.readable) && (
              <p class="hint">
                Zawartości cudzych playlist Spotify nie udostępnia. Skopiuj taką playlistę do własnej (w Spotify: zaznacz utwory i dodaj je do nowej playlisty) albo użyj pliku CSV.
              </p>
            )}
            <div class="actions">
              <button class="primary" disabled={!chosen.size || !!busy} onClick={importPlaylists}>
                Dodaj utwory{chosen.size > 0 && ` z ${plural(chosen.size, 'playlisty', 'playlist', 'playlist')}`}
              </button>
              <button disabled={!!busy} onClick={loadPlaylists}>Odśwież listę</button>
              <button onClick={() => { logout(); setLoggedIn(false); setPlaylists(null) }}>Wyloguj</button>
            </div>
          </>
        ) : loginPrompt)}

        {source === 'csv' && (
          <>
            <p>Na stronie <a href="https://exportify.net" target="_blank" rel="noreferrer">exportify.net</a> pobierz playlistę jako CSV i wybierz ten plik tutaj. Logowanie na tej stronie nie jest potrzebne.</p>
            <label class="file button">
              Wybierz pliki CSV
              <input type="file" accept=".csv,text/csv" multiple disabled={!!busy} onChange={(event) => void importFiles(event.currentTarget, readCsv)} />
            </label>
          </>
        )}

        {source === 'links' && (loggedIn ? (
          <>
            <label class="field">
              Linki do utworów, po jednym w wierszu
              <textarea rows={6} value={links} onInput={(event) => setLinks(event.currentTarget.value)} placeholder="https://open.spotify.com/track/…" />
            </label>
            <button class="primary" disabled={!links.trim() || !!busy} onClick={importLinks}>Dodaj utwory</button>
          </>
        ) : loginPrompt)}

        {source === 'deck' && (
          <>
            <p>Wczytaj talię zapisaną wcześniej na tej stronie. Karty dołączą do obecnej listy, a powtórzone zostaną zastąpione wersją z pliku.</p>
            <label class="file button">
              Wybierz plik deck.json
              <input type="file" accept=".json,application/json" multiple disabled={!!busy} onChange={(event) => void importFiles(event.currentTarget, readDeck)} />
            </label>
          </>
        )}
      </div>

      <div role="status">
        {busy && <p class="busy">{busy}</p>}
        {report?.text && <p>{report.text}</p>}
        {report?.errors.map((error) => <p class="alert">{error}</p>)}
        {!!report?.skipped.length && <SkippedList skipped={report.skipped} />}
      </div>
      {empty && !report && <p class="hint">Możesz łączyć wszystkie sposoby w jednej talii.</p>}
    </section>
  )
}

function SkippedList({ skipped }: { skipped: Skipped[] }) {
  const groups = [...Map.groupBy(skipped, (item) => item.reason)]
  return (
    <details>
      <summary>Pominięto {plural(skipped.length, 'pozycję', 'pozycje', 'pozycji')} ({groups.map(([reason, items]) => `${reason}: ${items.length}`).join(', ')})</summary>
      <ul>{groups.flatMap(([reason, items]) => items.map((item) => <li>{item.what} <span class="meta">{reason}</span></li>))}</ul>
    </details>
  )
}
