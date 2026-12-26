import { useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import type { Card } from './deck'
import { countByYear, pickDeck } from './pick'
import { cardCount } from './text'

const number = (text: string) => (Number.parseInt(text, 10) > 0 ? Number.parseInt(text, 10) : undefined)

export function Picker({ cards, update }: { cards: Card[]; update: UpdateCards }) {
  const [form, setForm] = useState({ count: '60', perDecade: '', perArtist: '2', perPerson: '' })
  const [result, setResult] = useState('')
  const pinned = cards.filter((card) => card.pinned).length
  const withoutYear = cards.filter((card) => card.year === null && !card.pinned).length
  const unchecked = cards.filter((card) => card.year !== null && !card.yearChecked).length
  const count = number(form.count)

  function pick(event: Event) {
    event.preventDefault()
    if (!count) return
    const picked = pickDeck(cards, { count, perDecade: number(form.perDecade), perArtist: number(form.perArtist), perPerson: number(form.perPerson) })
    const ids = new Set(picked.map((card) => card.id))
    update((list) => list.map((card) => ({ ...card, selected: ids.has(card.id) })), 'dobranie talii')

    const perYear = [...countByYear(picked).values()]
    const [least, most] = [Math.min(...perYear), Math.max(...perYear)]
    const parts = [picked.length < count ? `Udało się dobrać tylko ${picked.length} z ${count}: zwiększ limity albo dodaj utwory.` : `W talii: ${cardCount(picked.length)}.`]
    if (perYear.length) parts.push(`Różnych lat: ${perYear.length}, na każdy przypada ${least === most ? cardCount(least) : `od ${least} do ${most} kart`}.`)
    setResult(parts.join(' '))
  }

  const field = (key: keyof typeof form, label: string, placeholder = 'bez limitu') => (
    <label class="field">
      {label}
      <input inputMode="numeric" value={form[key]} placeholder={placeholder} onInput={(event) => setForm({ ...form, [key]: event.currentTarget.value })} />
    </label>
  )

  return (
    <section>
      <h2>Dobierz talię</h2>
      <p>Losuję karty z całej listy tak, żeby na każdy rok przypadało ich mniej więcej tyle samo. Przypięte zostają w talii.</p>
      {unchecked > 0 && <p class="warning">Niesprawdzony rok: {cardCount(unchecked)}. Najpierw sprawdź lata, bo od nich zależy wyrównanie.</p>}
      <form onSubmit={pick}>
        <div class="fields">
          {field('count', 'Liczba kart', '')}
          {field('perDecade', 'Najwięcej na dekadę')}
          {field('perArtist', 'Najwięcej na wykonawcę')}
          {field('perPerson', 'Najwięcej na osobę')}
        </div>
        <div class="actions">
          <button class="primary" disabled={!count}>Losuj</button>
          <span class="hint">Na liście: {cards.length} · przypięte: {pinned}{withoutYear > 0 && ` · bez roku, więc poza losowaniem: ${withoutYear}`}</span>
        </div>
      </form>
      <p role="status">{result}</p>
    </section>
  )
}
