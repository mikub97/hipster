import type { Card } from './deck'

const YEAR = '(?:19|20)\\d\\d'
const KIND = '(?:original|single|album|lp|ep|radio|mono|stereo|studio|soundtrack|video|full[- ]length|extended|short|long|main|explicit|clean|us|uk|(?:7|12)(?:"|”|″|[- ]inch))'

/** Dopiski o wydaniu, które nic nie mówią o samej piosence. Koncerty i remiksy do nich nie należą. */
const RELEASE_NOTES = [
  /(?<!\p{L})re-?mast[eé]r/iu,
  // „Single Version”, „2004 Stereo Mix”, „Mono / Single Edit”
  new RegExp(`^(?:${YEAR}\\s+)?${KIND}(?:(?:\\s*/\\s*|\\s+)${KIND})*\\s+(?:version|edit|mix|cut|recording|master)(?:\\s+${YEAR})?$`, 'i'),
  new RegExp(`^(?:${YEAR}\\s+)?(?:mono|stereo|explicit|single|original|edit|edited|album)(?:\\s+${YEAR})?$`, 'i'),
  // Sam rok to rok wznowienia. Na karcie myliłby się z rokiem piosenki.
  new RegExp(`^${YEAR}(?:\\s+(?:version|mix|edit|master|edition|re-?issue))?$`, 'i'),
  /^wersja (?:singlowa|albumowa|radiowa|oryginalna|studyjna|skrócona|rozszerzona|krótka|długa)$/i,
  /^vers(?:ão|ión) (?:original|single|[áa]lbum|r[áa]dio)$/i,
  /\bbonus track\b/i,
  /\b(?:deluxe|anniversary|expanded)\b.*\b(?:edition|version)\b/i,
  /^from\b.*(?:soundtrack|motion picture|["“”„])/i,
]
const isReleaseNote = (note: string) => RELEASE_NOTES.some((pattern) => pattern.test(note.trim()))

/** Ostatni dopisek: w nawiasie albo po myślniku. */
const SUFFIX = /\s*(?:[([]([^()[\]]*)[)\]]|\s[-–—]\s+((?:(?!\s[-–—]\s).)*))\s*$/
/** „Tytuł 2011 Remaster”, czyli dopisek bez myślnika i nawiasu. */
const BARE_REMASTER = new RegExp(`\\s+(?:${YEAR}\\s+)?(?:digital(?:ly)?\\s+)?re-?master(?:ed)?(?:\\s+version)?(?:\\s+${YEAR})?$`, 'i')

function stripSuffixes(title: string, matches: (note: string) => boolean): string {
  let rest = title.trim()
  let kept = ''
  for (;;) {
    const found = SUFFIX.exec(rest)
    if (!found || found.index === 0) break
    const note = found[1] ?? found[2] ?? ''
    // W „Live / 2011 Remaster” znika tylko druga część.
    const parts = note.split(/\s*;\s*|\s+\/\s+/)
    const good = parts.filter((part) => !matches(part))
    if (good.length === parts.length) kept = found[0] + kept
    else if (good.length) kept = found[0].replace(note, () => good.join(' / ')) + kept
    rest = rest.slice(0, found.index)
  }
  return rest.replace(BARE_REMASTER, '') + kept
}

/** Usuwa z tytułu dopiski typu „Remastered 2011” albo „Single Version”. */
export const cleanTitle = (title: string) => stripSuffixes(title, isReleaseNote)

/** Karta z wyczyszczonym tytułem. Zapamiętuje oryginalny, żeby dało się go przywrócić. */
export function withCleanTitle<T extends { title: string; originalTitle?: string }>(card: T): T {
  const title = cleanTitle(card.title)
  return title === card.title ? card : { ...card, title, originalTitle: card.originalTitle ?? card.title }
}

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
