import { useEffect, useState } from 'preact/hooks'
import { CardFace } from '../CardFace'
import { Icon } from '../Icon'
import { MOUSTACHE } from '../layout'
import { Record } from '../Record'
import { plural } from '../text'
import { Axis } from './Axis'
import type { Seat, Song, TableView } from './link'
import type { Send } from './Lobby'

export const MUSIC = { NONE: '', LOADING: 'Wczytuję utwór…', PLAYING: 'Utwór gra', PAUSED: 'Pauza', ENDED: 'Koniec utworu', FAILED: 'Muzyka nie gra. DJ to naprawia.' }

/** Karta, która odwraca się u wszystkich w tej samej chwili. */
export const Flip = ({ card }: { card: Song }) => (
  <div class="card-turn">
    <div>
      <svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="13" /><path transform="translate(50 36) scale(.27)" d={MOUSTACHE} /></svg>
      <CardFace card={card} showYear />
    </div>
  </div>
)

/** Kto gra i ile ma kart. Dotknięcie pokazuje oś tej osoby. */
function Seats({ view, shown, onShow }: { view: TableView; shown?: number; onShow: (id: number) => void }) {
  return (
    <ul class="seats">
      {view.players.map(({ id, name, cards, away }) => (
        <li key={id}>
          <button class={`${id === view.turn ? 'turn' : ''} ${away ? 'away' : ''}`} aria-pressed={shown === id} onClick={() => onShow(id)}
            aria-label={`${name}, kart: ${cards.length}${id === view.turn ? ', teraz gra' : ''}${away ? ', poza stołem' : ''}`}>
            <strong>{id === view.you ? 'Ty' : name}</strong><b>{cards.length}</b>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Board({ view, send, onInvite }: { view: TableView; send: Send; onInvite: () => void }) {
  const { players, turn, reveal, listening, round, music, isHost, you } = view
  const active = players.find(({ id }) => id === turn)!
  const mine = turn === you
  /** Miejsce wybrane na tym telefonie. Widać je od razu, a stół dowiaduje się chwilę później. */
  const [gap, setGap] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)

  // Po losowaniu i po odsłonięciu wszyscy znowu patrzą na to samo.
  useEffect(() => {
    setGap(mine && listening ? (view.gap ?? null) : null)
    setPicked(null)
    scrollTo({ top: 0 })
  }, [round, listening, turn])
  useEffect(() => {
    // Przed pierwszym dotknięciem strony przeglądarka nie pozwala na wibrację, a iPhone nie zna jej wcale.
    if (mine && !listening && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(120)
  }, [mine, listening])

  const focus = listening ? turn : (reveal?.player ?? you)
  const shown = players.find(({ id }) => id === (picked ?? focus)) ?? active
  const choosing = mine && listening && shown.id === you
  const waiting = (players.findIndex(({ id }) => id === you) - players.indexOf(active) + players.length) % players.length

  async function act(type: 'draw' | 'place') {
    setBusy(true)
    await send(type === 'draw' ? { type } : { type, gap: gap! })
    setBusy(false)
  }
  function aim(at: number) {
    setGap(at)
    send({ type: 'aim', gap: at })
  }

  return (
    <main class="board">
      <Seats view={view} shown={shown.id} onShow={setPicked} />
      <section class="status" role="status">
        {listening ? (
          <>
            {!mine && <Record paused={music !== 'PLAYING'} />}
            <h1>{mine ? 'Gdzie pasuje?' : `Zgaduje ${active.name}`}</h1>
            <p class="lead">{music === 'PLAYING' && mine ? (gap === null ? 'Posłuchaj i wskaż miejsce.' : 'Możesz jeszcze zmienić miejsce.') : MUSIC[music]}</p>
          </>
        ) : reveal ? (
          <Answer key={round} view={view} />
        ) : (
          <>
            <h1>{mine ? 'Twoja kolej' : `Kolej na: ${active.name}`}</h1>
            <p class="lead">{mine ? 'Weź kartę, a muzyka ruszy z telefonu DJ-a.' : 'Za chwilę usłyszycie utwór.'}</p>
          </>
        )}
      </section>
      <section class="axis-of">
        {!choosing && <h2>{shown.id === you ? 'Twoja oś' : `Oś: ${shown.name}`}</h2>}
        <Axis key={`${shown.id}-${choosing}-${round}-${listening}`} cards={shown.cards} gap={choosing ? gap : listening && shown.id === turn ? view.gap : null} onGap={choosing ? aim : undefined}
          reveal={!listening && reveal?.player === shown.id ? reveal : undefined} />
        {isHost && !choosing && <button class="link" onClick={onInvite}>Pokaż kod do dołączenia</button>}
        {isHost && !mine && <button class="link" onClick={() => send({ type: 'skip' })}>Pomiń kolej: {active.name}</button>}
        {isHost && shown.away && shown.id !== you && <button class="link" onClick={() => send({ type: 'remove', id: shown.id })}>Zabierz od stołu: {shown.name}</button>}
      </section>
      <div class="bar">
        {music !== 'NONE' && (isHost || mine || reveal?.player === you) && <Controls view={view} send={send} />}
        {mine && !listening && <button class="primary big" disabled={busy} onClick={() => act('draw')}>{reveal ? 'Twoja kolej: weź kartę' : 'Weź kartę'}</button>}
        {mine && listening && (choosing
          ? <button class="primary big" disabled={busy || gap === null} onClick={() => act('place')}>Tu kładę</button>
          : <button class="primary big" onClick={() => setPicked(null)}>Wróć do swojej osi</button>)}
        {!mine && <p class="next">{active.away ? `${active.name}: poza stołem` : listening ? 'Czekamy na decyzję' : `Teraz ${active.name}`}<span class="hint">{waiting === 1 ? 'Ty zaraz potem' : `Ty za ${plural(waiting, 'kolejkę', 'kolejki', 'kolejek')}`}</span></p>}
      </div>
    </main>
  )
}

function Answer({ view }: { view: TableView }) {
  const { player, fits, card } = view.reveal!
  const name = view.players.find(({ id }) => id === player)?.name
  return (
    <>
      <Flip card={card} />
      <h1 class="verdict">{fits ? (player === view.you ? 'Trafione!' : `${name}: trafione!`) : player === view.you ? 'Pudło!' : `${name}: pudło!`}</h1>
    </>
  )
}

/** Bez onlyPause jest też „Od początku”. W grze na czas nie miałoby sensu. */
export function Controls({ view, send, onlyPause }: { view: TableView; send: Send; onlyPause?: boolean }) {
  const playing = view.music === 'PLAYING'
  const stuck = view.music === 'LOADING' || view.music === 'FAILED'
  return (
    <span class="music">
      <button class="round" disabled={stuck} aria-label={playing ? 'Pauza' : 'Graj'} onClick={() => send({ type: 'toggle' })}><Icon name={playing ? 'pause' : 'play'} /></button>
      {!onlyPause && <button class="round" disabled={stuck} aria-label="Od początku" onClick={() => send({ type: 'restart' })}><Icon name="undo" /></button>}
    </span>
  )
}

/** Koniec partii: ostatnia karta, zwycięzca i osie wszystkich do obejrzenia. */
export function Results({ view, send }: { view: TableView; send: Send }) {
  const { players, winners, you, reveal, isHost } = view
  const best = players.filter(({ id }) => winners.includes(id))
  const [picked, setPicked] = useState<number>()
  const shown: Seat | undefined = players.find(({ id }) => id === (picked ?? best[0]?.id))
  useEffect(() => scrollTo({ top: 0 }), [])
  return (
    <main class="board">
      <Seats view={view} shown={shown?.id} onShow={setPicked} />
      <section class="status" role="status">
        {reveal && <Flip card={reveal.card} />}
        <h1 class="verdict">{best.length > 1 ? `Remis: ${best.map(({ name }) => name).join(', ')}` : best[0]?.id === you ? 'Wygrywasz!' : `Wygrywa ${best[0]?.name ?? 'nikt'}!`}</h1>
        {view.left === 0 && <p class="lead">Karty się skończyły.</p>}
      </section>
      {shown && (
        <section class="axis-of">
          <h2>{shown.id === you ? 'Twoja oś' : `Oś: ${shown.name}`}</h2>
          <Axis key={shown.id} cards={shown.cards} reveal={reveal?.player === shown.id ? reveal : undefined} />
        </section>
      )}
      <div class="bar">
        {isHost ? <button class="primary big" onClick={() => send({ type: 'again' })}>Jeszcze jedna partia</button> : <p class="next">DJ może zacząć następną partię</p>}
      </div>
    </main>
  )
}
