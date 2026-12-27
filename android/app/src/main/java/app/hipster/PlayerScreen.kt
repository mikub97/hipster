package app.hipster

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** Celowo nie pokazuje tytułu, wykonawcy ani roku, bo to są odpowiedzi w grze. */
@Composable
fun PlayerScreen(
    state: GameState,
    onToggle: () -> Unit,
    onRestart: () -> Unit,
    onNext: () -> Unit,
    onRetry: () -> Unit,
    onFix: (Fix) -> Unit,
    nextLabel: String = "Następna karta",
    nextEnabled: Boolean = true,
) = Screen {
    val playing = state == GameState.Playing
    HipsterScene(playing, Modifier.weight(1f).fillMaxWidth())
    if (state is GameState.Failed) {
        ErrorCard(state, Modifier.heightIn(max = 320.dp))
        SecondButton("Spróbuj ponownie", onRetry)
        state.problem.fix?.let { fix -> SecondButton(fix.label, { onFix(fix) }) }
    } else {
        Text(
            text = when (state) {
                is GameState.Starting -> if (state.reconnecting) "Połączenie się zerwało. Łączę ponownie…" else "Wczytuję utwór…"
                GameState.Playing -> "Gra"
                GameState.Stopped(StopReason.LIMIT) -> "Koniec fragmentu"
                GameState.Stopped(StopReason.END) -> "Koniec utworu"
                else -> "Pauza"
            },
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        FilledIconButton(onClick = onToggle, enabled = state !is GameState.Starting, modifier = Modifier.size(96.dp)) {
            Icon(
                painterResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play),
                contentDescription = if (playing) "Pauza" else "Graj",
                modifier = Modifier.size(48.dp),
            )
        }
        SecondButton("Od początku", onRestart, enabled = state !is GameState.Starting)
    }
    BigButton(nextLabel, onNext, enabled = nextEnabled)
}

private val Fix.label
    get() = when (this) {
        Fix.INSTALL_SPOTIFY -> "Otwórz Sklep Play"
        Fix.OPEN_SPOTIFY -> "Otwórz Spotify"
        Fix.INTERNET -> "Ustawienia internetu"
    }

@Composable
private fun ErrorCard(error: GameState.Failed, modifier: Modifier) {
    val context = LocalContext.current
    val details = listOfNotNull(
        error.details.ifEmpty { null },
        // Te dwie wartości wpisuje się w panelu Spotify.
        if (error.problem == Problem.REJECTED) "Pakiet: ${context.packageName}\nSHA-1: ${context.signingSha1()}" else null,
    )
    Surface(modifier, shape = RoundedCornerShape(20.dp)) {
        SelectionContainer(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    error.problem.message,
                    modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                    style = MaterialTheme.typography.bodyLarge,
                    textAlign = TextAlign.Center,
                )
                for (line in details) Text(line, Modifier.fillMaxWidth(), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            }
        }
    }
}
