package app.hipster

import android.app.Application
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

/** Trzyma grę i połączenie ze Spotify, także gdy ekran powstaje od nowa. */
class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val store = SettingsStore(application)
    private val timer = MainTimer()
    private val player = SpotifyPlayer(application, timer)

    var state by mutableStateOf<GameState>(GameState.Scanning)
        private set
    var settings by mutableStateOf(store.settings)
        private set

    /** Ustawia ekran, bo tylko on może otworzyć okno zgody. */
    var askForConsent: () -> Unit = {}

    val game = Game(
        player = player,
        timer = timer,
        settings = { settings },
        isOnline = ::isOnline,
        askForConsent = { askForConsent() },
        onChange = {
            state = it
            travel?.musicChanged(it)
        },
    ).also { player.listener = it }

    fun scan(uri: String) {
        getApplication<Application>().getSystemService(Vibrator::class.java)
            .vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE))
        game.scan(uri)
    }

    fun change(next: Settings) {
        settings = next
        store.settings = next
    }

    /** Stół do gry w podróży. Zostaje otwarty, dopóki DJ go nie zamknie, także gdy ekran powstaje od nowa. */
    var travel by mutableStateOf<Travel?>(null)
        private set
    var tableFailed by mutableStateOf(false)
        private set

    private val savedGame = SavedGameFile(File(application.filesDir, "stol.json"))

    /** Gra przerwana przez zamknięcie apki albo null. */
    fun interruptedGame() = savedGame.read()

    fun openTable(saved: SavedGame?) {
        if (travel != null) return
        try {
            travel = Travel(getApplication(), game, savedGame, saved)
            tableFailed = false
        } catch (_: IOException) {
            tableFailed = true
        }
    }

    fun closeTable() {
        travel?.close(keep = false)
        travel = null
        tableFailed = false
    }

    private val paperWork = Executors.newSingleThreadExecutor { Thread(it, "kartki").apply { isDaemon = true } }

    /** Gra na kartkach papieru. Trwa także wtedy, gdy ekran powstaje od nowa. */
    val paper by lazy {
        val main = Handler(Looper.getMainLooper())
        PaperTable(application.filesDir, game, inBackground = { paperWork.execute(it) }, onMain = { main.post(it) })
    }

    private fun isOnline(): Boolean {
        val connectivity = getApplication<Application>().getSystemService(ConnectivityManager::class.java)
        return connectivity.getNetworkCapabilities(connectivity.activeNetwork)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    }

    override fun onCleared() {
        travel?.close(keep = true)
        paperWork.shutdown()
        player.disconnect()
        timer.cancelAll()
    }
}

private class MainTimer : Timer {
    private val handler = Handler(Looper.getMainLooper())
    private val scheduled = mutableMapOf<String, Runnable>()

    override fun now() = SystemClock.uptimeMillis()

    override fun schedule(key: String, delayMs: Long, action: () -> Unit) {
        cancel(key)
        val task = Runnable {
            scheduled.remove(key)
            action()
        }
        scheduled[key] = task
        handler.postDelayed(task, delayMs)
    }

    override fun cancel(key: String) {
        scheduled.remove(key)?.let(handler::removeCallbacks)
    }

    fun cancelAll() = scheduled.keys.toList().forEach(::cancel)
}
