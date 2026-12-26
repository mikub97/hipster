import { useEffect, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import type { Card } from './deck'

/** Usuwanie karty na stałe. Zamiast pytać o zgodę, przez chwilę pokazuje, co zniknęło, i pozwala to przywrócić. */
export function useRemoval(cards: Card[], update: UpdateCards) {
  const [last, setLast] = useState<{ card: Card; index: number } | null>(null)
  useEffect(() => {
    if (!last) return
    const timer = setTimeout(() => setLast(null), 10_000)
    return () => clearTimeout(timer)
  }, [last])

  function remove(card: Card) {
    setLast({ card, index: cards.findIndex(({ id }) => id === card.id) })
    update((list) => list.filter(({ id }) => id !== card.id), 'usunięcie karty')
  }
  function restore({ card, index }: { card: Card; index: number }) {
    setLast(null)
    update((list) => (list.some(({ id }) => id === card.id) ? list : list.toSpliced(index, 0, card)), 'przywrócenie karty')
  }

  // Karta mogła już wrócić przez „Cofnij” na górze strony.
  const gone = last && !cards.some(({ id }) => id === last.card.id)
  const notice = gone && (
    <div class="toast" role="status">
      <span>Usunięto na stałe: <strong>{last.card.title || last.card.id}</strong></span>
      <button class="small" onClick={() => restore(last)}>Przywróć</button>
    </div>
  )
  return { remove, notice }
}
