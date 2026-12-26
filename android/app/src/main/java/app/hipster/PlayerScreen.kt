package app.hipster

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

// Kolory z logo. Ten sam wygląd w jasnym i ciemnym motywie telefonu.
private val Ink = Color(0xFF1D1633)
private val Sun = Color(0xFFFFC21A)
private val Paper = Color(0xFFFFF6E0)

@Composable
fun HipsterTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = lightColorScheme(primary = Ink, onPrimary = Paper, background = Sun, onBackground = Ink, surface = Paper, onSurface = Ink),
    content = content,
)

/** Celowo nie pokazuje tytułu, wykonawcy ani roku, bo to są odpowiedzi w grze. */
@Composable
fun PlayerScreen(status: Status, onToggle: () -> Unit) {
    val playing = status is Status.Playing && !status.paused
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Image(painterResource(R.drawable.hipster_wordmark), contentDescription = "Hipster", modifier = Modifier.width(150.dp))
            HipsterScene(playing, Modifier.weight(1f).fillMaxWidth())
            if (status is Status.Failed) ErrorCard(status, Modifier.weight(1f, fill = false).padding(horizontal = 24.dp))
            FilledIconButton(onClick = onToggle, enabled = status != Status.Connecting, modifier = Modifier.size(96.dp)) {
                Icon(
                    painterResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play),
                    contentDescription = if (playing) "Pauza" else "Graj",
                    modifier = Modifier.size(48.dp),
                )
            }
            Text(
                text = when (status) {
                    Status.Idle -> "Zagraj utwór testowy"
                    Status.Connecting -> "Łączę się ze Spotify…"
                    is Status.Playing if !status.sameUri -> "Spotify ma włączony inny utwór"
                    is Status.Playing -> if (status.paused) "Pauza" else "Gra"
                    is Status.Failed -> "Spróbuj ponownie"
                },
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.titleMedium,
            )
        }
    }
}

@Composable
private fun ErrorCard(error: Status.Failed, modifier: Modifier) {
    Surface(modifier.widthIn(max = 480.dp), shape = RoundedCornerShape(20.dp)) {
        SelectionContainer(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(error.message, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
                if (error.technical.isNotEmpty()) {
                    Text(error.technical, style = MaterialTheme.typography.bodySmall, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
                }
            }
        }
    }
}
