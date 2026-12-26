package app.hipster

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_VPN
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.io.File
import java.io.IOException
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.SocketException
import java.security.SecureRandom
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Otwarty stół do gry w podróży razem z serwerem, linkiem dla graczy i muzyką. Z [saved] wraca do przerwanej gry. */
class Travel(private val context: Context, private val game: Game, private val file: SavedGameFile, saved: SavedGame?) : HostPhone {
    private val random = SecureRandom()
    private val code = saved?.code ?: secret(6)
    private val hostKey = saved?.hostKey ?: secret(24)
    private val table = Table(hostKey, phone = this, newKey = { secret(24) }, now = SystemClock::elapsedRealtime, saved = saved?.table)
    private val server = TableServer(table, code) { name ->
        try {
            context.assets.open("table/$name").use { it.readBytes() }
        } catch (_: IOException) {
            null
        }
    }
    private val games = PublicGames(File(context.filesDir, "gry"))
    private val samples = Samples(File(context.filesDir, "gry"))
    private val main = Handler(Looper.getMainLooper())
    private val tick = Runnable { table.tick() }
    private val downloads = Executors.newSingleThreadExecutor { Thread(it, "stol-gry").apply { isDaemon = true } }
    private val clock = Executors.newSingleThreadScheduledExecutor { Thread(it, "stol-adres").apply { isDaemon = true } }

    /** Plansza DJ-a. Klucz po ukośniku daje mu przyciski, których nie mają inni. */
    val hostUrl = "http://127.0.0.1:${server.port}/#$code/$hostKey"
    val hasGuests get() = table.hasGuests

    init {
        // O włączeniu hotspotu Android nie powiadamia, więc adres sprawdzam co chwilę.
        clock.scheduleWithFixedDelay({ table.invite = address()?.let { "http://$it:${server.port}/#$code" } }, 0, 2, TimeUnit.SECONDS)
        table.resume()
    }

    /** Zapisuje każdą zmianę, bo Android może zamknąć apkę bez uprzedzenia. */
    private val saver = thread(name = "stol-zapis", isDaemon = true) {
        var last = -1
        try {
            while (true) if (table.awaitChange(last, 60_000)) {
                val state = table.save()
                last = state.version
                try {
                    file.write(SavedGame(SavedGame.FORMAT, code, hostKey, state))
                } catch (_: IOException) {
                    // Brak miejsca w telefonie. Gra toczy się dalej, tylko nie da się jej wznowić.
                }
            }
        } catch (_: InterruptedException) {
            // Stół jest już zamknięty.
        }
    }

    /** Z [keep] do gry będzie można wrócić, a bez niego jest skończona. */
    fun close(keep: Boolean) {
        clock.shutdownNow()
        downloads.shutdownNow()
        server.close()
        saver.interrupt()
        saver.join(1_000)
        if (!keep) file.delete()
        main.removeCallbacksAndMessages(null)
        game.nextCard()
    }

    // Prośby stołu. Silnik gry działa w głównym wątku, a pobieranie poza nim.

    override fun play(trackId: String, whole: Boolean, from: Long?) = onMain { game.play("spotify:track:$trackId", whole, from) }
    override fun toggle() = onMain(game::toggle)
    override fun restart() = onMain(game::restart)
    override fun silence() = onMain(game::nextCard)

    override fun wake(ms: Long?) {
        main.removeCallbacks(tick)
        if (ms != null) main.postDelayed(tick, ms)
    }

    override fun loadLibrary() = download(table::libraryFailed) { table.showLibrary(games.list()) }

    override fun loadGame(id: String) = download(table::libraryFailed) {
        val (info, songs) = games.load(id)
        table.useGame(info, songs)
    }

    override fun loadSamples() = download(table::samplesFailed) { table.useSamples(samples.load()) }

    override fun dropPair(id: String, gone: Boolean) = download({}) {
        try {
            samples.drop(id, gone)
        } catch (_: IOException) {
            // Brak miejsca w telefonie. Para wypada tylko z tej gry.
        }
    }

    private fun onMain(action: () -> Unit) {
        main.post(action)
    }

    private fun download(failed: (String) -> Unit, action: () -> Unit) = try {
        downloads.execute {
            try {
                action()
            } catch (error: NoGame) {
                failed(error.message!!)
            }
        }
    } catch (_: RejectedExecutionException) {
        // DJ właśnie zamknął stół.
    }

    fun musicChanged(state: GameState) {
        table.music = when (state) {
            GameState.Scanning -> Music.NONE
            is GameState.Starting -> Music.LOADING
            GameState.Playing -> Music.PLAYING
            is GameState.Stopped -> if (state.reason == StopReason.PAUSE) Music.PAUSED else Music.ENDED
            is GameState.Failed -> Music.FAILED
        }
    }

    /** Spotify nie chce zagrać tego utworu, więc bierzemy inny. */
    fun replaceSong() = table.replaceSong()

    /** Adres tego telefonu w sieci Wi-Fi albo we własnym hotspocie. */
    private fun address(): String? {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        val outside = mutableSetOf<String>()
        val joined = mutableSetOf<String>()
        @Suppress("DEPRECATION") // Nowsze sposoby nie pokażą naraz wszystkich sieci.
        for (network in connectivity.allNetworks) {
            val name = connectivity.getLinkProperties(network)?.interfaceName ?: continue
            val capabilities = connectivity.getNetworkCapabilities(network) ?: continue
            if (capabilities.hasTransport(TRANSPORT_CELLULAR) || capabilities.hasTransport(TRANSPORT_VPN)) outside += name else joined += name
        }
        val found = try {
            NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp }.flatMap { card ->
                card.inetAddresses.toList().filterIsInstance<Inet4Address>().map { NetworkAddress(card.name, it) }
            }
        } catch (_: SocketException) {
            emptyList()
        }
        return pickAddress(found, outside, joined)
    }

    /** Bez znaków, które łatwo pomylić, bo kod stołu można też wpisać ręcznie. */
    private fun secret(length: Int) = String(CharArray(length) { LETTERS[random.nextInt(LETTERS.length)] })

    private companion object {
        const val LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"
    }
}

data class NetworkAddress(val card: String, val address: Inet4Address)

/**
 * Wybiera adres, pod którym znajdą ten telefon gracze. Pomija sieć komórkową, VPN i kabel ([outside] i nazwy kart).
 * Hotspotu nie ma na liście sieci, do których telefon dołączył ([joined]), a skoro jest włączony, to dla graczy.
 */
fun pickAddress(found: List<NetworkAddress>, outside: Set<String>, joined: Set<String>): String? = found
    .filter { it.address.isSiteLocalAddress && it.card !in outside && NOT_WIFI.none(it.card::startsWith) }
    .minByOrNull { it.card in joined }
    ?.address?.hostAddress

private val NOT_WIFI = listOf("rmnet", "ccmni", "pdp", "ppp", "wwan", "tun", "v4-", "rndis", "usb", "ncm", "bt-pan", "dummy", "lo")
