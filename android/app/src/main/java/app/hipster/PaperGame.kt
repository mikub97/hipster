package app.hipster

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.gson.Gson
import com.google.gson.JsonParseException
import java.io.File
import java.io.IOException
import kotlin.random.Random

/**
 * Gra na kartkach papieru. Apka tylko losuje utwory i odkrywa lata, a osi, kolejki i wygranej pilnują gracze.
 * [rest] to utwory, których jeszcze nie było, więc nic się nie powtarza.
 */
data class PaperGame(
    val format: Int,
    val game: GameInfo,
    /** Lata na start, po jednym dla każdego gracza. */
    val years: List<Int>,
    val rest: List<Song>,
    val song: Song? = null,
    val revealed: Boolean = false,
    /** Który to utwór z kolei, od jedynki. */
    val number: Int = 0,
) {
    fun withOtherYears(random: Random) = copy(years = firstYears(rest, years.size, random))

    /** Losuje następny utwór albo zwraca null, gdy były już wszystkie. */
    fun next(random: Random): PaperGame? {
        if (rest.isEmpty()) return null
        val next = rest.pick(random)
        return copy(rest = rest - next, song = next, revealed = false, number = number + 1)
    }

    companion object {
        /** Zwiększ po każdej zmianie w [PaperGame], bo starego zapisu nowa apka nie odczyta. */
        const val FORMAT = 1

        fun start(game: GameInfo, songs: List<Song>, players: Int, random: Random) =
            PaperGame(FORMAT, game, firstYears(songs, players, random), songs)

        /** Każdy dostaje inny rok, chyba że w grze jest mniej lat niż graczy. */
        private fun firstYears(songs: List<Song>, players: Int, random: Random): List<Int> {
            val years = songs.map(Song::year).distinct().shuffled(random)
            return List(players) { years[it % years.size] }.sorted()
        }
    }
}

/** Gra na kartkach razem z muzyką, listą gier i zapisem. Stan zmienia się tylko w głównym wątku. */
class PaperTable(
    folder: File,
    private val music: Game,
    /** Pobiera i zapisuje poza głównym wątkiem, w takiej kolejności, w jakiej przyszły prośby. */
    private val inBackground: (() -> Unit) -> Unit,
    private val onMain: (() -> Unit) -> Unit,
    download: (String) -> String? = ::fromGitHub,
    private val random: Random = Random,
    now: () -> Long = System::currentTimeMillis,
) {
    private val games = PublicGames(File(folder, "gry"), download)
    private val file = File(folder, "kartki.json")

    /** Rośnie przy każdym wyjściu z ekranu, więc spóźnione pobieranie niczego już nie zmieni. */
    private var visit = 0

    var library by mutableStateOf(Library())
        private set
    var current by mutableStateOf<PaperGame?>(null)
        private set

    /** Gra przerwana przez zamknięcie apki albo null. */
    var interrupted by mutableStateOf(read(now()))
        private set

    /** Pobiera listę gier, chyba że już jest. Przy następnym wejściu do gry na kartkach pobierze się od nowa. */
    fun loadLibrary() {
        if (library.games.isEmpty()) load(games::list) { library = it }
    }

    /** Pobiera grę [id] i losuje lata na start. */
    fun prepare(id: String, players: Int) = load({ games.load(id) }) { (info, songs) ->
        library = library.copy(loading = false)
        current = PaperGame.start(info, songs, players, random)
    }

    /** Wraca od pierwszych lat do wyboru gry. */
    fun chooseAgain() {
        current = null
    }

    fun drawOtherYears() {
        current = current?.withOtherYears(random)
    }

    /** Losuje utwór i od razu go puszcza. Po ostatnim nic nie robi. */
    fun nextSong() {
        val next = current?.next(random) ?: return
        change(next)
        music.play(uriOf(next.song!!))
    }

    fun reveal() {
        val now = current?.takeIf { it.song != null } ?: return
        change(now.copy(revealed = true))
    }

    /** Wraca do przerwanej gry. Utwór, którego roku nikt jeszcze nie zna, gra od nowa. */
    fun resume() {
        val saved = interrupted ?: return
        interrupted = null
        current = saved
        if (!saved.revealed) saved.song?.let { music.play(uriOf(it)) }
    }

    fun forgetInterrupted() {
        interrupted = null
        inBackground { file.delete() }
    }

    /** Wychodzi z ekranu i kończy grę, jeśli jakaś trwa. */
    fun leave() {
        visit++
        library = Library()
        if (current?.song != null) inBackground { file.delete() }
        current = null
        music.nextCard()
    }

    private fun uriOf(song: Song) = "spotify:track:${song.id}"

    /** Zapisuje każdą zmianę, bo Android może zamknąć apkę bez uprzedzenia. */
    private fun change(next: PaperGame) {
        current = next
        inBackground {
            try {
                file.writeWhole(Gson().toJson(next))
            } catch (_: IOException) {
                // Brak miejsca w telefonie. Gra toczy się dalej, tylko nie da się jej wznowić.
            }
        }
    }

    private fun <T> load(download: () -> T, show: (T) -> Unit) {
        if (library.loading) return
        library = library.copy(loading = true, problem = null)
        val asked = visit
        fun answer(action: () -> Unit) = onMain { if (visit == asked) action() }
        inBackground {
            try {
                val loaded = download()
                answer { show(loaded) }
            } catch (error: NoGame) {
                answer { library = library.copy(loading = false, problem = error.message) }
            }
        }
    }

    private fun read(now: Long): PaperGame? = try {
        if (now - file.lastModified() > DAY_MS) null
        else Gson().fromJson(file.readText(), PaperGame::class.java)?.takeIf { it.format == PaperGame.FORMAT && it.song != null }
    } catch (_: IOException) {
        null
    } catch (_: JsonParseException) {
        null
    }
}
