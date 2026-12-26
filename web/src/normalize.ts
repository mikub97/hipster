import type { Card } from './deck'

/** Dopiski o wydaniu, które nic nie mówią o samej piosence. Koncerty i remiksy do nich nie należą. */
function isReleaseNote(note: string): boolean {
  const n = note.trim()
  return (
    /\bre-?master/i.test(n) ||
    /^(\d{4}\s+)?(original\s+)?(single|album|lp|radio|mono|stereo|original)(\s*\/\s*(single|album|lp|mono|stereo))?\s+(version|edit|mix|cut)(\s+\d{4})?$/i.test(n) ||
    /^(\d{4}\s+)?(mono|stereo)(\s+\d{4})?$/i.test(n) ||
    /^\d{4}\s+(version|mix)$/i.test(n) ||
    /^(edit|short version|bonus track|wersja (singlowa|albumowa|radiowa|oryginalna))$/i.test(n) ||
    /\b(deluxe|anniversary|expanded)\b.*\b(edition|version)\b/i.test(n) ||
    /^from\b.*(soundtrack|motion picture|["“”„])/i.test(n)
  )
}

const SUFFIX = /\s*(?:[([]([^()[\]]*)[)\]]|\s[-–—]\s+((?:(?!\s[-–—]\s).)*))\s*$/

function stripSuffixes(title: string, matches: (note: string) => boolean): string {
  let rest = title.trim()
  for (;;) {
    const found = SUFFIX.exec(rest)
    if (!found || found.index === 0 || !matches(found[1] ?? found[2] ?? '')) return rest
    rest = rest.slice(0, found.index).trim()
  }
}

/** Usuwa z tytułu dopiski typu „Remastered 2011” albo „Single Version”. */
export const cleanTitle = (title: string) => stripSuffixes(title, isReleaseNote)

export const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/&/g, ' and ')
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const isGuestOrLive = (note: string) => /^(feat|ft|featuring|with|live|na żywo|ao vivo|en vivo)\b/i.test(note.trim())

export function titleKey(title: string): string {
  const base = stripSuffixes(title, (note) => isReleaseNote(note) || isGuestOrLive(note)).replace(/\s(feat|ft)\.?\s.*$/i, '')
  return fold(base) || title.trim().toLowerCase()
}

/** Pierwszy wykonawca, bez gości i bez „The”. */
export function mainArtist(artist: string): string {
  return artist.split(/\s*[,;]\s*|\s+(?:feat|ft|featuring)\.?\s+/i)[0].trim()
}

export const artistKey = (artist: string) => fold(mainArtist(artist)).replace(/^the /, '') || artist.trim().toLowerCase()

export const songKey = (card: { artist: string; title: string }) => `${artistKey(card.artist)}|${titleKey(card.title)}`

/** Grupy kart z tą samą piosenką, choć ID utworów są różne. */
export function duplicateGroups(cards: Card[]): Card[][] {
  return [...Map.groupBy(cards, songKey).values()].filter((group) => group.length > 1)
}

/** Która karta z grupy zostaje: przypięta, potem ze sprawdzonym rokiem, potem najstarsza. */
export function bestOf(group: Card[]): Card {
  const rank = (c: Card) => (c.pinned ? 0 : 1e6) + (c.yearChecked ? 0 : 1e5) + (c.year ?? 9999)
  return group.reduce((best, card) => (rank(card) < rank(best) ? card : best))
}
