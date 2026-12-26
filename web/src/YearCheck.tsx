import { useRef, useState } from 'preact/hooks'
import type { UpdateCards } from './App'
import type { Card } from './deck'
import { BATCH, BusyError, findYears, resultKey } from './musicbrainz'
import { cardCount, message } from './text'
import { acceptYear, confirmYear, isEarlierGuess, isSafeFix, yearStatus, type YearCache } from './years'

interface Props {
  cards: Card[]
  years: YearCache
  setYears: (change: (years: YearCache) => YearCache) => void
  update: UpdateCards
}

/** Szacunek na start. W trakcie zastępuje go zmierzony czas, bo MusicBrainz bywa przeciążony. */
const SECONDS_PER_CARD = 0.5

export function YearCheck({ cards, years, setYears, update }: Props) {
  const [progress, setProgress] = useState<{ done: number; all: number; secondsPerCard?: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)

  const count = (kind: string) => cards.filter((card) => yearStatus(card, years).kind === kind).length
  // Losowanie korzysta z całej listy, więc sprawdzam wszystkie karty, zaczynając od tych w talii.
  const waiting = cards.filter((card) => yearStatus(card, years).kind === 'unchecked').sort((a, b) => Number(b.selected) - Number(a.selected))
  const outside = waiting.filter((card) => !card.selected).length
  const same = count('same')
  const different = count('different')
  const unknown = count('unknown')
  const safe = cards.filter((card) => isSafeFix(card, years)).length
  const guesses = cards.filter((card) => isEarlierGuess(card, years)).length

  async function check() {
    const controller = new AbortController()
    abort.current = controller
    const options = { signal: controller.signal, onBusy: setBusy }
    const started = Date.now()
    let done = 0
    let failures = 0
    setError('')
    setProgress({ done, all: waiting.length })
    try {
      for (let start = 0; start < waiting.length; start += BATCH) {
        const batch = waiting.slice(start, start + BATCH)
        try {
          const results = new Map((await findYears(batch, options)).map((result) => [result.key, result]))
          failures = 0
          setYears((all) => ({ ...all, ...Object.fromEntries(results) }))
          // Pewne dopasowanie i ten sam rok: nie ma czego poprawiać.
          update((list) => list.map((card) => {
            const result = results.get(resultKey(card))
            return !card.yearChecked && result?.sure && result.year === card.year ? confirmYear(card) : card
          }))
        } catch (reason) {
          // Jeden błąd nie zatrzymuje reszty, ale przerwanie i przeciążony serwer już tak.
          if (controller.signal.aborted || reason instanceof BusyError || ++failures === 3) throw reason
        }
        done += batch.length
        setProgress({ done, all: waiting.length, secondsPerCard: (Date.now() - started) / 1000 / done })
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(`${message(reason)} Dotychczasowe wyniki są zapisane. Kliknij „Sprawdź lata” później, żeby dokończyć.`)
    }
    setBusy(false)
    setProgress(null)
  }

  const apply = (filter: (card: Card) => boolean, change: (card: Card) => Card, label: string) =>
    update((list) => list.map((card) => (filter(card) ? change(card) : card)), label)

  const minutes = Math.ceil(((progress ? progress.all - progress.done : waiting.length) * (progress?.secondsPerCard ?? SECONDS_PER_CARD)) / 60)

  return (
    <section>
      <h2>Sprawdź lata</h2>
      <p>Spotify podaje datę konkretnego wydania, więc remastery i składanki mają zły rok. Tu szukam najwcześniejszego wydania w MusicBrainz.</p>

      {progress ? (
        <>
          <progress max={progress.all} value={progress.done} aria-label="Postęp sprawdzania" />
          <div class="actions">
            <span role="status">{progress.done} z {progress.all}, jeszcze około {minutes} min</span>
            <button onClick={() => abort.current?.abort()}>Przerwij</button>
          </div>
          {busy && <p class="hint" role="status">MusicBrainz jest przeciążony, ponawiam zapytanie…</p>}
          <p class="hint">Nie zamykaj tej strony i nie wygaszaj ekranu. Po przerwaniu dokończysz od tego samego miejsca.</p>
        </>
      ) : (
        <div class="actions">
          <button class="primary" disabled={!waiting.length} onClick={check}>
            {waiting.length ? `Sprawdź lata (${cardCount(waiting.length)}, około ${minutes} min)` : 'Sprawdź lata'}
          </button>
          {outside > 0 && outside < waiting.length && <span class="hint">Najpierw {waiting.length - outside} z talii, potem {outside} spoza niej.</span>}
          {!waiting.length && <span class="hint">Nie ma już czego szukać w MusicBrainz.</span>}
        </div>
      )}
      {error && <p class="alert" role="alert">{error}</p>}

      {(different > 0 || same > 0 || unknown > 0) && (
        <ul class="results">
          {different > 0 && (
            <li>
              <span><strong>{different}</strong> z innym rokiem. Wybierz właściwy w tabeli.</span>
              {safe > 0 && (
                <button onClick={() => apply((card) => isSafeFix(card, years), (card) => acceptYear(card, years[resultKey(card)]), 'przyjęcie lat')}>
                  Przyjmij pewne ({safe})
                </button>
              )}
              {guesses > 0 && (
                <button onClick={() => apply((card) => isEarlierGuess(card, years), (card) => acceptYear(card, years[resultKey(card)]), 'przyjęcie niepewnych lat')}>
                  Przyjmij niepewne ({guesses})
                </button>
              )}
            </li>
          )}
          {same > 0 && (
            <li>
              <span><strong>{same}</strong> z tym samym rokiem, ale dopasowane tylko po tytule.</span>
              <button onClick={() => apply((card) => yearStatus(card, years).kind === 'same', confirmYear, 'potwierdzenie lat')}>Potwierdź</button>
            </li>
          )}
          {unknown > 0 && <li><span><strong>{unknown}</strong> bez wyniku. Sprawdź te lata samodzielnie.</span></li>}
        </ul>
      )}
      {(safe > 0 || guesses > 0) && (
        <p class="hint">
          W obu przypadkach rok jest wcześniejszy niż w Spotify. „Pewny” ma ten sam kod nagrania (ISRC), wykonawcę i tytuł. „Niepewny” pasuje tylko po wykonawcy i tytule, więc bywa jeszcze za późny.
        </p>
      )}
    </section>
  )
}
