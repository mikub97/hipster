package app.hipster

import android.graphics.Color
import android.media.AudioManager
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.activity.viewModels
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.spotify.sdk.android.auth.AuthorizationClient
import com.spotify.sdk.android.auth.AuthorizationRequest
import com.spotify.sdk.android.auth.AuthorizationResponse

class MainActivity : ComponentActivity() {
    private val model: GameViewModel by viewModels()

    private val consent = registerForActivityResult(StartActivityForResult()) { result ->
        val response = AuthorizationClient.getResponse(result.resultCode, result.data)
        // Token nie jest potrzebny: App Remote korzysta z samej zgody zapisanej na koncie Spotify.
        model.game.consentAnswered(response.type == AuthorizationResponse.Type.TOKEN, response.error.orEmpty())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Tło jest jasne także w ciemnym motywie telefonu, więc ikony paska stanu mają być ciemne.
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(bars, bars)
        // Obok zegara telefon może pokazywać tytuł granego utworu, czyli odpowiedź w grze (tak robi Samsung).
        WindowCompat.getInsetsController(window, window.decorView).run {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.statusBars())
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Tytuł pokazuje też ekran blokady. Po włączeniu ekranu apka staje więc przed nim.
        setShowWhenLocked(true)
        volumeControlStream = AudioManager.STREAM_MUSIC

        model.askForConsent = ::askForConsent
        setContent { HipsterTheme { HipsterApp(model) } }
    }

    override fun onStart() {
        super.onStart()
        model.game.shown()
    }

    override fun onStop() {
        super.onStop()
        model.game.hidden()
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
