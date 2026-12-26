import { useEffect, useRef, useState } from 'preact/hooks'
import { canPublish, OWNER, PUBLIC_REPO, publishGames } from './publish'
import { forgetConnection, loadConnection, loadPublished, loadSynced, MAIN_GAME, saveConnection, savePublished } from './storage'
import { checkConnection, sameState, syncGames, type GameStore } from './sync'
import { message } from './text'

/** Tyle ciszy po ostatniej zmianie, zanim strona zapisze dane. */
const DELAY_MS = 8000
/** Po powrocie na stronę warto zajrzeć, czy inne urządzenie czegoś nie zmieniło. */
const STALE_MS = 30_000

export type SyncStatus = { kind: 'off' | 'waiting' | 'busy' } | { kind: 'saved'; at: number } | { kind: 'error'; text: string }

/** Utrzymuje te same gry na wszystkich urządzeniach, jeśli podano klucz do GitHuba. Changed zmienia się po każdej zmianie danych. */
export function useSync(store: GameStore, changed: unknown[]) {
  const [connection, setConnection] = useState(loadConnection)
  const [status, setStatus] = useState<SyncStatus>({ kind: connection ? 'waiting' : 'off' })
  // Do końca pierwszego połączenia nie wiadomo, jakie gry są na GitHubie.
  const [ready, setReady] = useState(() => loadSynced(MAIN_GAME) !== null)
  const [published, setPublished] = useState(loadPublished)
  const [shareError, setShareError] = useState('')
  const running = useRef(false)
  const again = useRef(false)
  const lastRun = useRef(0)

  const dirty = () => store.deleted.load().length > 0 || store.ids().some((id) => {
    const synced = store.synced.load(id)
    return !synced || !sameState(synced, store.read(id))
  })

  async function run(target = connection) {
    if (!target) return
    // Dwa zapisy naraz weszłyby sobie w drogę, więc drugi czeka.
    if (running.current) {
      again.current = true
      return
    }
    running.current = true
    setStatus({ kind: 'busy' })
    try {
      await syncGames(target, store)
      setStatus({ kind: 'saved', at: Date.now() })
      setReady(true)
      // Publiczne kopie są osobno, bo ich kłopoty nie mogą wyglądać na nieudany zapis gier.
      if (canPublish(target)) {
        try {
          const next = await publishGames(target, store.ids().map((id) => ({ id, ...store.read(id) })), loadPublished())
          savePublished(next)
          setPublished(next)
          setShareError('')
        } catch (error) {
          setShareError(message(error))
        }
      }
    } catch (error) {
      setStatus({ kind: 'error', text: message(error) })
    }
    lastRun.current = Date.now()
    running.current = false
    if (again.current) {
      again.current = false
      void run(target)
    }
  }
  const latest = useRef(run)
  latest.current = run

  useEffect(() => {
    void latest.current()
    const onReturn = () => document.visibilityState === 'visible' && Date.now() - lastRun.current > STALE_MS && void latest.current()
    document.addEventListener('visibilitychange', onReturn)
    addEventListener('online', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      removeEventListener('online', onReturn)
    }
  }, [])

  useEffect(() => {
    if (!connection || !dirty()) return
    setStatus((now) => (now.kind === 'busy' ? now : { kind: 'waiting' }))
    const timer = setTimeout(() => void latest.current(), DELAY_MS)
    return () => clearTimeout(timer)
  }, [...changed, connection])

  return {
    status,
    connected: connection !== null,
    ready,
    repo: connection?.repo ?? '',
    canShare: connection !== null && canPublish(connection),
    published,
    shareError,
    syncNow: () => void run(),
    async connect(repo: string, token: string) {
      const next = { repo: repo.trim(), token: token.trim() }
      await checkConnection(next)
      forgetConnection()
      saveConnection(next)
      setConnection(next)
      setReady(false)
      await run(next)
    },
    disconnect() {
      forgetConnection()
      setPublished({})
      setShareError('')
      setConnection(null)
      setStatus({ kind: 'off' })
    },
  }
}

export type Sync = ReturnType<typeof useSync>

const time = (at: number) => new Date(at).toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit' })

export function syncText(status: SyncStatus): string {
  if (status.kind === 'off') return 'Zmiany zapisują się tylko w tej przeglądarce.'
  if (status.kind === 'saved') return `Zapisano na GitHubie o ${time(status.at)}.`
  if (status.kind === 'error') return 'Zapis na GitHubie się nie udał. Zmiany są w tej przeglądarce.'
  return status.kind === 'busy' ? 'Zapisuję na GitHubie…' : 'Zaraz zapiszę na GitHubie…'
}

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Hipster', description: 'Zapis gier z generatora kart', expires_in: '366', contents: 'write', ...(OWNER && { target_name: OWNER }),
})

export function SyncPanel({ sync }: { sync: Sync }) {
  const [repo, setRepo] = useState(OWNER && `${OWNER}/hipster-dane`)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { status } = sync

  async function connect(event: Event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await sync.connect(repo, token)
      setToken('')
    } catch (reason) {
      setError(message(reason))
    }
    setBusy(false)
  }

  return (
    <div class="stack">
      {status.kind === 'off' ? (
        <>
          <p>Gry leżą w prywatnym repozytorium na GitHubie. Z kluczem dostępu zmienisz je na każdym swoim urządzeniu.</p>
          <details>
            <summary>Skąd wziąć klucz dostępu</summary>
            <ol>
              <li>Otwórz <a href={TOKEN_URL} target="_blank" rel="noreferrer">formularz nowego klucza na GitHubie</a>. Nazwa i uprawnienia są już wpisane.</li>
              <li>W „Repository access” wybierz „Only select repositories” i wskaż swoje prywatne repozytorium na dane oraz „{PUBLIC_REPO}”, w którym leżą gry publiczne.</li>
              <li>Sprawdź, że w „Permissions” jest „Contents: Read and write”, i kliknij „Generate token”.</li>
              <li>Skopiuj klucz i wklej go poniżej. Ten sam klucz wklej na pozostałych urządzeniach, bo GitHub pokaże go tylko raz.</li>
            </ol>
          </details>
          <form onSubmit={connect}>
            <div class="fields">
              <label class="field">
                Repozytorium
                <input value={repo} onInput={(event) => setRepo(event.currentTarget.value)} placeholder="login/hipster-dane" autocapitalize="off" spellcheck={false} />
              </label>
              <label class="field">
                Klucz dostępu
                <input type="password" value={token} onInput={(event) => setToken(event.currentTarget.value)} placeholder="github_pat_…" autocomplete="off" />
              </label>
            </div>
            <div class="actions spaced">
              <button class="primary" disabled={busy || !repo.trim() || !token.trim()}>{busy ? 'Łączę…' : 'Połącz'}</button>
              <span class="hint">Klucz zostaje w tej przeglądarce. Wklejaj go tylko na swoich urządzeniach.</span>
            </div>
          </form>
        </>
      ) : (
        <>
          <p role="status">{syncText(status)} Repozytorium: {sync.repo}.</p>
          {status.kind === 'error' && <p class="alert" role="alert">{status.text}</p>}
          <div class="actions">
            <button disabled={status.kind === 'busy'} onClick={sync.syncNow}>Zapisz teraz</button>
            <button onClick={sync.disconnect}>Odłącz to urządzenie</button>
          </div>
          <p class="hint">Po odłączeniu dane zostają i tutaj, i na GitHubie. Wcześniejsze wersje gier są w historii repozytorium.</p>
        </>
      )}
      {error && <p class="alert" role="alert">{error}</p>}
    </div>
  )
}
