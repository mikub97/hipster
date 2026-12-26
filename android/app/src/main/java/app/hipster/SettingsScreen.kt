package app.hipster

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@Composable
fun SettingsScreen(settings: Settings, onChange: (Settings) -> Unit, onDone: () -> Unit) = Screen {
    BackHandler(onBack = onDone)
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Choice("Utwór zaczyna się", listOf(false to "Od początku", true to "W losowym miejscu"), settings.randomStart) {
            onChange(settings.copy(randomStart = it))
        }
        val lengths = listOf(PlayLength.WHOLE to "Do końca", PlayLength.HALF_MINUTE to "Przez 30 sekund", PlayLength.MINUTE to "Przez 60 sekund")
        Choice("Muzyka gra", lengths, settings.length) { onChange(settings.copy(length = it)) }
    }
    BigButton("Gotowe", onDone)
}

@Composable
private fun <T> Choice(title: String, options: List<Pair<T, String>>, chosen: T, onChoose: (T) -> Unit) = Card(title) {
    Column(Modifier.selectableGroup()) {
        for ((value, label) in options) Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).selectable(value == chosen, role = Role.RadioButton) { onChoose(value) },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RadioButton(selected = value == chosen, onClick = null)
            Text(label, style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
private fun Card(title: String, content: @Composable () -> Unit) = Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
    Column(Modifier.padding(20.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
        content()
    }
}
