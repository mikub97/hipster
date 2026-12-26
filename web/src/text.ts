/** Liczebnik z rzeczownikiem: plural(3, 'karta', 'karty', 'kart') → „3 karty”. */
export function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100
  const units = count % 10
  const word = count === 1 ? one : units >= 2 && units <= 4 && !(tens >= 12 && tens <= 14) ? few : many
  return `${count.toLocaleString('pl')} ${word}`
}

export const cardCount = (count: number) => plural(count, 'karta', 'karty', 'kart')
export const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
export const splitTags = (text: string) => [...new Set(text.split(',').map((tag) => tag.trim()).filter(Boolean))]
