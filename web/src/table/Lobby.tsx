import { useState } from 'preact/hooks'
import { Head } from '../Head'
import { Icon } from '../Icon'
import { cardCount, plural } from '../text'
import { rememberedName, type Move, type Seat, type TableView } from './link'
import { Qr } from './Qr'

export type Send = (move: Move) => Promise<boolean>

/** Pierwszy ekran każdego gracza, także DJ-a. */
export function Join({ isHost, send }: { isHost: boolean; send: Send }) {
  const [name, setName] = useState(rememberedName)
  const [busy, setBusy] = useState(false)
  async function join(event: Event) {
    event.preventDefault()
    setBusy(true)
    await send({ type: 'join', name: name.trim() })
    setBusy(false)
  }
  return (
    <main class="join">
      <Head />
      <form class="stack" onSubmit={join}>
        <h1>{isHost ? 'Jesteś DJ-em' : 'Siadasz do gry'}</h1>
        <p class="lead">{isHost ? 'Muzyka poleci z tego telefonu, a Ty grasz jak wszyscy.' : 'Muzyka poleci z telefonu DJ-a, a Ty grasz tutaj.'}</p>
        <label class="field">
          Twoje imię
          <input value={name} maxLength={16} autocomplete="off" enterkeyhint="done" onInput={(event) => setName(event.currentTarget.value)} />
        </label>
        <button class="primary big" disabled={busy || !name.trim()}>{isHost ? 'Przygotuj stół' : 'Dosiadam się'}</button>
      </form>
    </main>
  )
}

/** Poczekalnia: DJ pokazuje kod i ustala kolejkę, a reszta widzi, kto już jest. */
export function Lobby({ view, send, onSetup }: { view: TableView; send: Send; onSetup: () => void }) {
  const others = view.players.length - 1
  const { game, goal, mode } = view
  const axis = mode === 'AXIS'
  const name = mode === 'SAMPLED' ? '„Who sampled?”' : '„Jaka to melodia?”'
  const ready = mode === 'SAMPLED' || game
  const what = axis ? `${game?.name}, do ${goal} kart` : `${name}, ${plural(view.rounds, 'utwór', 'utwory', 'utworów')}`
  const playing = !ready ? '' : axis ? `Gracie w „${game!.name}” do ${goal} kart. ` : `Gracie w ${name}${mode === 'MELODY' ? `, utwory z gry „${game!.name}”` : ''}. `
  // Połowa kart zwykle odpada, więc tyle ich trzeba, żeby ktoś zdążył wygrać.
  const short = game && axis && goal > 5 && game.count < view.players.length * goal * 1.5
  return (
    <main class="lobby">
      {view.isHost ? (
        <Invite link={view.invite} />
      ) : (
        <section class="waiting">
          <Head />
          <h1>Jesteś przy stole</h1>
          <p class="lead">{playing}DJ zacznie, gdy wszyscy się dosiądą.</p>
        </section>
      )}
      <section class="stack">
        <h2>{others ? `Przy stole: ${view.players.length}` : 'Na razie nikogo więcej'}</h2>
        <ol class="queue">
          {view.players.map((player, index) => <Row key={player.id} {...{ player, view, send }} place={index} />)}
        </ol>
        {view.isHost && others > 0 && axis && <p class="hint">Gracie w tej kolejności. Strzałkami możesz ją zmienić.</p>}
        {!view.isHost && <button class="link" onClick={() => send({ type: 'remove', id: view.you! })}>Odejdź od stołu</button>}
      </section>
      {view.isHost && ready && (
        <section class="stack">
          <h2>{what}</h2>
          {mode === 'MELODY' && <p class="hint">Utwory z gry „{game!.name}”.</p>}
          {short && <p class="hint">W tej grze jest {cardCount(game!.count)}, a przy stole {plural(view.players.length, 'osoba', 'osoby', 'osób')}. Kart może zabraknąć, więc lepiej zagrajcie do 5.</p>}
          <button class="link" onClick={onSetup}>{axis ? 'Zmień grę lub liczbę kart' : 'Zmień grę lub liczbę utworów'}</button>
        </section>
      )}
      {view.isHost && (
        <div class="bar"><button class="primary big" onClick={() => send({ type: 'start' })}>Zaczynamy ({plural(view.players.length, 'osoba', 'osoby', 'osób')})</button></div>
      )}
    </main>
  )
}

function Row({ player, place, view, send }: { player: Seat; place: number; view: TableView; send: Send }) {
  const { id, name } = player
  const role = [player.isHost && 'DJ', id === view.you && 'to Ty', player.away && 'poza stołem'].filter(Boolean).join(', ')
  return (
    <li class={player.away ? 'away' : ''}>
      <span class="place">{place + 1}</span>
      <span class="who"><strong>{name}</strong>{role && <span class="hint">{role}</span>}</span>
      {view.isHost && view.players.length > 1 && (
        <span class="order">
          {/* W grze na punkty wszyscy odpowiadają naraz, więc nie ma kolejki. */}
          {view.mode === 'AXIS' && (
            <>
              <button class="round up" disabled={place === 0} aria-label={`${name}: wcześniej w kolejce`} onClick={() => send({ type: 'earlier', id })}><Icon name="next" /></button>
              <button class="round down" disabled={place === view.players.length - 1} aria-label={`${name}: później w kolejce`} onClick={() => send({ type: 'later', id })}><Icon name="next" /></button>
            </>
          )}
          <button class="round" disabled={player.isHost} aria-label={`${name}: zabierz od stołu`} onClick={() => send({ type: 'remove', id })}><Icon name="close" /></button>
        </span>
      )}
    </li>
  )
}

/** Kod QR dla graczy. */
export function Invite({ link }: { link?: string }) {
  // Apka przechwytuje ten adres i otwiera ustawienia telefonu.
  const hotspot = <a class="button" href="hipster://hotspot">Włącz hotspot</a>
  if (!link)
    return (
      <section class="stack">
        <h1>Potrzebna wspólna sieć</h1>
        <p class="lead">Ten telefon nie jest teraz w żadnej sieci <span class="whole">Wi-Fi</span>. Połącz go z nią albo włącz hotspot, a tu pojawi się kod dla graczy.</p>
        {hotspot}
      </section>
    )
  return (
    <section class="stack">
      <h1>Zaproś graczy</h1>
      <Qr text={link} label="Kod QR z linkiem do stołu" />
      <p class="address">{link.replace('http://', '')}</p>
      <ol class="how-to-join">
        <li>Połączcie telefony z tą samą siecią <span class="whole">Wi-Fi</span> co ten.</li>
        <li>Zeskanujcie kod zwykłym aparatem i otwórzcie link.</li>
      </ol>
      <div class="actions"><span>Nie ma <span class="whole">Wi-Fi</span>?</span>{hotspot}</div>
    </section>
  )
}
