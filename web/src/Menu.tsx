import { serializeDeck } from './deck'
import { Dialog } from './Dialog'
import { download } from './download'
import { gameName, MAIN_GAME, type Game } from './storage'
import { SyncPanel, type Sync } from './SyncPanel'

interface Props {
  /** Brak gry oznacza, że menu otwarto na półce z grami. */
  game?: Game
  rename: (name: string) => void
  remove: () => void
  clear: () => void
  sync: Sync
  onClose: () => void
}

/** Rzeczy potrzebne rzadko: nazwa, kopia w pliku, zapis na GitHubie i usuwanie. */
export function Menu({ game, rename, remove, clear, sync, onClose }: Props) {
  const chosen = game?.cards.filter((card) => card.selected) ?? []
  // Bez klucza przełącznika nie widać, a tutejsze zmiany i tak nie dotrą do publicznej gry.
  const locked = !!game?.shared && sync.canShare
  return (
    <Dialog title={game ? gameName(game) : 'Zapis gier'} onClose={onClose}>
      {game && (
        <>
          <label class="field">
            Nazwa gry
            <input value={game.name} placeholder={gameName({ ...game, name: '' })} maxLength={60} onChange={(event) => rename(event.currentTarget.value.trim())} />
          </label>
          <div class="actions">
            <button disabled={!chosen.length} onClick={() => download(serializeDeck(gameName(game), chosen), 'application/json', gameName(game), 'json')}>Pobierz grę do pliku</button>
            {chosen.length < game.cards.length && <span class="hint">Bez kart odłożonych wcześniej.</span>}
          </div>
          <h3>Zapis między urządzeniami</h3>
        </>
      )}
      <SyncPanel sync={sync} />
      {game && <a href="#/jak-grac" onClick={onClose}>Jak grać</a>}
      {game && (
        <div class="actions">
          {game.id === MAIN_GAME
            ? <button class="link danger" disabled={locked || !game.cards.length} onClick={clear}>Usuń wszystkie karty z gry</button>
            : <button class="link danger" disabled={locked} onClick={remove}>Usuń grę</button>}
          {locked && <span class="hint">Gra jest publiczna, więc najpierw wyłącz „Udostępnij”.</span>}
        </div>
      )}
    </Dialog>
  )
}
