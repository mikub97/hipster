import { isTrackId, yearOf, type Skipped, type Track } from './deck'

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const firstLine = source.slice(0, source.search(/\r?\n|$/))
  // Excel w polskiej wersji zapisuje CSV ze średnikami.
  const delimiter = firstLine.split(';').length > firstLine.split(',').length ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char !== '"') field += char
      else if (source[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === delimiter) { row.push(field); field = '' }
    else if (char === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (char !== '\r') field += char
  }
  if (field || row.length) rows.push([...row, field])
  return rows.filter((r) => r.some((value) => value.trim()))
}

// Nazwy kolumn z exportify.net, exportify.app i starszych wersji, bez wielkości liter i znaków.
const COLUMNS = {
  uri: ['trackuri', 'spotifyuri', 'uri', 'spotifyid', 'trackid'],
  title: ['trackname', 'title', 'name'],
  artist: ['artistnames', 'artistname', 'artists', 'artist'],
  date: ['releasedate', 'albumreleasedate', 'year'],
  isrc: ['isrc'],
  adder: ['addedby'],
}

export function parseExportify(text: string): { tracks: Track[]; skipped: Skipped[] } {
  const [header = [], ...rows] = parseCsv(text)
  const names = header.map((name) => name.toLowerCase().replace(/[^a-z]/g, ''))
  const column = (aliases: string[]) => aliases.map((alias) => names.indexOf(alias)).find((i) => i >= 0) ?? -1
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, aliases]) => [key, column(aliases)])) as Record<keyof typeof COLUMNS, number>

  const missing = [at.uri < 0 && 'Track URI', at.title < 0 && 'Track Name', at.artist < 0 && 'Artist Name(s)'].filter(Boolean)
  if (missing.length) throw new Error(`W tym pliku CSV brakuje kolumn: ${missing.join(', ')}. Użyj pliku pobranego z exportify.net.`)

  const tracks: Track[] = []
  const skipped: Skipped[] = []
  for (const row of rows) {
    const value = (key: keyof typeof COLUMNS) => (row[at[key]] ?? '').trim()
    const uri = value('uri')
    const what = [value('artist'), value('title')].filter(Boolean).join(' – ') || uri || '(pusty wiersz)'
    const id = uri.replace(/^spotify:track:/, '').replace(/^https:\/\/open\.spotify\.com\/track\//, '').split('?')[0]
    if (/^spotify:(episode|show):/.test(uri)) skipped.push({ reason: 'podcast', what })
    else if (/^spotify:local:/.test(uri)) skipped.push({ reason: 'plik lokalny', what })
    else if (!isTrackId(id)) skipped.push({ reason: 'bez ID', what })
    else
      tracks.push({
        id,
        // exportify.net rozdziela wykonawców średnikiem bez spacji.
        artist: value('artist').split(';').map((a) => a.trim()).filter(Boolean).join(', '),
        title: value('title'),
        year: yearOf(value('date')),
        isrc: value('isrc').toUpperCase() || undefined,
        adder: value('adder') || undefined,
      })
  }
  return { tracks, skipped }
}
