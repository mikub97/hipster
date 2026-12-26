package app.hipster

import android.content.Context
import com.spotify.android.appremote.api.ConnectionParams
import com.spotify.android.appremote.api.Connector
import com.spotify.android.appremote.api.PlayerApi
import com.spotify.android.appremote.api.SpotifyAppRemote
import com.spotify.android.appremote.api.error.AuthenticationFailedException
import com.spotify.android.appremote.api.error.CouldNotFindSpotifyApp
import com.spotify.android.appremote.api.error.NotLoggedInException
import com.spotify.android.appremote.api.error.OfflineModeException
import com.spotify.android.appremote.api.error.SpotifyConnectionTerminatedException
import com.spotify.android.appremote.api.error.SpotifyDisconnectedException
import com.spotify.android.appremote.api.error.UnsupportedFeatureVersionException
import com.spotify.android.appremote.api.error.UserNotAuthorizedException
import com.spotify.protocol.client.CallResult
import com.spotify.protocol.types.Empty

/** Steruje aplikacją Spotify działającą w tle. */
class SpotifyPlayer(private val context: Context, private val timer: Timer) : Player {
    lateinit var listener: Player.Listener

    private var remote: SpotifyAppRemote? = null
    private var connecting = false

    // Każde połączenie ma numer, żeby spóźniona odpowiedź z poprzedniego niczego nie zmieniła.
    private var attempt = 0

    override val isConnected get() = remote?.isConnected == true
    override var crossfadeMs = 0L
        private set

    override fun connect() {
        if (connecting || isConnected) return
        disconnect()
        val current = attempt
        connecting = true

        // connect() potrafi nie odpowiedzieć wcale (spotify/android-sdk, zgłoszenia 348 i 361).
        timer.schedule(CONNECT, CONNECT_TIMEOUT_MS) {
            disconnect()
            listener.onProblem(Problem.NO_ANSWER, "")
        }

        val params = ConnectionParams.Builder(BuildConfig.SPOTIFY_CLIENT_ID)
            .setRedirectUri(BuildConfig.SPOTIFY_REDIRECT_URI)
            // Wbudowane okno zgody otwiera Spotify z tła, a Android 14+ to blokuje.
            // O zgodę prosi więc MainActivity przez bibliotekę Auth.
            .showAuthView(false)
            .build()

        SpotifyAppRemote.connect(context, params, object : Connector.ConnectionListener {
            override fun onConnected(connected: SpotifyAppRemote) {
                if (current != attempt) return SpotifyAppRemote.disconnect(connected)
                timer.cancel(CONNECT)
                connecting = false
                remote = connected
                observe(connected)
                listener.onConnected()
            }

            // Wywoływane także wtedy, gdy zerwie się działające połączenie.
            override fun onFailure(error: Throwable) {
                if (current != attempt) return
                disconnect()
                report(error)
            }
        })
    }

    override fun disconnect() {
        attempt++
        connecting = false
        timer.cancel(CONNECT)
        remote?.let(SpotifyAppRemote::disconnect)
        remote = null
    }

    override fun play(uri: String) = command { play(uri) }
    override fun pause() = command { pause() }
    override fun resume() = command { resume() }
    override fun seekTo(positionMs: Long) = command(optional = true) { seekTo(positionMs) }

    /** [optional]: bez tego polecenia gra toczy się dalej, więc jego błąd nie przerywa muzyki. */
    private fun command(optional: Boolean = false, call: PlayerApi.() -> CallResult<Empty>) {
        val current = attempt
        remote?.playerApi?.call()?.setErrorCallback { error -> if (current == attempt && !optional) report(error) }
    }

    private fun observe(connected: SpotifyAppRemote) {
        val current = attempt
        connected.playerApi.subscribeToPlayerState()
            .setEventCallback { state ->
                // Tytuł i wykonawca zostają tutaj. Dalej idzie tylko to, co potrzebne do sterowania.
                val track = state.track
                if (current == attempt && track != null) {
                    listener.onState(PlayerState(track.uri, state.isPaused, state.playbackPosition, track.duration))
                }
            }
            .setErrorCallback { error -> if (current == attempt) report(error) }
        connected.playerApi.crossfadeState.setResultCallback { state ->
            if (current == attempt) crossfadeMs = if (state.isEnabled) state.duration.toLong() else 0
        }
        connected.userApi.capabilities.setResultCallback { capabilities ->
            if (current == attempt && !capabilities.canPlayOnDemand) listener.onProblem(Problem.NO_PREMIUM, "")
        }
    }

    private fun report(error: Throwable) {
        val details = "${error.javaClass.simpleName}: ${error.message}"
        when (error) {
            is UserNotAuthorizedException -> listener.onConsentNeeded()
            is SpotifyConnectionTerminatedException, is SpotifyDisconnectedException -> {
                disconnect()
                listener.onConnectionLost()
            }
            is CouldNotFindSpotifyApp -> listener.onProblem(Problem.NO_SPOTIFY, details)
            is NotLoggedInException -> listener.onProblem(Problem.NOT_LOGGED_IN, details)
            is AuthenticationFailedException -> listener.onProblem(Problem.REJECTED, details)
            is OfflineModeException -> listener.onProblem(Problem.OFFLINE_MODE, details)
            is UnsupportedFeatureVersionException -> listener.onProblem(Problem.OLD_SPOTIFY, details)
            else -> {
                // Np. „Cannot play specified uri: [TRACK_UNAVAILABLE_OFFLINE]”.
                val unavailable = error.message.orEmpty().contains("cannot play", ignoreCase = true)
                listener.onProblem(if (unavailable) Problem.UNAVAILABLE else Problem.UNKNOWN, details)
            }
        }
    }

    private companion object {
        const val CONNECT = "connect"
        const val CONNECT_TIMEOUT_MS = 20_000L
    }
}
