package app.hipster

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

private val Red = Color(0xFFF0452B)

/** Te same cyfry co na kartach. Font ma tylko cyfry. */
private val Digits = FontFamily(Font(R.font.fraunces_digits))

private const val MOST_PLAYERS = 12

/** Odstęp między latami na start. */
private val GAP = 12.dp

/** Główna gra bez wydrukowanych kart: gracze zapisują lata na kartkach, a apka puszcza utwory i odkrywa odpowiedzi. */
@Composable
fun PaperScreen(model: GameViewModel, onFix: (Fix) -> Unit, onBack: () -> Unit) {
    val paper = model.paper
    val game = paper.current
    val state = model.state
    var guideOpen by rememberSaveable { mutableStateOf(false) }
    var settingsOpen by rememberSaveable { mutableStateOf(false) }
    var leaving by rememberSaveable { mutableStateOf(false) }
    // Wybór zostaje po obejrzeniu instrukcji, zmianie ustawień i cofnięciu się z pierwszych lat.
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    var players by rememberSaveable { mutableIntStateOf(4) }
    val close = {
        paper.leave()
        onBack()
    }
    when {
        guideOpen -> GuideScreen(onDone = { guideOpen = false })
        settingsOpen -> SettingsScreen(model.settings, onChange = model::change, onDone = { settingsOpen = false })
        game == null -> {
            BackHandler(onBack = close)
            val interrupted = paper.interrupted
            if (interrupted != null) Screen {
                Message("Ta gra została przerwana.\n\n${interrupted.game.name}, utwór ${interrupted.number}", Modifier.weight(1f))
                BigButton("Wróć do gry", paper::resume)
                SecondButton("Zacznij nową", paper::forgetInterrupted)
            } else {
                LaunchedEffect(Unit) { paper.loadLibrary() }
                PaperSetup(
                    library = paper.library,
                    chosen = chosen ?: paper.library.games.singleOrNull()?.id,
                    players = players,
                    onChoose = { chosen = it },
                    onPlayers = { players = it },
                    onStart = paper::prepare,
                    onRetry = paper::loadLibrary,
                    onGuide = { guideOpen = true },
                    onSettings = { settingsOpen = true },
                    onBack = close,
                )
            }
        }
        game.song == null -> {
            // Nic jeszcze nie zagrało, więc można wrócić do wyboru bez pytania.
            BackHandler(onBack = paper::chooseAgain)
            FirstYears(game.years, onRedraw = paper::drawOtherYears, onStart = paper::nextSong)
        }
        leaving -> Screen {
            BackHandler { leaving = false }
            Message("Zakończyć grę?", Modifier.weight(1f))
            BigButton("Gramy dalej", { leaving = false })
            SecondButton("Zakończ", close)
        }
        else -> {
            BackHandler { leaving = true }
            if (game.revealed) AnswerScreen(
                song = game.song,
                state = state,
                isLast = game.rest.isEmpty(),
                onToggle = model.game::toggle,
                onNext = paper::nextSong,
                onEnd = close,
            ) else PlayerScreen(
                state = state,
                onToggle = model.game::toggle,
                onRestart = model.game::restart,
                onNext = if (state is GameState.Failed) paper::nextSong else paper::reveal,
                onRetry = model.game::retry,
                onFix = onFix,
                nextLabel = if (state is GameState.Failed) "Weź inny utwór" else "Odkryj rok",
                nextEnabled = readyAfterSecond(game.song) && (state !is GameState.Starting || state.reconnecting),
            )
        }
    }
}

@Composable
fun PaperSetup(
    library: Library,
    chosen: String?,
    players: Int,
    onChoose: (game: String) -> Unit,
    onPlayers: (Int) -> Unit,
    onStart: (game: String, players: Int) -> Unit,
    onRetry: () -> Unit,
    onGuide: () -> Unit,
    onSettings: () -> Unit,
    onBack: () -> Unit,
) = Screen {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
            Title("Gra na kartkach")
            OutlinedButton(onGuide, Modifier.heightIn(min = 48.dp)) { Text("Jak grać", style = MaterialTheme.typography.titleMedium) }
        }
        Surface(shape = RoundedCornerShape(20.dp)) {
            FlowRow(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
                Text("Ilu was gra", style = MaterialTheme.typography.titleLarge)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Step("−", "Mniej graczy", enabled = players > 1) { onPlayers(players - 1) }
                    // Stała szerokość, żeby przyciski nie uciekały spod palca.
                    Text("$players", Modifier.width(64.dp), fontFamily = Digits, fontSize = 32.sp, textAlign = TextAlign.Center)
                    Step("+", "Więcej graczy", enabled = players < MOST_PLAYERS) { onPlayers(players + 1) }
                }
            }
        }
        if (library.games.isEmpty() && library.loading) CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally).padding(24.dp))
        if (library.games.isNotEmpty()) Choice("Z jakiej gry są utwory", library.games.map { it.id to "${it.name}, ${songCount(it.count)}" }, chosen, onChoose)
        library.problem?.let {
            Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = MaterialTheme.typography.bodyLarge)
            SecondButton("Spróbuj ponownie", onRetry)
        }
    }
    BigButton("Losuj pierwsze lata", { chosen?.let { onStart(it, players) } }, enabled = chosen != null && !library.loading)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        SecondButton("Cofnij", onBack, Modifier.weight(1f))
        SecondButton("Ustawienia", onSettings, Modifier.weight(1f))
    }
}

@Composable
private fun Step(sign: String, description: String, enabled: Boolean, onClick: () -> Unit) =
    FilledIconButton(onClick, Modifier.size(48.dp).semantics { contentDescription = description }, enabled = enabled) {
        Text(sign, Modifier.clearAndSetSemantics { }, style = MaterialTheme.typography.headlineMedium)
    }

/** Lata wyglądają jak kartki, na które gracze je przepiszą. */
@Composable
fun FirstYears(years: List<Int>, onRedraw: () -> Unit, onStart: () -> Unit) = Screen {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), Arrangement.spacedBy(12.dp)) {
        Title("Pierwsze lata")
        Text("Każdy bierze jeden rok, zapisuje go na kartce i kładzie ją przed sobą.", style = MaterialTheme.typography.bodyLarge)
        // Dla sześciu osób są dwie duże kolumny, a dla większej grupy trzy mniejsze, żeby wszystko było widać naraz.
        val columns = if (years.size > 6) 3 else 2
        BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
            val width = (maxWidth - GAP * (columns - 1)) / columns
            Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
                for (row in years.withIndex().chunked(columns)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(GAP, Alignment.CenterHorizontally)) {
                    for ((index, year) in row) Surface(Modifier.width(width).rotate(if (index % 2 == 0) -2f else 2f), shape = RoundedCornerShape(6.dp)) {
                        Text(
                            "$year", Modifier.padding(vertical = 14.dp),
                            fontFamily = Digits, fontSize = if (columns == 2) 40.sp else 28.sp, textAlign = TextAlign.Center, softWrap = false,
                        )
                    }
                }
            }
        }
    }
    SecondButton("Losuj inne lata", onRedraw)
    BigButton("Losuj pierwszy utwór", onStart)
}

@Composable
fun AnswerScreen(song: Song, state: GameState, isLast: Boolean, onToggle: () -> Unit, onNext: () -> Unit, onEnd: () -> Unit) = Screen {
    // Podwójne dotknięcie „Odkryj rok” przeskoczyłoby rok, zanim ktoś go zobaczy.
    val ready = readyAfterSecond(song)
    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) { FlippingCard(song) }
    Text(
        if (isLast) "To był ostatni utwór z tej gry." else "Rok pasuje? Zapisz go na kartce.\nNie pasuje? Zabierz pustą kartkę.",
        style = MaterialTheme.typography.titleMedium,
        textAlign = TextAlign.Center,
    )
    SecondButton(if (state == GameState.Playing) "Pauza" else "Graj dalej", onToggle, enabled = state == GameState.Playing || state is GameState.Stopped)
    BigButton(if (isLast) "Zakończ grę" else "Następny utwór", if (isLast) onEnd else onNext, enabled = ready)
}

/**
 * „Odkryj rok” i „Następny utwór” leżą w tym samym miejscu, więc przez pierwszą sekundę nowego ekranu są wyłączone.
 * Samo czekanie na muzykę nie wystarcza, bo utwór potrafi ruszyć szybciej, niż ktoś dotknie drugi raz.
 */
@Composable
private fun readyAfterSecond(song: Song): Boolean {
    var ready by remember(song.id) { mutableStateOf(false) }
    LaunchedEffect(song.id) {
        delay(1_000)
        ready = true
    }
    return ready
}

/** Najpierw widać okładkę z wąsem, a karta sama odwraca się na stronę z odpowiedzią. */
@Composable
private fun FlippingCard(song: Song) {
    val turn = remember(song.id) { Animatable(0f) }
    LaunchedEffect(song.id) { turn.animateTo(180f, tween(durationMillis = 650, delayMillis = 100)) }
    val turned by remember(song.id) { derivedStateOf { turn.value >= 90f } }
    Box(
        Modifier.aspectRatio(1f).graphicsLayer {
            rotationY = turn.value
            cameraDistance = 16 * density
        }.clearAndSetSemantics {
            contentDescription = "${song.year}. ${song.artist}, ${song.title}"
            liveRegion = LiveRegionMode.Assertive
        },
    ) {
        if (turned) CardFace(song, Modifier.graphicsLayer { rotationY = 180f })
        else Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.primary, RoundedCornerShape(13)), contentAlignment = Alignment.Center) {
            Image(painterResource(R.drawable.moustache), null, Modifier.fillMaxWidth(0.5f), colorFilter = ColorFilter.tint(MaterialTheme.colorScheme.background))
        }
    }
}

/** Tył karty, taki jak na wydruku: wykonawca, rok i tytuł. Wymiary są częścią boku karty. */
@Composable
private fun CardFace(song: Song, modifier: Modifier) = BoxWithConstraints(modifier.fillMaxSize()) {
    val side = maxWidth
    Column(Modifier.fillMaxSize().clip(RoundedCornerShape(13))) {
        Spacer(Modifier.weight(32f).fillMaxWidth().background(decadeColor(song.year)))
        Spacer(Modifier.weight(10f).fillMaxWidth().background(Red))
        Spacer(Modifier.weight(58f).fillMaxWidth().background(MaterialTheme.colorScheme.surface))
    }
    CardText(song.artist.ifBlank { "Bez wykonawcy" }, side, FontWeight.Bold, Modifier.offset(y = side * 0.03f).height(side * 0.28f))
    Box(
        Modifier.fillMaxWidth().offset(y = side * 0.355f).height(side * 0.29f)
            .graphicsLayer { scaleX = 1.05f }.background(MaterialTheme.colorScheme.primary, RoundedCornerShape(50)),
    )
    Box(Modifier.fillMaxWidth().offset(y = side * 0.355f).height(side * 0.29f), contentAlignment = Alignment.Center) {
        val size = with(LocalDensity.current) { (side * 0.25f).toSp() }
        Text("${song.year}", fontFamily = Digits, fontSize = size, lineHeight = size, color = MaterialTheme.colorScheme.onPrimary)
    }
    CardText(song.title.ifBlank { "Bez tytułu" }, side, FontWeight.Normal, Modifier.offset(y = side * 0.67f).height(side * 0.29f))
}

/** Długie nazwy maleją, zamiast wychodzić poza swoje pole. */
@Composable
private fun CardText(text: String, side: Dp, weight: FontWeight, modifier: Modifier) = Box(modifier.fillMaxWidth().padding(horizontal = side * 0.07f), contentAlignment = Alignment.Center) {
    BasicText(
        text,
        style = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontWeight = weight, textAlign = TextAlign.Center),
        overflow = TextOverflow.Ellipsis,
        maxLines = 3,
        autoSize = with(LocalDensity.current) { TextAutoSize.StepBased(minFontSize = (side * 0.05f).toSp(), maxFontSize = (side * 0.1f).toSp()) },
    )
}

/** Ta sama animowana instrukcja co na stronie. */
@Composable
private fun GuideScreen(onDone: () -> Unit) {
    BackHandler(onBack = onDone)
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) { WebPage(GUIDE_URL, onLink = { if (it == "zamknij") onDone() }) }
}

@Composable
private fun Title(text: String) = Text(text, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)

/** Kolory dekad są takie jak na wydruku, z web/src/layout.ts. */
internal fun decadeColor(year: Int) = when {
    year < 1950 -> Color(0xFFE6D3A8)
    year < 1960 -> Color(0xFFFF9B85)
    year < 1970 -> Color(0xFFFFA850)
    year < 1980 -> Color(0xFFFFC21A)
    year < 1990 -> Color(0xFFD3D05C)
    year < 2000 -> Color(0xFF86CFAE)
    year < 2010 -> Color(0xFF84C6E6)
    year < 2020 -> Color(0xFFB9A9F0)
    else -> Color(0xFFF5A3C7)
}

internal fun songCount(count: Int) = when {
    count == 1 -> "1 utwór"
    count % 10 in 2..4 && count % 100 !in 12..14 -> "$count utwory"
    else -> "$count utworów"
}
