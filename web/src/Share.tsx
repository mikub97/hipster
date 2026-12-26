import { useState } from 'preact/hooks'
import { Dialog } from './Dialog'
import { publicCards } from './publish'
import { gameName, type Game } from './storage'
import type { Sync } from './SyncPanel'
import { cardCount } from './text'

export const publicLink = (id: string, step?: string) => `#/publiczna/${id}${step ? `/${step}` : ''}`

/** Przełącznik „Udostępnij”. Pierwsze włączenie wyjaśnia, co stanie się publiczne, bo nie da się tego w pełni cofnąć. */
export function Share({ game, sync, setShared }: { game: Game; sync: Sync; setShared: (shared: boolean) => void }) {
  const [asking, setAsking] = useState(false)
  const [copied, setCopied] = useState(false)
  const count = publicCards(game.cards).length
  const live = !!sync.published[game.id]
  const missing = game.cards.filter((card) => card.selected).length - count

  async function copy() {
    await navigator.clipboard.writeText(new URL(publicLink(game.id), location.href).href)
    setCopied(true)
    setTimeout(() => setCopied(false), 3000)
  }

  return (
    <div class="share">
      <label class="check">
        <input
          type="checkbox" role="switch" checked={!!game.shared} disabled={!game.shared && !count}
          onChange={(event) => {
            if (!event.currentTarget.checked) return setShared(false)
            event.currentTarget.checked = false
            setAsking(true)
          }}
        /> Udostępnij
      </label>
      <span class="share-state" role="status">
        {sync.shareError && (game.shared || live) ? ''
          : game.shared && !count ? 'Gra będzie publiczna, gdy będzie w niej karta z rokiem.'
          : game.shared && live ? <>Publiczna. <a href={publicLink(game.id)}>Zobacz</a> <button class="link" onClick={() => void copy()}>{copied ? 'Skopiowano' : 'Skopiuj link'}</button></>
          : game.shared ? 'Udostępniam…'
          : live ? 'Wycofuję…' : ''}
      </span>
      {sync.shareError && (game.shared || live) && (
        <div class="alert" role="alert">
          {sync.shareError} <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noreferrer">Ustawienia kluczy</a> <button class="link" onClick={sync.syncNow}>Spróbuj ponownie</button>
        </div>
      )}
      {asking && (
        <Dialog title={`Udostępnić grę „${gameName(game)}”?`} onClose={() => setAsking(false)}>
          <p>Każdy, kto wejdzie na stronę, będzie mógł tę grę obejrzeć, wydrukować i skopiować do siebie. Twojej gry nikt nie zmieni.</p>
          <ul class="bullets">
            <li>Publiczne będą: nazwa gry i {cardCount(count)} z tytułami, wykonawcami i latami. Strona je ukrywa, ale ktoś ciekawski znajdzie je w pliku.</li>
            <li>Imiona osób i tagi zostają prywatne.{missing > 0 && ` Pominę też karty bez roku (${missing}).`}</li>
            <li>Późniejsze zmiany w grze też staną się publiczne.</li>
            <li>Możesz to wyłączyć, ale kopie zrobione przez innych i historia zmian na GitHubie zostaną.</li>
          </ul>
          <div class="actions">
            <button class="primary" onClick={() => { setAsking(false); setShared(true) }}>Udostępnij</button>
            <button onClick={() => setAsking(false)}>Anuluj</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
