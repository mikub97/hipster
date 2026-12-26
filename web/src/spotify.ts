import config from '../../spotify.config.json'
import { yearOf, type Skipped, type Track } from './deck'

const AUTH = 'https://accounts.spotify.com'
const API = 'https://api.spotify.com/v1'
const SCOPES = 'playlist-read-private playlist-read-collaborative'
const TOKEN_KEY = 'hipster:token'
const LOGIN_KEY = 'hipster:login'

/** Ten sam adres musi być wpisany w panelu Spotify, razem z ukośnikiem na końcu. */
export const redirectUri = () => location.origin + import.meta.env.BASE_URL

interface Token {
  access: string
  refresh: string
  expiresAt: number
}

export interface Playlist {
  id: string
  name: string
  owner: string
  total: number | null
  /** Spotify udostępnia zawartość tylko własnych i współtworzonych playlist. */
  readable: boolean
}

export class LoginNeeded extends Error {}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(48)))

function readToken(): Token | null {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null')
  } catch {
    return null
  }
}

export const isLoggedIn = () => readToken() !== null
export const logout = () => sessionStorage.removeItem(TOKEN_KEY)

export async function login() {
  const verifier = randomText()
  const state = randomText()
  // localStorage, bo na telefonie powrót z logowania może otworzyć nową kartę przeglądarki.
  localStorage.setItem(LOGIN_KEY, JSON.stringify({ verifier, state }))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  location.assign(`${AUTH}/authorize?` + new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
  }))
}

/** Kończy logowanie po powrocie ze Spotify. Zwraca false, gdy strona nie wraca z logowania. */
export async function finishLogin(): Promise<boolean> {
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  const error = params.get('error')
  if (!code && !error) return false

  const saved = JSON.parse(localStorage.getItem(LOGIN_KEY) ?? 'null') as { verifier: string; state: string } | null
  localStorage.removeItem(LOGIN_KEY)
  history.replaceState(null, '', location.pathname)

  if (!saved || params.get('state') !== saved.state) throw new Error('Logowanie przerwane: odpowiedź nie pasuje do tej próby. Zaloguj się jeszcze raz.')
  if (error === 'access_denied') throw new Error('Nie udzielono zgody w Spotify, więc nie mogę odczytać playlist.')
  if (error || !code) throw new Error(`Spotify odrzuciło logowanie (${error}).`)
  await requestToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: saved.verifier })
  return true
}

async function requestToken(body: Record<string, string>): Promise<Token> {
  const response = await send(`${AUTH}/api/token`, { method: 'POST', body: new URLSearchParams({ client_id: config.clientId, ...body }) })
  if (!response.ok) {
    if (response.status < 500) logout()
    throw new LoginNeeded('Logowanie do Spotify wygasło albo się nie udało. Zaloguj się jeszcze raz.')
  }
  const data = await response.json()
  const token = {
    access: data.access_token,
    // Przy odświeżaniu Spotify nie zawsze przysyła nowy refresh token.
    refresh: data.refresh_token ?? body.refresh_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  }
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token))
  return token
}

async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    throw new Error('Brak połączenia ze Spotify. Sprawdź internet i spróbuj ponownie.')
  }
}

const refresh = (token: Token) => requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class SpotifyError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function get(path: string): Promise<any> {
  let token = readToken()
  if (!token) throw new LoginNeeded('Zaloguj się do Spotify.')
  if (Date.now() > token.expiresAt) token = await refresh(token)
  let refreshed = false

  for (let attempt = 1; ; attempt++) {
    const response = await send(API + path, { headers: { Authorization: `Bearer ${token.access}` } })
    if (response.ok) return response.json()

    if (response.status === 401 && !refreshed) {
      refreshed = true
      token = await refresh(token)
      continue
    }
    if (response.status === 401) {
      logout()
      throw new LoginNeeded('Logowanie do Spotify wygasło. Zaloguj się jeszcze raz.')
    }
    if (response.status === 429) {
      const reason = (await response.json().catch(() => null))?.error?.reason
      if (reason === 'QUOTA_EXCEEDED') throw new SpotifyError(429, 'Wyczerpany dzienny limit zapytań do Spotify. Spróbuj jutro albo użyj pliku CSV.')
      const seconds = Number(response.headers.get('Retry-After')) || 2 ** attempt
      if (attempt > 4 || seconds > 60) throw new SpotifyError(429, 'Spotify prosi o przerwę. Spróbuj ponownie za kilka minut.')
      await sleep(seconds * 1000)
      continue
    }
    if (response.status >= 500 && attempt < 3) {
      await sleep(1000 * attempt)
      continue
    }
    throw new SpotifyError(response.status, `Spotify odpowiedziało błędem ${response.status}.`)
  }
}

export async function myPlaylists(): Promise<Playlist[]> {
  const me = await get('/me').catch((error) => {
    if (error instanceof SpotifyError && error.status === 403)
      throw new Error('To konto nie ma dostępu do aplikacji. Właściciel musi dodać je w panelu Spotify, w zakładce User Management.')
    throw error
  })
  const playlists: Playlist[] = []
  for (let offset = 0; ; offset += 50) {
    const page = await get(`/me/playlists?limit=50&offset=${offset}`)
    for (const playlist of page.items ?? []) {
      if (!playlist) continue
      playlists.push({
        id: playlist.id,
        name: playlist.name || '(bez nazwy)',
        owner: playlist.owner?.display_name || playlist.owner?.id || '',
        total: (playlist.items ?? playlist.tracks)?.total ?? null,
        readable: playlist.owner?.id === me.id || playlist.collaborative === true,
      })
    }
    if (!page.next) return playlists
  }
}

function toTrack(item: any, adder?: string): Track {
  return {
    id: item.id,
    artist: (item.artists ?? []).map((artist: any) => artist.name).join(', '),
    title: item.name,
    year: yearOf(item.album?.release_date),
    isrc: item.external_ids?.isrc?.toUpperCase(),
    adder,
  }
}

/** Dzieli pozycje playlisty na utwory i to, co trzeba pominąć. */
export function readEntries(entries: any[]): { tracks: Track[]; skipped: Skipped[] } {
  const tracks: Track[] = []
  const skipped: Skipped[] = []
  for (const entry of entries) {
    const item = entry?.item ?? entry?.track
    const what = [item?.artists?.map((artist: any) => artist.name).filter(Boolean).join(', '), item?.name].filter(Boolean).join(' – ') || '(pozycja usunięta ze Spotify)'
    if (item?.type === 'episode') skipped.push({ reason: 'podcast', what })
    else if (entry?.is_local || item?.is_local) skipped.push({ reason: 'plik lokalny', what })
    else if (!item?.id) skipped.push({ reason: 'bez ID', what })
    else tracks.push(toTrack(item, entry.added_by?.id || undefined))
  }
  return { tracks, skipped }
}

export async function playlistTracks(playlist: Playlist, onProgress: (done: number) => void) {
  const entries: any[] = []
  for (;;) {
    const page = await get(`/playlists/${playlist.id}/items?limit=100&offset=${entries.length}`).catch((error) => {
      if (error instanceof SpotifyError && [403, 404].includes(error.status))
        throw new Error(`Spotify nie udostępnia zawartości playlisty „${playlist.name}”. Skopiuj ją do własnej playlisty albo użyj pliku CSV z exportify.net.`)
      throw error
    })
    entries.push(...(page.items ?? []))
    onProgress(entries.length)
    if (!page.next || !page.items?.length) return readEntries(entries)
  }
}

/** Spotify nie pozwala już pobierać wielu utworów jednym zapytaniem. */
export async function tracksByIds(ids: string[], onProgress: (done: number) => void) {
  const tracks: Track[] = []
  const skipped: Skipped[] = []
  for (const [index, id] of ids.entries()) {
    try {
      tracks.push(toTrack(await get(`/tracks/${id}`)))
    } catch (error) {
      if (!(error instanceof SpotifyError && [400, 404].includes(error.status))) throw error
      skipped.push({ reason: 'nie znaleziono', what: `https://open.spotify.com/track/${id}` })
    }
    onProgress(index + 1)
  }
  return { tracks, skipped }
}
