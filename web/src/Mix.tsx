import { useMemo, useState } from 'preact/hooks'
import { Chart } from './Chart'
import { isYear, type Card } from './deck'
import { Icon } from './Icon'
import { genreOf, isRated, knownBy, mixCards, mixPool, STYLES, type StyleId } from './compose'
import { gameName, type Game } from './storage'
import { cardCount } from './text'

interface Props {
  games: Game[]
  create: (name: string, cards: Card[]) => void
  /** Czy w tej przeglądarce można udostępniać gry. */
  canShare: boolean
}

const flip = (set: Set<string>, key: string) => {
  const next = new Set(set)
  if (!next.delete(key)) next.add(key)
  return next
}

/** Składa nową grę z kart innych gier. Tytułów nie pokazuje, bo twórca też gra. */
export function Mix({ games, create, canShare }: Props) {
  const [style, setStyle] = useState<StyleId>('klasyk')
  const [size, setSize] = useState('120')
  const [from, setFrom] = useState('')
  // Pamiętam odznaczone, więc gry i gatunki, które dojdą później, są od razu zaznaczone.
  const [offGames, setOffGames] = useState(new Set<string>())
  const [offGenres, setOffGenres] = useState(new Set<string>())

  const full = games.filter((game) => game.cards.some((card) => card.selected))
  const pool = useMemo(() => mixPool(full.flatMap((game) => (offGames.has(game.id) ? [] : game.cards))), [games, offGames])
  const genres = useMemo(() => {
    const counts = new Map<string, number>()
    for (const card of pool) if (isRated(card)) counts.set(genreOf(card), (counts.get(genreOf(card)) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [pool])

  const count = /^\d+$/.test(size.trim()) ? Number(size) : 0
  const firstYear = from.trim() ? Number(from) : 0
  const badYear = firstYear !== 0 && !isYear(firstYear)
  // Podsumowanie dotyczy dokładnie tych kart, które trafią do gry.
  const picked = useMemo(
    () => (badYear ? [] : mixCards(pool.filter((card) => card.year! >= firstYear && !offGenres.has(genreOf(card))), style, count)),
    [pool, offGenres, style, count, firstYear, badYear],
  )
  const known = knownBy(picked)
  const unrated = pool.filter((card) => !isRated(card)).length

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!picked.length) return
    const { name } = STYLES[style]
    const taken = new Set(games.map(gameName))
    let number = 1
    while (taken.has(number === 1 ? name : `${name} ${number}`)) number++
    create(number === 1 ? name : `${name} ${number}`, picked)
  }

  const choices = (label: string, items: { key: string; text: string }[], off: Set<string>, setOff: (off: Set<string>) => void) => (
    <fieldset>
      <legend>{label}</legend>
      <div class="mix-choices">
        {items.map(({ key, text }) => <label class="check"><input type="checkbox" checked={!off.has(key)} onChange={() => setOff(flip(off, key))} /> {text}</label>)}
      </div>
      {off.size > 0
        ? <button type="button" class="link" onClick={() => setOff(new Set())}>Zaznacz wszystkie</button>
        : <button type="button" class="link" onClick={() => setOff(new Set(items.map(({ key }) => key)))}>Odznacz wszystkie</button>}
    </fieldset>
  )

  return (
    <main class="games">
      <div class="games-top mix-top"><h1>Złóż z moich gier</h1><a class="button round" href="#/gry" aria-label="Wróć do gier" title="Wróć do gier"><Icon name="close" /></a></div>
      <p class="lead">Powstanie nowa gra. Te, z których ją składasz, zostaną bez zmian.</p>
      <form class="mix" onSubmit={submit}>
        <div class="stack">
          <fieldset class="styles">
            <legend>Dla kogo?</legend>
            {Object.entries(STYLES).map(([key, { name, text }]) => (
              <label>
                <input type="radio" name="style" checked={key === style} onChange={() => setStyle(key as StyleId)} />
                <span><strong>{name}</strong>{text}</span>
              </label>
            ))}
          </fieldset>
          <div class="pair">
            <label class="field">Ile kart<input inputMode="numeric" maxLength={4} value={size} onInput={(event) => setSize(event.currentTarget.value)} /></label>
            <label class="field">Od roku<input inputMode="numeric" maxLength={4} value={from} placeholder="wszystkie lata" aria-invalid={badYear} onInput={(event) => setFrom(event.currentTarget.value)} /></label>
          </div>
          <details>
            <summary>Wybierz gry i gatunki</summary>
            <div class="stack">
              {choices('Z których gier', full.map((game) => ({ key: game.id, text: gameName(game) })), offGames, setOffGames)}
              {genres.length > 0 && choices('Jakie gatunki', genres.map(([genre, amount]) => ({ key: genre, text: `${genre} (${amount})` })), offGenres, setOffGenres)}
            </div>
          </details>
        </div>

        <section class="mix-result" aria-label="Co będzie w grze">
          <div class="known">
            <p><strong>{known.everyone}</strong> zna prawie każdy</p>
            <p><strong>{known.teens}</strong> znają nastolatki</p>
          </div>
          <Chart cards={picked} />
          <button class="primary big" disabled={!picked.length}>Utwórz grę{picked.length > 0 && `: ${cardCount(picked.length)}`}</button>
          <p role="status">
            {badYear ? 'Wpisz pełny rok, np. 1970.'
              : !count ? 'Wpisz, ile ma być kart.'
              : !picked.length ? 'Żadna karta nie pasuje do tych ustawień.'
              : picked.length < count ? 'Więcej kart nie pasuje do tych ustawień. Jeden wykonawca może mieć w grze najwyżej dwie.' : ''}
          </p>
          {canShare && <p class="hint">Chcecie grać bez drukowania? Włącz potem przy tej grze „Udostępnij”, bo apka widzi tylko publiczne gry.</p>}
          {unrated > 0 && <p class="hint">Bez oznaczenia, kto je zna: {cardCount(unrated)}. Do nowej gry nie wejdą, dopóki nie dodasz im tagu, np. „zna prawie każdy” albo „znają nastolatki”.</p>}
        </section>
      </form>
    </main>
  )
}
