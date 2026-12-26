package app.hipster

import android.content.Context
import android.provider.Settings
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** Gdy muzyka gra, z głowy hipstera wyskakuje kręcąca się płyta. W ciszy hipster pije kawę. */
@Composable
fun HipsterScene(playing: Boolean, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val art = rememberArt()
    val motion = remember { Motion() }
    // Rysowanie czyta numer klatki, więc nowa klatka tylko rysuje i nie przebudowuje ekranu.
    var frame by remember { mutableIntStateOf(0) }

    LaunchedEffect(playing) {
        if (context.animationsOff()) {
            motion.settle(playing)
            frame++
            return@LaunchedEffect
        }
        var last = withFrameNanos { it }
        while (true) withFrameNanos { now ->
            motion.step(playing, ((now - last) / 1e9f).coerceIn(0f, 0.05f))
            last = now
            frame++
        }
    }

    Canvas(modifier) {
        frame
        drawScene(art, motion)
    }
}

/** Ustawienie telefonu „Usuń animacje”. */
private fun Context.animationsOff() = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

// Współrzędne są takie jak w branding/animacja/kawa.svg. Środek płyty i głowy to (256, 270).
private const val CENTER_X = 256f
private const val CENTER_Y = 270f
private const val VIEW_LEFT = -100f
private const val VIEW_TOP = -86f
private const val VIEW_SIZE = 712f

/** Schowana płyta i spodek są wielkości brody, więc zza niej nie wystają. */
private const val HIDDEN_SCALE = 170f / 332f

/** Jeden łyk kawy trwa tyle sekund. */
private const val SIP_SECONDS = 5.6f

/** 33 i 1/3 obrotu na minutę. */
private const val DEGREES_PER_SECOND = 200f

internal class Motion {
    class Spring {
        var x = 0f
        private var speed = 0f

        fun step(out: Boolean, dt: Float) {
            speed += (((if (out) 1f else 0f) - x) * 110f - speed * 14f) * dt
            x += speed * dt
        }

        fun settle(out: Boolean) {
            x = if (out) 1f else 0f
            speed = 0f
        }
    }

    val disc = Spring()
    val sticker = Spring()
    val saucer = Spring()
    val cup = Spring()
    var angle = 0f
        private set
    var speed = 0f
        private set
    var time = 0f
        private set
    var sip = 0f
        private set

    fun step(playing: Boolean, dt: Float) {
        speed += ((if (playing) DEGREES_PER_SECOND else 0f) - speed) * (1 - exp(-dt / 0.45f))
        angle = (angle + speed * dt) % 360f
        // Dwa uderzenia: najpierw płyta, zaraz po niej naklejka, a głowa robi jej miejsce. Chowają się w odwrotnej kolejności.
        disc.step(if (playing) saucer.x < 0.35f else sticker.x > 0.5f, dt)
        sticker.step(playing && disc.x > 0.7f, dt)
        // Spodek rusza, gdy płyta prawie schowa się za głową.
        saucer.step(!playing && disc.x < 0.35f, dt)
        cup.step(!playing && saucer.x > 0.6f, dt)
        time += dt
        sip = if (cup.x < 0.05f) 0f else (sip + dt) % SIP_SECONDS
    }

    /** Od razu ostatnia poza, bez ruchu. */
    fun settle(playing: Boolean) {
        disc.settle(playing)
        sticker.settle(playing)
        saucer.settle(!playing)
        cup.settle(!playing)
        speed = 0f
        sip = 0f
    }
}

/** Kolejne [wartości][values] w [czasie][times]. Przy numerach z [overshoot] ruch lekko przestrzeliwuje cel. */
private class Track(private val times: FloatArray, private val values: FloatArray, private vararg val overshoot: Int) {
    fun at(time: Float): Float {
        var next = 1
        while (next < times.lastIndex && time > times[next]) next++
        val part = ((time - times[next - 1]) / (times[next] - times[next - 1])).coerceIn(0f, 1f)
        val eased = if (next in overshoot) 1 + 2.9f * (part - 1).pow(3) + 1.9f * (part - 1).pow(2) else part * part * (3 - 2 * part)
        return values[next - 1] + (values[next] - values[next - 1]) * eased
    }
}

/** Łyk kawy: zamach, podniesienie, łyk, odstawienie i zadowolony wąs. */
private object Sip {
    val cupX = Track(floatArrayOf(0.95f, 1.45f, 3.2f, 3.65f), floatArrayOf(256f, 268f, 268f, 256f))
    val cupY = Track(floatArrayOf(0.7f, 0.95f, 1.45f, 3.2f, 3.65f), floatArrayOf(398f, 412f, 300f, 300f, 398f), 2, 4)
    val cupTilt = Track(floatArrayOf(1.3f, 1.75f, 2.9f, 3.35f, 3.65f, 3.76f, 3.95f), floatArrayOf(0f, -22f, -31f, 0f, 0f, 3f, 0f))
    val fog = Track(floatArrayOf(1.55f, 2.15f, 3.7f, 4.4f), floatArrayOf(0f, 1f, 1f, 0f))
    val hat = Track(floatArrayOf(1.9f, 2.06f, 2.32f, 2.5f, 2.76f), floatArrayOf(0f, -16f, 0f, -10f, 0f), 1, 3)
    val moustacheHeight = Track(floatArrayOf(1.9f, 2.05f, 2.2f, 2.35f, 2.5f, 2.65f), floatArrayOf(1f, 0.84f, 1f, 1f, 0.84f, 1f))
    val moustacheTilt = Track(floatArrayOf(3.95f, 4.1f, 4.28f, 4.46f, 4.62f), floatArrayOf(0f, 5f, -5f, 3f, 0f))
    val mouth = Track(floatArrayOf(3.6f, 3.85f, 4.6f), floatArrayOf(1f, 1.22f, 1f), 1)
    val head = Track(floatArrayOf(1.3f, 1.8f, 3.1f, 3.6f), floatArrayOf(0f, -4f, -5f, 0f), 3)
    val steam = Track(floatArrayOf(0.95f, 1.4f, 3.7f, 4.3f), floatArrayOf(1f, 0f, 0f, 1f))
}

/** Część rysunku i miejsce jej lewego górnego rogu. */
private class Layer(val painter: Painter, val x: Float, val y: Float)

private class Art(
    val saucer: Layer, val vinyl: Layer, val grooves: Layer, val label: Layer,
    val outline: Layer, val beard: Layer, val mouth: Layer, val cup: Layer, val steam: Layer,
    val moustache: Layer, val glasses: Layer, val fog: Layer, val hat: Layer,
)

@Composable
private fun rememberArt(): Art {
    @Composable
    fun layer(@DrawableRes id: Int, x: Float, y: Float): Layer {
        val painter = painterResource(id)
        return remember(painter) { Layer(painter, x, y) }
    }
    return Art(
        saucer = layer(R.drawable.hipster_saucer, -77f, -63f),
        vinyl = layer(R.drawable.hipster_vinyl, -77f, -63f),
        grooves = layer(R.drawable.hipster_grooves, -66.4f, -52.4f),
        label = layer(R.drawable.hipster_label, 48.7f, 62.7f),
        outline = layer(R.drawable.hipster_outline, 59f, 3.5f),
        beard = layer(R.drawable.hipster_beard, 85f, 99f),
        mouth = layer(R.drawable.hipster_mouth, 205f, 261f),
        // Filiżanka i para liczą się od środka krawędzi filiżanki.
        cup = layer(R.drawable.hipster_cup, -101f, -36f),
        steam = layer(R.drawable.hipster_steam, -10f, -86f),
        moustache = layer(R.drawable.hipster_moustache, 102.8f, 216.9f),
        glasses = layer(R.drawable.hipster_glasses, 143f, 133f),
        fog = layer(R.drawable.hipster_fog, 159f, 149f),
        hat = layer(R.drawable.hipster_hat, 73f, 17.5f),
    )
}

/**
 * Rysuje we współrzędnych sceny, a [unit] to ich wielkość w pikselach. Piksele liczę tutaj, zamiast powiększać
 * całe płótno, bo warstwy zapamiętują się jako bitmapy i powiększone byłyby nieostre.
 */
private class Stage(private val scope: DrawScope, private val unit: Float) {
    fun draw(layer: Layer, alpha: Float = 1f) {
        // W plikach 1 dp to jedna jednostka sceny.
        val size = layer.painter.intrinsicSize * (unit / scope.density)
        moved(layer.x, layer.y) { with(layer.painter) { scope.draw(size, alpha) } }
    }

    /** Przesuwa, a potem obraca i skaluje wokół podanego punktu. */
    inline fun moved(
        x: Float = 0f, y: Float = 0f, degrees: Float = 0f, scaleX: Float = 1f, scaleY: Float = scaleX,
        pivotX: Float = CENTER_X, pivotY: Float = CENTER_Y, content: () -> Unit,
    ) {
        val pivot = Offset(pivotX * unit, pivotY * unit)
        scope.withTransform({
            translate(x * unit, y * unit)
            rotate(degrees, pivot)
            scale(scaleX, scaleY, pivot)
        }) { content() }
    }
}

private fun DrawScope.drawScene(art: Art, motion: Motion) {
    val unit = size.minDimension / VIEW_SIZE
    val stage = Stage(this, unit)
    val left = (size.width / unit - VIEW_SIZE) / 2 - VIEW_LEFT
    val top = (size.height / unit - VIEW_SIZE) / 2 - VIEW_TOP
    stage.moved(left, top) { stage.drawHipster(art, motion) }
}

private fun Stage.drawHipster(art: Art, motion: Motion) {
    val sip = motion.sip
    val cup = if (motion.cup.x < 0.04f) 0f else motion.cup.x
    val drinking = min(1f, cup)
    val sticker = motion.sticker.x.coerceAtLeast(0f)
    val sway = 2.2f * wave(motion.time / 1.8f) * motion.speed / DEGREES_PER_SECOND + Sip.head.at(sip) * drinking
    fun grown(spring: Motion.Spring) = HIDDEN_SCALE + (1 - HIDDEN_SCALE) * spring.x.coerceAtLeast(0f)

    moved(scaleX = grown(motion.saucer)) { draw(art.saucer) }
    moved(scaleX = grown(motion.disc)) {
        draw(art.vinyl)
        moved(degrees = motion.angle) { draw(art.grooves) }
    }
    moved(degrees = motion.angle, scaleX = 0.5f + 0.5f * sticker) { draw(art.label) }

    moved(y = 40f * sticker, scaleX = 1 - 0.48f * sticker, pivotY = 230f) {
        moved(degrees = sway) {
            draw(art.outline, alpha = (motion.disc.x * 1.6f).coerceIn(0f, 1f))
            draw(art.beard)
            moved(scaleX = 1 + (Sip.mouth.at(sip) - 1) * drinking, pivotY = 262f) { draw(art.mouth) }
        }
        // Filiżanka jest przed brodą, ale za wąsami.
        if (cup > 0f) {
            moved(Sip.cupX.at(sip), 320 + (Sip.cupY.at(sip) - 320) * cup, Sip.cupTilt.at(sip), scaleX = cup, pivotX = 0f, pivotY = 0f) {
                for (wisp in -1..1) {
                    val rise = (motion.time / 1.7f + (wisp + 2) * 0.37f) % 1f
                    moved(34f * wisp, -6 - 34 * rise) { draw(art.steam, alpha = wave(rise / 2).coerceAtLeast(0f) * Sip.steam.at(sip) * drinking) }
                }
                draw(art.cup)
            }
        }
        moved(degrees = sway) {
            moved(
                degrees = Sip.moustacheTilt.at(sip) * drinking, scaleX = 1f, scaleY = 1 + (Sip.moustacheHeight.at(sip) - 1) * drinking, pivotY = 264f,
            ) { draw(art.moustache) }
            draw(art.glasses)
            draw(art.fog, alpha = Sip.fog.at(sip) * drinking)
            moved(y = Sip.hat.at(sip) * drinking) { draw(art.hat) }
        }
    }
}

/** Sinus, w którym pełny okres to 1. */
private fun wave(turns: Float) = sin(turns * 2 * PI.toFloat())
