import { useEffect, useRef, useState } from 'preact/hooks'
import { forgetConnection, loadConnection, loadSynced, saveConnection, saveSynced } from './storage'
import { checkConnection, sameState, synchronize, type SharedState } from './sync'
import { message } from './text'

/** Tyle ciszy po ostatniej zmianie, zanim strona zapisze dane. */
const DELAY_MS = 8000
/** Po powrocie na stronę warto zajrzeć, czy inne urządzenie czegoś nie zmieniło. */
const STALE_MS = 30_000

export type SyncStatus = { kind: 'off' | 'waiting' | 'busy' } | { kind: 'saved'; at: number } | { kind: 'error'; text: string }

/** Utrzymuje ten sam stan na wszystkich urządzeniach, jeśli podano klucz do GitHuba. */
export function useSync(state: SharedState, read: () => SharedState, apply: (state: SharedState) => void) {
  const [connection, setConnection] = useState(loadConnection)
  const [status, setStatus] = useState<SyncStatus>({ kind: connection ? 'waiting' : 'off' })
  const running = useRef(false)
  const again = useRef(false)
  const lastRun = useRef(0)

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
      saveSynced(await synchronize(target, loadSynced, read, apply))
      setStatus({ kind: 'saved', at: Date.now() })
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
    if (!connection) return
    const synced = loadSynced()
    if (synced && sameState(synced, read())) return
    setStatus((now) => (now.kind === 'busy' ? now : { kind: 'waiting' }))
    const timer = setTimeout(() => void latest.current(), DELAY_MS)
    return () => clearTimeout(timer)
  }, [state.name, state.cards, state.years, connection])

  return {
    status,
    repo: connection?.repo ?? '',
    syncNow: () => void run(),
    async connect(repo: string, token: string) {
      const next = { repo: repo.trim(), token: token.trim() }
      await checkConnection(next)
      forgetConnection()
      saveConnection(next)
      setConnection(next)
      await run(next)
    },
    disconnect() {
      forgetConnection()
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

/** Właściciela podaje workflow, bo strona może mieć własną domenę. */
const owner: string = import.meta.env.VITE_OWNER ?? ''
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Hipster', description: 'Zapis talii z generatora kart', expires_in: '366', contents: 'write', ...(owner && { target_name: owner }),
})

export function SyncPanel({ sync }: { sync: Sync }) {
  const [repo, setRepo] = useState(owner && `${owner}/hipster-dane`)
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
    <section class="wide" id="zapis">
      <h2>Zapis między urządzeniami</h2>
      {status.kind === 'off' ? (
        <>
          <p>Połącz stronę z prywatnym repozytorium na GitHubie, a talia, sprawdzone lata i wyniki z MusicBrainz będą takie same na każdym urządzeniu.</p>
          <details>
            <summary>Skąd wziąć klucz dostępu</summary>
            <ol>
              <li>Otwórz <a href={TOKEN_URL} target="_blank" rel="noreferrer">formularz nowego klucza na GitHubie</a>. Nazwa i uprawnienia są już wpisane.</li>
              <li>W „Repository access” wybierz „Only select repositories” i wskaż swoje prywatne repozytorium na dane.</li>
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
            <div class="actions">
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
          <p class="hint">Po odłączeniu dane zostają i tutaj, i na GitHubie. Wcześniejsze wersje talii są w historii repozytorium.</p>
        </>
      )}
      {error && <p class="alert" role="alert">{error}</p>}
    </section>
  )
}
