const LINK = /^(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})(?:[/?#].*)?$/
const URI = /^spotify:track:([A-Za-z0-9]{22})$/

/** Linki do utworów, po jednym w wierszu. */
export function parseLinks(text: string): { ids: string[]; bad: string[] } {
  const ids = new Set<string>()
  const bad: string[] = []
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const id = (LINK.exec(line) ?? URI.exec(line))?.[1]
    id ? ids.add(id) : bad.push(line)
  }
  return { ids: [...ids], bad }
}
