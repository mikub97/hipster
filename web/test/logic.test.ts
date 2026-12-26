import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseCsv, parseExportify } from '../src/csv'
import { addTracks, mergeDeck, parseDeck, serializeDeck, yearOf, type Card } from '../src/deck'
import { parseLinks } from '../src/links'
import { cardQuery, decide, findYears, resultKey } from '../src/musicbrainz'
import { bestOf, cleanTitle, duplicateGroups, songKey } from '../src/normalize'
import { countByYear, pickDeck } from '../src/pick'
import { readEntries } from '../src/spotify'
import { isEarlierGuess, isSafeFix, yearStatus } from '../src/years'

const id = (n: number) => String(n).padStart(22, 'A')
const card = (n: number, over: Partial<Card> = {}): Card => ({
  id: id(n), artist: `Wykonawca ${n}`, title: `Utwór ${n}`, year: 1980, yearSource: 'spotify', yearChecked: false,
  addedBy: '', tags: [], selected: true, pinned: false, ...over,
})

describe('tytuły', () => {
  it.each([
    ['Bohemian Rhapsody - Remastered 2011', 'Bohemian Rhapsody'],
    ['Heroes - 2017 Remaster', 'Heroes'],
    ['Autobiografia (Remastered)', 'Autobiografia'],
    ['Blue Monday - Single Version', 'Blue Monday'],
    ['Kayleigh - Single Edit; 2017 Remaster', 'Kayleigh'],
    ['Come Together - Remastered 2009 - Mono', 'Come Together'],
    ['Águas de Março (2004 Remaster)', 'Águas de Março'],
    ['My Heart Will Go On - From "Titanic" Soundtrack', 'My Heart Will Go On'],
    ['Kiler - 2014', 'Kiler'],
    ['Hey Jude (Remastered) [2015]', 'Hey Jude'],
    ['Piosenka - Remastered', 'Piosenka'],
    ['Piosenka 2011 Remastered', 'Piosenka'],
    ['Song 2 - 2012 Digital Remaster', 'Song 2'],
    ['Construção - Remasterizado em 2004', 'Construção'],
    ['Tainted Love - 7" Single Version', 'Tainted Love'],
    ['Baker Street - Mono / Single Edit', 'Baker Street'],
    ['Piosenka - Extended Version', 'Piosenka'],
    ['Piosenka (Wersja radiowa)', 'Piosenka'],
    ['Piosenka (Original Version)', 'Piosenka'],
    ['Under Pressure (Remastered 2011) (feat. David Bowie)', 'Under Pressure (feat. David Bowie)'],
    ['Whole Lotta Love - Live / 2012 Remaster', 'Whole Lotta Love - Live'],
    ['Comfortably Numb - Live at Earls Court; Remastered', 'Comfortably Numb - Live at Earls Court'],
    // Te dopiski są częścią tytułu albo oznaczają inne wykonanie.
    ['Whole Lotta Love - Live', 'Whole Lotta Love - Live'],
    ['(I Can\'t Get No) Satisfaction', '(I Can\'t Get No) Satisfaction'],
    ['Another Brick in the Wall, Pt. 2', 'Another Brick in the Wall, Pt. 2'],
    ['Kocham cię, kochanie moje', 'Kocham cię, kochanie moje'],
    ['1979 - Remastered 2012', '1979'],
    ['Rock Me Amadeus (The Official Remix)', 'Rock Me Amadeus (The Official Remix)'],
    ['Mono', 'Mono'],
    ['Disco 2000', 'Disco 2000'],
    ['1999', '1999'],
    ['December, 1963 (Oh, What a Night!)', 'December, 1963 (Oh, What a Night!)'],
    ['Love Story (Taylor’s Version)', 'Love Story (Taylor’s Version)'],
    ['Layla - Acoustic Version', 'Layla - Acoustic Version'],
    ['Video Killed the Radio Star', 'Video Killed the Radio Star'],
    ['Angel (Footsteps)', 'Angel (Footsteps)'],
    ['I Heard It Through The Grapevine - Edit', 'I Heard It Through The Grapevine'],
  ])('%s → %s', (before, after) => expect(cleanTitle(before)).toBe(after))
})

describe('duplikaty', () => {
  it('łączy remaster, singiel i inną pisownię', () => {
    const cards = [
      card(1, { artist: 'The Beatles', title: 'Come Together - Remastered 2009', year: 2009 }),
      card(2, { artist: 'Beatles', title: 'Come Together', year: 1969 }),
      card(3, { artist: 'Myslovitz', title: 'Długość dźwięku samotności' }),
      card(4, { artist: 'MYSLOVITZ', title: 'Dlugosc dzwieku samotnosci (Single Version)' }),
      card(5, { artist: 'Queen, David Bowie', title: 'Under Pressure' }),
      card(6, { artist: 'Queen', title: 'Under Pressure (feat. David Bowie) - Remastered' }),
      card(7, { artist: 'Queen', title: 'Innuendo' }),
    ]
    expect(duplicateGroups(cards).map((g) => g.map((c) => c.id))).toEqual([[id(1), id(2)], [id(3), id(4)], [id(5), id(6)]])
    expect(bestOf(cards.slice(0, 2)).id).toBe(id(2))
  })
  it('nie łączy części tego samego utworu ani tytułów spoza alfabetu łacińskiego', () => {
    const keys = ['Another Brick in the Wall, Pt. 1', 'Another Brick in the Wall, Pt. 2', 'Группа крови', '+', '-']
    expect(new Set(keys.map((title) => songKey({ artist: 'X', title }))).size).toBe(keys.length)
  })
})

describe('CSV', () => {
  const uri = `spotify:track:${id(1)}`
  it('rozpoznaje kolumny po nagłówkach w dowolnej kolejności', () => {
    const csv = `\uFEFF"Release Date","Artist Name(s)","Track Name","Track URI","ISRC","Added By"\r\n"1982-05-01","Perfect;Gość","Autobiografia, ""live""\nx","${uri}","PLA1","ola"\r\n`
    expect(parseExportify(csv).tracks).toEqual([
      { id: id(1), artist: 'Perfect, Gość', title: 'Autobiografia, "live"\nx', year: 1982, isrc: 'PLA1', adder: 'ola' },
    ])
  })
  it('zlicza pominięte pozycje', () => {
    const csv = `Track URI,Track Name,Artist Name(s),Album Release Date\nspotify:episode:${id(2)},Odcinek,Podcast,2020\nspotify:local:a:b:c:1,Plik,Ja,\n,Pusty,Nikt,\n${uri},Dobry,Ktoś,1999-01\n`
    const { tracks, skipped } = parseExportify(csv)
    expect(tracks.map((t) => t.year)).toEqual([1999])
    expect(skipped.map((s) => s.reason)).toEqual(['podcast', 'plik lokalny', 'bez ID'])
  })
  it('czyta średniki i odrzuca obcy plik', () => {
    expect(parseCsv('a;b\n1,5;"2;3"\n')).toEqual([['a', 'b'], ['1,5', '2;3']])
    expect(() => parseExportify('imię,wiek\nOla,3')).toThrow(/Track URI/)
  })
})

it('linki: przyjmuje znane postaci, wskazuje złe wiersze, usuwa powtórki', () => {
  const a = '5ghIJDpPoe3CfHMGu71E6T'
  const text = `https://open.spotify.com/track/${a}?si=abc\n\nhttps://open.spotify.com/intl-pl/track/${a}\nspotify:track:${id(1)}\nhttps://open.spotify.com/album/${a}\nhttps://example.com/track/${a}`
  expect(parseLinks(text)).toEqual({ ids: [a, id(1)], bad: [`https://open.spotify.com/album/${a}`, `https://example.com/track/${a}`] })
})

describe('deck.json', () => {
  it('zapisuje tylko uzgodnione pola i odczytuje je bez zmian', () => {
    const cards = [card(1, { isrc: 'X', originalTitle: 'Y', tags: ['święta'], addedBy: 'Ola', year: 1982, yearChecked: true })]
    const text = serializeDeck('Rock na święta', cards)
    expect(Object.keys(JSON.parse(text).cards[0])).toEqual(['id', 'artist', 'title', 'year', 'yearSource', 'yearChecked', 'addedBy', 'tags'])
    const deck = parseDeck(text)
    expect(deck.name).toBe('Rock na święta')
    expect(serializeDeck(deck.name, mergeDeck([], deck.cards).cards)).toBe(text)
  })
  it('odrzuca złe pliki po polsku', () => {
    expect(() => parseDeck('{')).toThrow(/poprawny plik/)
    expect(() => parseDeck('{"version":2,"cards":[]}')).toThrow(/wersję/)
    expect(parseDeck(`{"version":1,"cards":[{"id":"zły","title":"T"},{"id":"${id(1)}","year":"1982","yearChecked":true}]}`)).toMatchObject({
      skipped: [{ reason: 'bez ID', what: 'T' }], cards: [{ year: null, yearChecked: false }],
    })
  })
})

describe('import', () => {
  const track = (n: number, adder?: string) => ({ id: id(n), artist: 'A', title: 'T', year: 2000, adder })
  it('nie nadpisuje poprawek przy ponownym imporcie', () => {
    const edited = card(1, { title: 'Poprawiony', yearSource: 'manual' })
    const result = addTracks([edited], [track(1), track(2)], '')
    expect(result).toMatchObject({ added: 1, repeated: 1 })
    expect(result.cards[0].title).toBe('Poprawiony')
  })
  it('przywraca do gry kartę odłożoną przed zmianą, razem z jej poprawkami', () => {
    const result = addTracks([card(1, { title: 'Poprawiony', selected: false })], [track(1)], '')
    expect(result).toMatchObject({ added: 1, repeated: 0 })
    expect(result.cards).toHaveLength(1)
    expect(result.cards[0]).toMatchObject({ title: 'Poprawiony', selected: true })
  })
  it('czyści tytuły od razu i pamięta oryginalne', () => {
    const [added] = addTracks([], [{ id: id(1), artist: 'A', title: 'Utwór - 2011 Remaster', year: 2011 }], '').cards
    expect(added).toMatchObject({ title: 'Utwór', originalTitle: 'Utwór - 2011 Remaster' })
    const [loaded] = mergeDeck([added], [{ ...card(1), title: 'Inny - Single Version' }]).cards
    expect(loaded).toMatchObject({ title: 'Inny', originalTitle: 'Inny - Single Version' })
    expect(mergeDeck([added], [card(1)]).cards[0]).toMatchObject({ title: 'Utwór 1', originalTitle: undefined })
  })
  it('podpowiada osobę tylko wtedy, gdy playlistę tworzyło kilka kont', () => {
    expect(addTracks([], [track(1, 'a'), track(2, 'a')], '').cards.map((c) => c.addedBy)).toEqual(['', ''])
    expect(addTracks([], [track(1, 'a'), track(2, 'b')], '').cards.map((c) => c.addedBy)).toEqual(['a', 'b'])
    expect(addTracks([], [track(1, 'a'), track(2, 'b')], 'Ola').cards.map((c) => c.addedBy)).toEqual(['Ola', 'Ola'])
  })
  it('czyta rok z daty', () => {
    expect(['1982', '1982-05', '1982-05-01', '0000', '', undefined, '19821'].map(yearOf)).toEqual([1982, 1982, 1982, null, null, null, null])
  })
})

describe('lata z MusicBrainz', () => {
  const rec = (title: string, artist: string, date?: string, over = {}) => ({
    id: `${title}-${date}`, title, 'first-release-date': date, 'artist-credit': [{ name: artist }], ...over,
  })
  const queen = card(1, { artist: 'Queen', title: 'Bohemian Rhapsody - Remastered 2011', year: 2011, isrc: 'GBUM71029604' })
  it('po ISRC bierze najwcześniejszą datę i uznaje ją za pewną', () => {
    const found = decide(queen, [rec('Bohemian Rhapsody', 'Queen', '2024'), rec('Bohemian Rhapsody', 'Queen', '1975-11-21')], [])
    expect(found).toMatchObject({ year: 1975, sure: true })
  })
  it('wcześniejszy rok znaleziony tylko po tytule jest niepewny', () => {
    expect(decide(queen, [rec('Bohemian Rhapsody', 'Queen', '1981')], [rec('Bohemian Rhapsody', 'Queen', '1975')])).toMatchObject({ year: 1975, sure: false })
  })
  it('pomija koncerty, wideo, miksy i cudze wersje', () => {
    const other = [
      rec('Bohemian Rhapsody', 'Queen', '1970', { disambiguation: 'live, 1986-07-12: Wembley' }),
      rec('Bohemian Rhapsody', 'Queen', '1971', { video: true }),
      rec('Bohemian Rhapsody', 'Queen', '1972', { releases: [{ 'release-group': { 'secondary-types': ['DJ-mix'] } }] }),
      rec('Bohemian Rhapsody', 'Panic! at the Disco', '1973'),
      rec('Bohemian Rhapsody (demo)', 'Queen', '1974'),
    ]
    expect(decide(queen, [], other)).toMatchObject({ year: null, sure: false })
  })
  it('ISRC wskazujący na inny utwór nie daje pewności', () => {
    expect(decide(queen, [rec('Coś innego', 'Ktoś', '1960')], [])).toMatchObject({ year: 1960, sure: false })
  })
  it('buduje zapytanie z oczyszczonego tytułu', () => {
    expect(cardQuery(card(1, { artist: 'AC/DC, Gość', title: 'T.N.T. "x" (feat. Y) - Remastered', year: 2003, isrc: 'AB1' }))).toBe(
      'isrc:AB1 OR (recording:"T.N.T. \\"x\\"" AND artist:"AC/DC" AND video:false AND NOT comment:live AND firstreleasedate:[1900 TO 2003-12-31])',
    )
  })
  it('zbiorczo przyjmuje niepewne lata tylko osobno od pewnych', () => {
    const cache = (sure: boolean) => ({ [resultKey(queen)]: { key: resultKey(queen), year: 1975, sure } })
    expect([isSafeFix(queen, cache(true)), isEarlierGuess(queen, cache(true))]).toEqual([true, false])
    expect([isSafeFix(queen, cache(false)), isEarlierGuess(queen, cache(false))]).toEqual([false, true])
  })
})

describe('zapytania do MusicBrainz', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  it('pyta o wiele kart naraz, ponawia przy przeciążeniu i dobiera kolejne strony', async () => {
    vi.useFakeTimers()
    const song = (n: number) => ({ id: `r${n}`, title: `Utwór ${n}`, 'first-release-date': `${1960 + n}`, 'artist-credit': [{ name: `Wykonawca ${n}` }] })
    const calls: { offset: string; at: number }[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      const params = new URL(url).searchParams
      calls.push({ offset: params.get('offset')!, at: Date.now() })
      if (calls.length === 1) return new Response('{}', { status: 503 })
      return Response.json({ count: 3, recordings: params.get('offset') === '0' ? [song(1), song(2)] : [song(3)] })
    })
    const results = findYears([card(1), card(2), card(3), card(4)])
    await vi.runAllTimersAsync()
    expect((await results).map((r) => r.year)).toEqual([1961, 1962, 1963, null])
    expect(calls.map((c) => c.offset)).toEqual(['0', '0', '2'])
    expect(Math.min(...calls.slice(1).map((c, i) => c.at - calls[i].at))).toBeGreaterThanOrEqual(1000)
  })
})

describe('dobieranie talii', () => {
  const pool = Array.from({ length: 200 }, (_, i) =>
    card(i, { artist: `A${i % 40}`, year: 1960 + (i % 60), addedBy: ['Ola', 'Jan', 'Ewa'][i % 3], pinned: i === 7 || i === 8 }))
  it('trzyma się limitów i zachowuje przypięte', () => {
    for (let round = 0; round < 5; round++) {
      const cards = pickDeck(pool, { count: 40, perDecade: 8, perArtist: 1, perPerson: 15 })
      expect(cards).toHaveLength(40)
      expect(cards.map((c) => c.id)).toEqual(expect.arrayContaining([id(7), id(8)]))
      for (const [key, max] of [[(c: Card) => String(Math.floor(c.year! / 10)), 8], [(c: Card) => c.artist, 1], [(c: Card) => c.addedBy, 15]] as const)
        expect(Math.max(...[...Map.groupBy(cards, key).values()].map((g) => g.length))).toBeLessThanOrEqual(max)
    }
  })
  it('oddaje tyle, ile się da, i nie bierze kart bez roku ani powtórzonych piosenek', () => {
    const few = [card(1, { artist: 'Q', title: 'X' }), card(2, { artist: 'Q', title: 'X - Remastered 2011' }), card(3, { year: null }), card(4)]
    expect(pickDeck(few, { count: 10 })).toHaveLength(2)
  })
  it('wyrównuje liczbę kart na rok, choć w puli przeważa jeden rok', () => {
    // 100 kart z 2015 roku i po 5 kart z każdego z lat 1980–1999.
    const uneven = [
      ...Array.from({ length: 100 }, (_, i) => card(i, { year: 2015 })),
      ...Array.from({ length: 100 }, (_, i) => card(100 + i, { year: 1980 + (i % 20) })),
    ]
    const counts = countByYear(pickDeck(uneven, { count: 42 }))
    expect(counts.size).toBe(21)
    expect([...counts.values()].every((count) => count === 2)).toBe(true)
    // Gdy lat jest więcej niż kart, żaden rok się nie powtarza.
    expect([...countByYear(pickDeck(uneven, { count: 15 })).values()].every((count) => count === 1)).toBe(true)
  })
  it('wlicza przypięte karty do równowagi lat', () => {
    const cards = Array.from({ length: 30 }, (_, i) => card(i, { year: 1990 + (i % 3), pinned: i === 0 || i === 3 || i === 6 }))
    expect(countByYear(pickDeck(cards, { count: 9 }))).toEqual(new Map([[1990, 3], [1991, 3], [1992, 3]]))
  })
  it('nie blokuje strony przy dużej grze', () => {
    const many = Array.from({ length: 1500 }, (_, n) => card(n, { title: `Tytuł ${n} - Remastered 2011`, artist: `Zespół ${n % 500}, Gość`, year: 1950 + (n % 74) }))
    const started = performance.now()
    expect(pickDeck(many, { count: 60, perArtist: 2 })).toHaveLength(60)
    expect(pickDeck(many, { count: 1400 })).toHaveLength(1400)
    // Zapas jest duży, żeby test nie zależał od szybkości komputera.
    expect(performance.now() - started).toBeLessThan(3000)
  })
})

describe('Spotify', () => {
  it('czyta pozycje playlisty i zlicza pominięte', () => {
    const song = { type: 'track', id: id(1), name: 'T', artists: [{ name: 'A' }, { name: 'B' }], album: { release_date: '1982-01' }, external_ids: { isrc: 'plx' } }
    const { tracks, skipped } = readEntries([
      { item: song, added_by: { id: 'ola' } },
      { track: { ...song, id: id(2) } },
      { item: { type: 'episode', id: id(3), name: 'Odcinek' } },
      { is_local: true, item: { type: 'track', id: null, name: 'Plik' } },
      { item: null },
    ])
    expect(tracks).toMatchObject([{ id: id(1), artist: 'A, B', year: 1982, isrc: 'PLX', adder: 'ola' }, { id: id(2) }])
    expect(skipped.map((s) => s.reason)).toEqual(['podcast', 'plik lokalny', 'bez ID'])
  })
})

describe('stan roku', () => {
  const base = card(1, { year: 2011, isrc: 'X' })
  const cache = (year: number | null, sure: boolean) => ({ [resultKey(base)]: { key: resultKey(base), year, sure } })
  it('pokazuje różnicę i niczego sam nie zmienia', () => {
    expect(yearStatus(base, {}).kind).toBe('unchecked')
    expect(yearStatus(base, cache(1975, false)).kind).toBe('different')
    expect(yearStatus(base, cache(2011, false)).kind).toBe('same')
    expect(yearStatus(base, cache(null, false)).kind).toBe('unknown')
    expect(yearStatus({ ...base, title: 'Inny' }, cache(1975, true)).kind).toBe('unchecked')
  })
  it('zbiorczo przyjmuje tylko pewny i wcześniejszy rok', () => {
    expect(isSafeFix(base, cache(1975, true))).toBe(true)
    expect(isSafeFix(base, cache(1975, false))).toBe(false)
    expect(isSafeFix(base, cache(2013, true))).toBe(false)
  })
})
