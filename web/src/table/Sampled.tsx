import type { Ref } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../Icon'
import { Record } from '../Record'
import { plural } from '../text'
import { Controls, Flip } from './Board'
import type { Guess, Hints, Quiz, TableView } from './link'
import type { Send } from './Lobby'
import { Accepted, Clock, Count, Onward, Ready, Scores, standstill, useElapsed } from './Quiz'

/** Tyle jest na odpowiedź, dopóki nikt nie skończył. */
const FULL = 60_000
/** Od tylu liter są podpowiedzi. */
const LETTERS = 2
const MOST = 4
/** Tyle punktów jest za wszystko dobrze, bez premii za czas. */
const PERFECT = 8
const FIRST_YEAR = 1979
/** Tu stoi suwak, zanim ktoś wybierze rok. */
const MIDDLE_YEAR = 2000

const isEmpty = ({ artist, album, year }: Guess) => !artist.trim() && !album.trim() && year === undefined

/** Ta sama zasada co w apce: bez wielkości liter, znaków diakrytycznych, kropek i „The”. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/ł/g, 'l').replace(/&/g, ' and ').replace(/\$/g, 's').replace(/\p{M}/gu, '').replace(/^\s*the\s+/, '').replace(/[^\p{L}\p{N}]/gu, '')

/** Najpierw nazwy, które tak się zaczynają, potem te, w których tak zaczyna się któreś słowo, a na końcu reszta. */
function matching(names: string[], typed: string): string[] {
  const text = plain(typed)
  if (text.length < LETTERS) return []
  const rank = (name: string) => (plain(name).startsWith(text) ? 0 : name.split(/\s+/).some((word) => plain(word).startsWith(text)) ? 1 : plain(name).includes(text) ? 2 : 3)
  return names.map((name) => ({ name, rank: rank(name) })).filter(({ rank }) => rank < 3).sort((one, other) => one.rank - other.rank).slice(0, MOST).map(({ name }) => name)
}

/** Pobiera podpowiedzi, a gdy się nie uda, próbuje dalej. Bez nich też można grać, tylko trzeba wpisać całą nazwę. */
function useHints(load: () => Promise<Hints>): Hints {
  const [hints, setHints] = useState<Hints>({ artists: [], albums: [] })
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let gone = false
    const ask = () => load().then((loaded) => gone || setHints(loaded), () => { if (!gone) timer = setTimeout(ask, 2_000) })
    ask()
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [])
  return hints
}

/** „Who sampled?”: gra oryginał, a wszyscy zgadują hiphopowy utwór, który wziął z niego sampel. */
export function Sampled({ view, at, send, hints, onInvite }: { view: TableView; at: number; send: Send; hints: () => Promise<Hints>; onInvite: () => void }) {
  const quiz = view.quiz!
  const names = useHints(hints)
  useEffect(() => scrollTo({ top: 0 }), [view.round, !quiz.card])
  return (
    <main class="board">
      <Scores view={view} />
      {quiz.card ? (
        <>
          <Answer key={view.round} view={view} send={send} />
          {view.isHost && <p><button class="link" onClick={onInvite}>Pokaż kod do dołączenia</button></p>}
          <div class="bar">
            {view.isHost && <Controls view={view} send={send} onlyPause />}
            <Onward view={view} at={at} send={send} />
          </div>
        </>
      ) : quiz.started ? (
        <Question key={view.round} view={view} at={at} send={send} names={names} />
      ) : (
        <>
          <Ready view={view} />
          <div class="bar"><p class="next">{standstill(view)}</p></div>
        </>
      )}
    </main>
  )
}

function Question({ view, at, send, names }: { view: TableView; at: number; send: Send; names: Hints }) {
  const quiz = view.quiz!
  const [typed, setTyped] = useState<Guess>(quiz.guess ?? { artist: '', album: '' })
  const [busy, setBusy] = useState(false)
  const sent = useRef<Guess | null>(typed)
  const [failures, setFailures] = useState(0)
  const album = useRef<HTMLInputElement>(null)
  const done = busy || quiz.answered.includes(view.you!)
  const still = standstill(view)

  // Stół na bieżąco wie, co jest wpisane. Liczy się to, gdy skończy się czas, i wraca po odświeżeniu strony.
  // Podczas pauzy stół niczego nie przyjmuje, więc po niej wysyłam wszystko od nowa, a po zerwanym połączeniu próbuję jeszcze raz.
  useEffect(() => {
    if (!quiz.running) sent.current = null
    if (done || !quiz.taking || !quiz.running || typed === sent.current) return
    const timer = setTimeout(async () => {
      if (await send({ type: 'guess', round: view.round, done: false, ...typed })) sent.current = typed
      else setFailures(failures + 1)
    }, failures ? 1_000 : 300)
    return () => clearTimeout(timer)
  }, [typed, quiz.running, failures])

  const hurry = quiz.limit < FULL && !done && quiz.taking
  useEffect(() => {
    if (hurry && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(120)
  }, [hurry])

  async function finish() {
    setBusy(true)
    await send({ type: 'guess', round: view.round, done: true, ...typed })
    setBusy(false)
  }

  return (
    <>
      <section class="status" role="status">
        {/* W miejscu numeru utworu, żeby pola nie przesunęły się pod palcem. */}
        {hurry ? <p class="count">Ktoś już skończył, pospiesz się!</p> : <Count view={view} />}
        <h1>Kto to samplował?</h1>
      </section>
      <Timer quiz={quiz} at={at} hurry={hurry} />
      {!quiz.taking || done ? (
        <section class="status">
          <Record paused={view.music !== 'PLAYING'} />
          {quiz.taking && <p class="lead">{isEmpty(typed) ? 'Tym razem bez odpowiedzi.' : [typed.artist.trim(), typed.album.trim() && `„${typed.album.trim()}”`, typed.year].filter(Boolean).join(', ')}</p>}
        </section>
      ) : (
        <form class="guess" onSubmit={(event) => event.preventDefault()}>
          <Pick label="Wykonawca" worth="3 pkt" value={typed.artist} names={names.artists} onChange={(artist) => setTyped({ ...typed, artist })} onNext={() => album.current?.focus()} />
          <Pick label="Album" worth="2 pkt" value={typed.album} names={names.albums} field={album} onChange={(album) => setTyped({ ...typed, album })} onNext={() => album.current?.blur()} />
          <Year value={typed.year} onChange={(year) => setTyped({ ...typed, year })} />
        </form>
      )}
      <div class="bar">
        {view.isHost && <Controls view={view} send={send} />}
        {done ? <Accepted /> : still ? <p class="next">{still}</p> : <button class="primary big" onClick={finish}>{isEmpty(typed) ? 'Nie wiem' : 'Gotowe'}</button>}
      </div>
    </>
  )
}

/** Zegar zostaje na górze, gdy strona przewija się przy klawiaturze. */
function Timer({ quiz, at, hurry }: { quiz: Quiz; at: number; hurry: boolean }) {
  const passed = quiz.elapsed + useElapsed(at, quiz.running)
  return (
    <div class="timer">
      <Clock quiz={quiz} at={at} />
      <b class={hurry ? 'hurry' : ''}>{Math.max(0, Math.ceil((quiz.limit - passed) / 1000))} s</b>
    </div>
  )
}

/** Pole z podpowiedziami. Nie trzeba niczego z nich wybierać. */
function Pick({ label, worth, value, names, field, onChange, onNext }: { label: string; worth: string; value: string; names: string[]; field?: Ref<HTMLInputElement>; onChange: (text: string) => void; onNext: () => void }) {
  const [open, setOpen] = useState(false)
  const matches = open ? matching(names, value) : []
  // Gdy całość jest już wpisana, lista tylko zasłaniałaby to, co jest niżej.
  const found = matches.length === 1 && plain(matches[0]) === plain(value) ? [] : matches
  const next = () => {
    setOpen(false)
    onNext()
  }
  return (
    <div class="pick" onFocusOut={(event) => event.currentTarget.contains(event.relatedTarget as Node | null) || setOpen(false)}>
      <label class="field">
        <span>{label} <span class="hint">{worth}</span></span>
        <input ref={field} type="text" value={value} maxLength={80} autocomplete="off" autocorrect="off" spellcheck={false} enterkeyhint="next"
          onFocus={(event) => {
            // Klawiatura wysuwa się przez chwilę, a dopiero potem wiadomo, ile zostało miejsca.
            const box = event.currentTarget.closest('.pick')!
            setTimeout(() => box.contains(document.activeElement) && box.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300)
          }}
          onInput={(event) => {
            onChange(event.currentTarget.value)
            setOpen(true)
          }}
          onKeyDown={(event) => event.key === 'Enter' && next()} />
      </label>
      {found.length > 0 && (
        <ul class="found">
          {found.map((name) => (
            <li key={name}>
              {/* Bez preventDefault pole traci zaznaczenie i lista znika, zanim zadziała dotknięcie. */}
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => {
                onChange(name)
                next()
              }}>{name}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Year({ value, onChange }: { value?: number; onChange: (year: number) => void }) {
  const last = new Date().getFullYear()
  const step = (by: number) => onChange(value === undefined ? MIDDLE_YEAR : Math.min(last, Math.max(FIRST_YEAR, value + by)))
  // Samo dotknięcie suwaka też wybiera rok, na którym stoi.
  const take = (event: { currentTarget: HTMLInputElement }) => onChange(Number(event.currentTarget.value))
  return (
    <div class="year">
      <span>Rok albumu <span class="hint">do 3 pkt</span></span>
      <div>
        <button type="button" class="round" aria-label="Rok wcześniej" onClick={() => step(-1)}><Icon name="minus" /></button>
        <output>{value ?? '?'}</output>
        <button type="button" class="round" aria-label="Rok później" onClick={() => step(1)}><Icon name="plus" /></button>
      </div>
      <input type="range" class={value === undefined ? 'unset' : ''} min={FIRST_YEAR} max={last} value={value ?? MIDDLE_YEAR} aria-label="Rok albumu" aria-valuetext={value === undefined ? 'nie wybrano' : String(value)} onInput={take} onClick={take} />
    </div>
  )
}

function Answer({ view, send }: { view: TableView; send: Send }) {
  const { card, album, original, results, taking, dropped } = view.quiz!
  const mine = results!.find(({ player }) => player === view.you)
  const name = (id: number) => (id === view.you ? 'Ty' : view.players.find((player) => player.id === id)?.name)
  return (
    <>
      <section class="status" role="status">
        <Flip card={card!} />
        <div class="verdict">
          <p class="lead">Album „{album}”</p>
          <h1>{!taking ? 'Oto odpowiedź' : !mine?.guess ? 'Bez odpowiedzi' : mine.points >= PERFECT ? `Bezbłędnie! +${mine.points}` : mine.points ? `+${plural(mine.points, 'punkt', 'punkty', 'punktów')}` : 'Pudło!'}</h1>
          <p>Sampel: {original!.artist}, „{original!.title}”, {original!.year}</p>
        </div>
        {/* Nad wynikami, żeby DJ widział go bez przewijania: par nikt wcześniej nie sprawdził ze słuchu. */}
        {view.isHost && (
          <p class="actions">
            {dropped && <span>Ta para już nie wróci.</span>}
            <button class="link" onClick={() => send({ type: dropped ? 'keep' : 'drop', round: view.round })}>{dropped ? 'Cofnij' : 'Wyrzuć tę parę'}</button>
          </p>
        )}
      </section>
      <ul class="queue ranking guesses">
        {[...results!].sort((one, other) => other.points - one.points).filter(({ player }) => name(player)).map(({ player, guess, hits, points }) => (
          <li key={player}>
            <span class="who">
              <strong>{name(player)}</strong>
              {guess && hits ? (
                <span class="parts">
                  <Part text={guess.artist} points={hits.artist} />
                  <Part text={guess.album} points={hits.album} />
                  <Part text={guess.year && String(guess.year)} points={hits.year} />
                  <Part text={hits.first && 'najszybciej'} points={hits.first} />
                </span>
              ) : <span class="hint">bez odpowiedzi</span>}
            </span>
            <span class="score">{points ? `+${points}` : '0'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Jedna część odpowiedzi i punkty za nią. Zła jest przekreślona, a pustej nie widać. */
const Part = ({ text, points }: { text?: string | 0; points: number }) => (text ? <span class={points ? '' : 'miss'}>{text}{points > 0 && <b> +{points}</b>}</span> : null)
