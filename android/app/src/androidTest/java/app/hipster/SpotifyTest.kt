package app.hipster

import android.content.Intent
import android.os.SystemClock
import android.util.Log
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Próba na telefonie z prawdziwym Spotify.
 * Numery utworów podaje się z zewnątrz, żeby talia nie trafiła do repozytorium.
 */
@RunWith(AndroidJUnit4::class)
class SpotifyTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val cards = InstrumentationRegistry.getArguments().getString("cards").orEmpty().split(",").filter { it.isNotEmpty() }
    private lateinit var activity: MainActivity
    private lateinit var model: GameViewModel

    @Before fun open() {
        val intent = Intent(instrumentation.targetContext, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity = instrumentation.startActivitySync(intent) as MainActivity
        onMain { model = ViewModelProvider(activity)[GameViewModel::class.java] }
    }

    @After fun close() {
        onMain {
            model.game.nextCard()
            model.change(Settings())
        }
        SystemClock.sleep(1_000)
        onMain { activity.finish() }
    }

    @Test fun cardsInARow() {
        for ((index, card) in cards.withIndex()) {
            val time = play(card)
            SystemClock.sleep(2_500)
            assertEquals(GameState.Playing, model.state)
            // Ekran to za mało: Spotify ma naprawdę grać ten utwór i od początku.
            val state = current()
            Log.i(TAG, "karta ${index + 1} z ${cards.size}: gra po $time ms, właściwy utwór=${state.uri == "spotify:track:$card"}, minęło ${state.positionMs} ms")
            assertFalse(state.paused)
            assertTrue(state.positionMs in 1_000..6_000)
            onMain { model.game.nextCard() }
            assertEquals(GameState.Scanning, model.state)
            SystemClock.sleep(1_000)
        }
    }

    @Test fun endOfTrack() {
        play(cards.first())
        val state = seekNearEnd()
        Log.i(TAG, "do końca zostało ${state.durationMs - state.positionMs} ms")
        val time = waitFor(20_000) { model.state == GameState.Stopped(StopReason.END) }
        Log.i(TAG, "zatrzymane po $time ms")
        // Przez chwilę po końcu nic innego nie może się włączyć.
        SystemClock.sleep(4_000)
        assertEquals(GameState.Stopped(StopReason.END), model.state)
        Log.i(TAG, "po końcu: ${current().let { "pauza=${it.paused}, do końca ${it.durationMs - it.positionMs} ms, ten sam utwór=${it.uri == state.uri}" }}")
        onMain { model.game.restart() }
        waitFor(5_000) { model.state == GameState.Playing }
        SystemClock.sleep(2_000)
        Log.i(TAG, "od początku: ${current().positionMs} ms")
    }

    @Test fun endWhileScreenIsOff() {
        play(cards.first())
        val state = seekNearEnd()
        press("KEYCODE_SLEEP")
        val time = waitFor(20_000) { model.state == GameState.Stopped(StopReason.END) }
        SystemClock.sleep(5_000)
        assertEquals(GameState.Stopped(StopReason.END), model.state)
        Log.i(TAG, "ekran zgaszony, zatrzymane po $time ms, ${current().let { "pauza=${it.paused}, ten sam utwór=${it.uri == state.uri}" }}")
        press("KEYCODE_WAKEUP")
        waitFor(5_000) { activity.hasWindowFocus() }
        onMain { model.game.nextCard() }
        SystemClock.sleep(1_000)
        Log.i(TAG, "po włączeniu ekranu następna karta gra po ${play(cards.last())} ms")
        SystemClock.sleep(2_000)
        assertEquals("spotify:track:${cards.last()}", current().uri)
    }

    @Test fun missingTrack() {
        play(cards.first())
        onMain { model.game.nextCard() }
        val start = SystemClock.uptimeMillis()
        onMain { model.scan("spotify:track:0000000000000000000000") }
        waitFor(15_000) { model.state is GameState.Failed }
        Log.i(TAG, "po ${SystemClock.uptimeMillis() - start} ms: ${model.state}")
        SystemClock.sleep(4_000)
        // Po nieudanej karcie następna działa normalnie.
        onMain { model.game.nextCard() }
        SystemClock.sleep(500)
        play(cards.last())
        SystemClock.sleep(1_500)
        assertEquals("spotify:track:${cards.last()}", current().uri)
    }

    private fun press(key: String) = instrumentation.uiAutomation.executeShellCommand("input keyevent $key").close()

    @Test fun limitAndPause() {
        onMain { model.change(Settings(randomStart = true, length = PlayLength.HALF_MINUTE)) }
        play(cards.last())
        SystemClock.sleep(3_000)
        val from = current().positionMs
        onMain { model.game.toggle() }
        waitFor(3_000) { model.state == GameState.Stopped(StopReason.PAUSE) }
        SystemClock.sleep(2_000)
        onMain { model.game.toggle() }
        waitFor(3_000) { model.state == GameState.Playing }
        waitFor(40_000) { model.state == GameState.Stopped(StopReason.LIMIT) }
        Log.i(TAG, "start w losowym miejscu: ${from - 3_000} ms, stop: ${current().positionMs} ms")
    }

    private fun play(card: String): Long {
        val start = SystemClock.uptimeMillis()
        onMain { model.scan("spotify:track:$card") }
        waitFor(25_000) { model.state == GameState.Playing }
        return SystemClock.uptimeMillis() - start
    }

    private var remote: SpotifyPlayer? = null
    private var seen: PlayerState? = null

    /** Drugie połączenie tylko do podglądu i przewijania. */
    private fun current(): PlayerState {
        seen = null
        onMain {
            remote?.disconnect()
            remote = SpotifyPlayer(instrumentation.targetContext, TestTimer).apply {
                listener = object : Player.Listener {
                    override fun onConnected() = Unit
                    override fun onState(state: PlayerState) { seen = state }
                    override fun onConsentNeeded() = Unit
                    override fun onConnectionLost() = Unit
                    override fun onProblem(problem: Problem, details: String) = Unit
                }
                connect()
            }
        }
        waitFor(10_000) { seen != null }
        return seen!!
    }

    private fun seekNearEnd(): PlayerState {
        val duration = current().durationMs
        onMain { remote!!.seekTo(duration - 10_000) }
        waitFor(5_000) { seen!!.positionMs > duration - 15_000 }
        return seen!!
    }

    private fun onMain(action: () -> Unit) = instrumentation.runOnMainSync(action)

    private fun waitFor(limitMs: Long, condition: () -> Boolean): Long {
        val start = SystemClock.uptimeMillis()
        while (SystemClock.uptimeMillis() - start < limitMs) {
            var done = false
            onMain { done = condition() }
            if (done) return SystemClock.uptimeMillis() - start
            SystemClock.sleep(50)
        }
        fail("Przez $limitMs ms nie nastąpiło to, na co czeka test. Stan: ${model.state}")
        return 0
    }

    private object TestTimer : Timer {
        override fun now() = SystemClock.uptimeMillis()
        override fun schedule(key: String, delayMs: Long, action: () -> Unit) = Unit
        override fun cancel(key: String) = Unit
    }

    private companion object {
        const val TAG = "HipsterTest"
    }
}
