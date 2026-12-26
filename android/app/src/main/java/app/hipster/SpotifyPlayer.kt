package app.hipster

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.spotify.android.appremote.api.ConnectionParams
import com.spotify.android.appremote.api.Connector
import com.spotify.android.appremote.api.SpotifyAppRemote
import com.spotify.android.appremote.api.error.AuthenticationFailedException
import com.spotify.android.appremote.api.error.CouldNotFindSpotifyApp
import com.spotify.android.appremote.api.error.NotLoggedInException
import com.spotify.android.appremote.api.error.OfflineModeException
import com.spotify.android.appremote.api.error.SpotifyConnectionTerminatedException
import com.spotify.android.appremote.api.error.SpotifyDisconnectedException
import com.spotify.android.appremote.api.error.UnsupportedFeatureVersionException
import com.spotify.android.appremote.api.error.UserNotAuthorizedException

sealed interface Status {
    data object Idle : Status
    data object Connecting : Status
    data class Playing(val paused: Boolean, val durationMs: Long, val sameUri: Boolean) : Status
    data class Failed(val message: String, val technical: String = "") : Status
}

/** Steruje aplikacją Spotify działającą w tle. Celowo nie przekazuje dalej tytułu ani wykonawcy. */
class SpotifyPlayer(
    private val context: Context,
    private val onStatus: (Status) -> Unit,
    private val onConsentNeeded: () -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private var remote: SpotifyAppRemote? = null

    // Każda próba ma numer, żeby spóźniona odpowiedź z poprzedniej niczego nie zmieniła.
    private var attempt = 0

    /** [afterConsent]: użytkownik właśnie wyraził zgodę, więc nie pytaj o nią drugi raz. */
    fun play(uri: String, afterConsent: Boolean = false) {
        remote?.takeIf { it.isConnected }?.let { return start(it, uri) }

        disconnect()
        val current = attempt
        onStatus(Status.Connecting)

        // connect() potrafi nie odpowiedzieć wcale (spotify/android-sdk, zgłoszenia 348 i 361).
        handler.postDelayed({
            if (current == attempt) {
                disconnect()
                onStatus(Status.Failed("Spotify nie odpowiada. Otwórz na chwilę aplikację Spotify, wróć tutaj i spróbuj ponownie."))
            }
        }, CONNECT_TIMEOUT_MS)

        val params = ConnectionParams.Builder(BuildConfig.SPOTIFY_CLIENT_ID)
            .setRedirectUri(BuildConfig.SPOTIFY_REDIRECT_URI)
            // Wbudowane okno zgody otwiera Spotify z tła, a Android 14+ to blokuje.
            // O zgodę prosi więc MainActivity przez bibliotekę Auth.
            .showAuthView(false)
            .build()

        SpotifyAppRemote.connect(context, params, object : Connector.ConnectionListener {
            override fun onConnected(connected: SpotifyAppRemote) {
                if (current != attempt) return SpotifyAppRemote.disconnect(connected)
                handler.removeCallbacksAndMessages(null)
                remote = connected
                start(connected, uri)
            }

            // Wywoływane także wtedy, gdy zerwie się działające połączenie.
            override fun onFailure(error: Throwable) {
                if (current != attempt) return
                disconnect()
                if (error is UserNotAuthorizedException && !afterConsent) onConsentNeeded()
                else onStatus(describe(error))
            }
        })
    }

    fun disconnect() {
        attempt++
        handler.removeCallbacksAndMessages(null)
        remote?.let(SpotifyAppRemote::disconnect)
        remote = null
    }

    private fun start(connected: SpotifyAppRemote, uri: String) {
        val current = attempt
        val fail = { error: Throwable -> if (current == attempt) onStatus(describe(error)) }

        connected.playerApi.play(uri)
            .setResultCallback {
                connected.playerApi.subscribeToPlayerState()
                    .setEventCallback { state ->
                        val track = state.track
                        if (current == attempt && track != null) {
                            onStatus(Status.Playing(state.isPaused, track.duration, track.uri == uri))
                        }
                    }
                    .setErrorCallback(fail)
            }
            .setErrorCallback(fail)
    }

    private fun describe(error: Throwable) = Status.Failed(
        message = when (error) {
            is CouldNotFindSpotifyApp ->
                "Na tym telefonie nie ma aplikacji Spotify. Zainstaluj ją ze Sklepu Play i zaloguj się."
            is NotLoggedInException ->
                "Nikt nie jest zalogowany w Spotify. Otwórz Spotify, zaloguj się i spróbuj ponownie."
            is UserNotAuthorizedException, is AuthenticationFailedException ->
                "Spotify odrzuciło apkę mimo zgody. Najczęstsza przyczyna: w panelu Spotify brakuje pakietu lub odcisku SHA-1 " +
                    "albo są inne niż poniżej.\n\nPakiet: ${context.packageName}\nSHA-1: ${context.signingSha1()}"
            is OfflineModeException ->
                "Spotify działa w trybie offline. Wyłącz go w ustawieniach Spotify i spróbuj ponownie."
            is UnsupportedFeatureVersionException ->
                "Ta wersja Spotify jest za stara. Zaktualizuj ją w Sklepie Play."
            is SpotifyConnectionTerminatedException, is SpotifyDisconnectedException ->
                "Połączenie ze Spotify zostało zerwane. Spróbuj ponownie."
            else -> "Spotify zgłosiło nieznany błąd. Spróbuj ponownie."
        },
        technical = "${error.javaClass.simpleName}: ${error.message}",
    )

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
    }
}
