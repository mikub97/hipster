package app.hipster

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings.ACTION_WIRELESS_SETTINGS
import android.provider.Settings.Panel.ACTION_INTERNET_CONNECTIVITY
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri

const val SPOTIFY_PACKAGE = "com.spotify.music"

// Kolory z logo. Ten sam wygląd w jasnym i ciemnym motywie telefonu.
private val Ink = Color(0xFF1D1633)
private val Sun = Color(0xFFFFC21A)
private val Paper = Color(0xFFFFF6E0)

@Composable
fun HipsterTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = lightColorScheme(
        primary = Ink, onPrimary = Paper, background = Sun, onBackground = Ink,
        surface = Paper, onSurface = Ink, onSurfaceVariant = Ink, outline = Ink, outlineVariant = Ink,
    ),
    content = content,
)

/** Wszystkie ekrany są w jednym oknie. Osobne okno, np. dialog, odsłoniłoby pasek stanu z tytułem utworu. */
@Composable
fun HipsterApp(model: GameViewModel) {
    val context = LocalContext.current
    var started by rememberSaveable { mutableStateOf(false) }
    var settingsOpen by rememberSaveable { mutableStateOf(false) }
    var travelling by rememberSaveable { mutableStateOf(false) }
    var onPaper by rememberSaveable { mutableStateOf(false) }
    val state = model.state
    val fix = { fix: Fix ->
        model.game.fixStarted()
        context.open(fix)
    }
    when {
        travelling -> TravelScreen(model, onFix = fix, onBack = { travelling = false })
        onPaper -> PaperScreen(model, onFix = fix, onBack = { onPaper = false })
        state != GameState.Scanning -> {
            // Gest „wstecz” wraca do skanera, a nie wychodzi z apki w środku utworu.
            BackHandler(onBack = model.game::nextCard)
            PlayerScreen(
                state = state,
                onToggle = model.game::toggle,
                onRestart = model.game::restart,
                onNext = model.game::nextCard,
                onRetry = model.game::retry,
                onFix = fix,
            )
        }
        !started -> StartScreen(onStart = { started = true }, onPaper = { onPaper = true }, onTravel = { travelling = true })
        settingsOpen -> SettingsScreen(
            settings = model.settings,
            onChange = model::change,
            onDone = { settingsOpen = false },
        )
        else -> {
            val toStart = { started = false }
            BackHandler(onBack = toStart)
            ScanScreen(lastCard = model.game.lastCard, onCard = model::scan, onSettings = { settingsOpen = true }, onBack = toStart)
        }
    }
}

/** Aparat włącza się dopiero po naciśnięciu przycisku. */
@Composable
private fun StartScreen(onStart: () -> Unit, onPaper: () -> Unit, onTravel: () -> Unit) = Screen(wordmark = false) {
    LiveLogo(Modifier.weight(1f).fillMaxWidth().padding(24.dp))
    BigButton("Graj", onStart)
    SecondButton("Gra na kartkach, bez druku", onPaper)
    SecondButton("Gra w podróży, bez kart", onTravel)
}

/** Wspólny układ ekranów: tło, napis u góry i treść pod nim. */
@Composable
fun Screen(wordmark: Boolean = true, content: @Composable ColumnScope.() -> Unit) {
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 24.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (wordmark) Image(painterResource(R.drawable.hipster_wordmark), contentDescription = "Hipster", modifier = Modifier.width(150.dp))
            content()
        }
    }
}

@Composable
fun BigButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) =
    Button(onClick, modifier.fillMaxWidth().heightIn(min = 72.dp), enabled = enabled) {
        Text(text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
    }

@Composable
fun SecondButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) =
    OutlinedButton(onClick, modifier.fillMaxWidth().heightIn(min = 56.dp), enabled = enabled) {
        Text(text, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
    }

private fun Context.open(fix: Fix) = when (fix) {
    Fix.INSTALL_SPOTIFY -> openFirst(
        Intent(Intent.ACTION_VIEW, "market://details?id=$SPOTIFY_PACKAGE".toUri()),
        Intent(Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=$SPOTIFY_PACKAGE".toUri()),
    )
    Fix.OPEN_SPOTIFY -> openFirst(packageManager.getLaunchIntentForPackage(SPOTIFY_PACKAGE))
    Fix.INTERNET -> openFirst(
        if (Build.VERSION.SDK_INT >= 29) Intent(ACTION_INTERNET_CONNECTIVITY) else null,
        Intent(ACTION_WIRELESS_SETTINGS),
    )
}

/** Otwiera pierwszy ekran, który jest na tym telefonie. */
fun Context.openFirst(vararg intents: Intent?) {
    for (intent in intents.filterNotNull()) {
        try {
            return startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            // Próbuję następnego.
        }
    }
}

fun packageUri(name: String): Uri = Uri.fromParts("package", name, null)
