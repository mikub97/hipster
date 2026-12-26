import { Head } from './Head'
import { Logo } from './Logo'
import type { Sync } from './SyncPanel'

/** Pierwsze pobieranie gier po wpisaniu klucza. Gry pokazują się dopiero, gdy są wszystkie, żeby nic nie zmieniało się samo. */
export function Loading({ sync }: { sync: Sync }) {
  const { status } = sync
  return (
    <div class="scene sun">
      <header class="top"><span class="home"><Logo /></span></header>
      <main class="split">
        <div class="split-text" role="status">
          {status.kind === 'error' ? (
            <>
              <h1>Nie udało się wczytać gier</h1>
              <p class="alert" role="alert">{status.text}</p>
              <div class="actions">
                <button class="primary big" onClick={sync.syncNow}>Spróbuj ponownie</button>
                <button class="link" onClick={sync.disconnect}>Wpisz inny klucz</button>
              </div>
            </>
          ) : (
            <>
              <h1>Wczytuję gry…</h1>
              <progress aria-label="Wczytywanie gier" />
            </>
          )}
        </div>
        <Head />
      </main>
    </div>
  )
}
