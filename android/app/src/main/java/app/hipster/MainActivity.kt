package app.hipster

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.spotify.sdk.android.auth.AuthorizationClient
import com.spotify.sdk.android.auth.AuthorizationRequest
import com.spotify.sdk.android.auth.AuthorizationResponse

private const val TEST_TRACK = "spotify:track:5ghIJDpPoe3CfHMGu71E6T"
private const val PAUSED = "paused"

/** Ekran odtwarzania. Do czasu skanera kart puszcza utwór testowy. */
class MainActivity : ComponentActivity() {
    private var status by mutableStateOf<Status>(Status.Idle)

    private val player by lazy {
        SpotifyPlayer(applicationContext, onStatus = { status = it }, onConsentNeeded = ::askForConsent)
    }

    private val consent = registerForActivityResult(StartActivityForResult()) { result ->
        val response = AuthorizationClient.getResponse(result.resultCode, result.data)
        when (response.type) {
            // Token nie jest potrzebny: App Remote korzysta z samej zgody zapisanej na koncie Spotify.
            AuthorizationResponse.Type.TOKEN -> player.play(TEST_TRACK, afterConsent = true)
            AuthorizationResponse.Type.ERROR ->
                status = Status.Failed("Spotify nie przyjęło prośby o zgodę.", response.error.orEmpty())
            else ->
                status = Status.Failed("Bez Twojej zgody Spotify nie pozwoli tej apce puszczać muzyki. Naciśnij przycisk i wybierz zgodę.")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Tło jest jasne także w ciemnym motywie telefonu, więc ikony paska stanu mają być ciemne.
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(bars, bars)
        // Po obróceniu telefonu ekran powstaje od nowa, a muzyka gra dalej.
        if (savedInstanceState?.containsKey(PAUSED) == true) status = Status.Playing(savedInstanceState.getBoolean(PAUSED), sameUri = true)
        setContent {
            HipsterTheme { PlayerScreen(status, onToggle = ::toggle) }
        }
    }

    // Po powrocie na ekran muzyka mogła się zmienić, więc pytam Spotify o jej stan.
    override fun onStart() {
        super.onStart()
        if (status is Status.Playing) player.watch(TEST_TRACK)
    }

    // Spotify zaleca zrywać połączenie, gdy apka znika z ekranu. Muzyka gra dalej w Spotify.
    override fun onStop() {
        super.onStop()
        player.disconnect()
        if (status == Status.Connecting) status = Status.Idle
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        (status as? Status.Playing)?.let { outState.putBoolean(PAUSED, it.paused) }
    }

    private fun toggle() {
        val now = status
        when {
            now is Status.Playing && !now.paused -> player.pause(TEST_TRACK)
            now is Status.Playing && now.sameUri -> player.resume(TEST_TRACK)
            else -> play()
        }
    }

    private fun play() {
        if (BuildConfig.SPOTIFY_CLIENT_ID.isEmpty()) {
            status = Status.Failed("Brakuje Client ID. Wpisz go w pliku spotify.config.json i zbuduj apkę ponownie.")
        } else {
            player.play(TEST_TRACK)
        }
    }

    private fun askForConsent() {
        val request = AuthorizationRequest.Builder(
            BuildConfig.SPOTIFY_CLIENT_ID,
            AuthorizationResponse.Type.TOKEN,
            BuildConfig.SPOTIFY_REDIRECT_URI,
        ).setScopes(arrayOf("app-remote-control")).build()
        consent.launch(AuthorizationClient.createLoginActivityIntent(this, request))
    }
}
