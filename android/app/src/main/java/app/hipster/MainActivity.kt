package app.hipster

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.spotify.sdk.android.auth.AuthorizationClient
import com.spotify.sdk.android.auth.AuthorizationRequest
import com.spotify.sdk.android.auth.AuthorizationResponse

private const val TEST_TRACK = "spotify:track:5ghIJDpPoe3CfHMGu71E6T"

/** Etap 1: sprawdza, czy Spotify zagra w tle na polecenie tej apki. */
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
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    TestScreen(status, onPlay = ::play)
                }
            }
        }
    }

    // Spotify zaleca zrywać połączenie, gdy apka znika z ekranu. Muzyka gra dalej w Spotify.
    override fun onStop() {
        super.onStop()
        player.disconnect()
        if (status !is Status.Failed) status = Status.Idle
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

@Composable
private fun TestScreen(status: Status, onPlay: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Button(
            onClick = onPlay,
            enabled = status != Status.Connecting,
            modifier = Modifier.fillMaxWidth().height(96.dp),
        ) {
            Text("Zagraj utwór testowy", style = MaterialTheme.typography.titleLarge)
        }

        val (main, details) = when (status) {
            Status.Idle -> "Gotowe do testu." to ""
            Status.Connecting -> "Łączę się ze Spotify…" to ""
            is Status.Playing -> Pair(
                if (status.paused) "Pauza w Spotify." else "Spotify gra.",
                "Długość utworu: ${formatTime(status.durationMs)}\n" +
                    "Ten sam identyfikator utworu: ${if (status.sameUri) "tak" else "nie"}",
            )
            is Status.Failed -> status.message to status.technical
        }
        SelectionContainer {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(main, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
                Text(details, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            }
        }
    }
}

private fun formatTime(ms: Long) = "%d:%02d".format(ms / 60_000, ms / 1_000 % 60)
