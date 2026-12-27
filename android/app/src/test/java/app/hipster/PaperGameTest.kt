package app.hipster

import java.io.File
import java.io.IOException
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PaperGameTest {
    @get:Rule val folder = TemporaryFolder()
    private val spotify = object : Player {
        val played = mutableListOf<String>()
        override val isConnected = true
        override val crossfadeMs = 0L
        override fun connect() = Unit
        override fun disconnect() = Unit
        override fun play(uri: String) { played += uri }
        override fun pause() = Unit
        override fun resume() = Unit
        override fun seekTo(positionMs: Long) = Unit
    }
    private val timer = object : Timer {
        override fun now() = 0L
        override fun schedule(key: String, delayMs: Long, action: () -> Unit) = Unit
        override fun cancel(key: String) = Unit
    }
    private var state: GameState = GameState.Scanning
    private val files = mutableMapOf<String, String>()
    private var online = true
    private var now = 1_000L

    /** Prace w tle czekają tu, aż test je wykona. */
    private val waiting = ArrayDeque<() -> Unit>()

    private fun work() { while (waiting.isNotEmpty()) waiting.removeFirst()() }

    private fun paper(random: Random = Random(7)): PaperTable {
        val music = Game(spotify, timer, { Settings() }, { true }, {}, random) { state = it }
        return PaperTable(folder.root, music, waiting::addLast, { it() }, { if (online) files[it] else throw IOException("brak sieci") }, random) { now }
    }

    private fun id(number: Int) = "$number".padStart(22, 'x')
    private fun song(number: Int, year: Int) = Song(id(number), "Wykonawca $number", "Tytuł $number", year)
    private val info = GameInfo("rock", "Rock", 30)

    /** Rok 1990 ma dwadzieścia razy więcej utworów niż pozostałe. */
    private val uneven = List(20) { song(it, 1990) } + List(10) { song(100 + it, 2000 + it) }

    private fun publish(vararg songs: Song) {
        files["gry.json"] = """[{"id":"rock","name":"Rock","count":${songs.size}}]"""
        files["gra-rock.json"] = songs.joinToString(",", """{"name":"Rock","cards":[""", "]}") { """{"id":"${it.id}","artist":"${it.artist}","title":"${it.title}","year":${it.year}}""" }
    }

    private fun started(vararg songs: Song = arrayOf(song(1, 1970), song(2, 1980), song(3, 1990))): PaperTable {
        publish(*songs)
        return paper().apply {
            prepare("rock", 2)
            work()
        }
    }

    @Test fun `każdy gracz dostaje na start inny rok`() {
        repeat(50) {
            val years = PaperGame.start(info, uneven, 8, Random(it)).years
            assertEquals(8, years.distinct().size)
            assertEquals(years.sorted(), years)
        }
        val repeated = PaperGame.start(info, listOf(song(1, 1970), song(2, 1980)), 4, Random(1)).years
        assertEquals("gdy lat jest za mało, powtarzają się po równo", listOf(1970, 1970, 1980, 1980), repeated)
    }

    @Test fun `inne lata losują się dla tylu samych graczy`() {
        val game = PaperGame.start(info, uneven, 5, Random(3))
        val other = game.withOtherYears(Random(4))
        assertNotEquals(game.years, other.years)
        assertEquals(5, other.years.size)
        assertEquals(game.rest, other.rest)
    }

    @Test fun `utwory się nie powtarzają, a po ostatnim nie ma następnego`() {
        val random = Random(5)
        var game = PaperGame.start(info, uneven, 4, random)
        val drawn = List(uneven.size) {
            game = game.next(random)!!
            assertEquals(it + 1, game.number)
            assertFalse(game.revealed)
            game.song!!
        }
        assertEquals(uneven.toSet(), drawn.toSet())
        assertNull(game.next(random))
    }

    @Test fun `lata wypadają równo, nawet gdy w grze nie są równe`() {
        val from1990 = (1..2_000).count { PaperGame.start(info, uneven, 1, Random(it)).next(Random(it))!!.song!!.year == 1990 }
        // Jest 11 lat, więc 1990 powinien wypaść co jedenasty raz, a nie dwa razy na trzy.
        assertTrue("wypadł $from1990 razy", from1990 in 120..250)
    }

    @Test fun `wybór gry, pierwsze lata, utwór i odkrycie roku`() {
        publish(song(1, 1970), song(2, 1980))
        val paper = paper()
        paper.loadLibrary()
        assertTrue(paper.library.loading)
        work()
        assertEquals(listOf(GameInfo("rock", "Rock", 2)), paper.library.games)
        assertFalse(paper.library.loading)
        paper.prepare("rock", 2)
        work()
        assertEquals(listOf(1970, 1980), paper.current!!.years)
        assertNull(paper.current!!.song)
        assertEquals("przed pierwszym utworem jest cicho", emptyList<String>(), spotify.played)
        paper.reveal()
        assertFalse("nie ma czego odkryć", paper.current!!.revealed)
        paper.nextSong()
        val first = paper.current!!.song!!
        assertEquals(listOf("spotify:track:${first.id}"), spotify.played)
        paper.reveal()
        assertTrue(paper.current!!.revealed)
        paper.nextSong()
        assertFalse(paper.current!!.revealed)
        assertTrue(paper.current!!.rest.isEmpty())
        val last = paper.current
        paper.nextSong()
        assertEquals("po ostatnim nic się nie zmienia", last, paper.current)
        assertEquals(2, spotify.played.size)
    }

    @Test fun `po zamknięciu apki można wrócić do tego samego utworu`() {
        val before = started()
        before.nextSong()
        work()
        val after = paper()
        assertNull(after.current)
        assertEquals(before.current, after.interrupted)
        spotify.played.clear()
        after.resume()
        assertEquals(before.current, after.current)
        assertNull(after.interrupted)
        assertEquals("nieodkryty utwór gra od nowa", listOf("spotify:track:${before.current!!.song!!.id}"), spotify.played)
    }

    @Test fun `po powrocie do odkrytego roku jest cicho`() {
        started().run {
            nextSong()
            reveal()
        }
        work()
        spotify.played.clear()
        val after = paper()
        after.resume()
        assertTrue(after.current!!.revealed)
        assertEquals(emptyList<String>(), spotify.played)
    }

    @Test fun `nie ma do czego wracać po samych latach, końcu gry, dobie ani z popsutym zapisem`() {
        val file = File(folder.root, "kartki.json")
        started()
        work()
        assertNull("same lata", paper().interrupted)
        started().run {
            nextSong()
            leave()
        }
        work()
        assertNull("koniec gry", paper().interrupted)
        assertFalse(file.exists())
        started().nextSong()
        work()
        now = file.lastModified() + DAY_MS - 1
        assertEquals("Rock", paper().interrupted?.game?.name)
        now += 2
        assertNull("po dobie", paper().interrupted)
        now = file.lastModified()
        file.writeText("""{"format":99,"song":{}}""")
        assertNull("inny format", paper().interrupted)
        file.writeText("{popsute")
        assertNull("popsuty", paper().interrupted)
    }

    @Test fun `nowa gra zamiast przerwanej`() {
        started().nextSong()
        work()
        val after = paper()
        after.forgetInterrupted()
        assertNull(after.interrupted)
        work()
        assertNull(paper().interrupted)
    }

    @Test fun `bez internetu i bez kopii widać dlaczego, a potem można spróbować ponownie`() {
        online = false
        val paper = paper()
        paper.loadLibrary()
        work()
        assertEquals("Brak internetu. Połącz się z nim, żeby pobrać grę. Potem zostanie w telefonie.", paper.library.problem)
        assertFalse(paper.library.loading)
        online = true
        publish(song(1, 1970))
        paper.loadLibrary()
        work()
        assertNull(paper.library.problem)
        paper.prepare("rock", 3)
        work()
        assertEquals("jeden rok dla wszystkich, bo innych nie ma", listOf(1970, 1970, 1970), paper.current!!.years)
    }

    @Test fun `pobranie, które skończyło się po wyjściu, niczego nie zaczyna`() {
        publish(song(1, 1970))
        val paper = paper()
        paper.prepare("rock", 2)
        paper.leave()
        work()
        assertNull(paper.current)
        assertFalse(paper.library.loading)
    }

    @Test fun `lista gier pobiera się raz na wejście`() {
        publish(song(1, 1970))
        val paper = paper()
        paper.loadLibrary()
        work()
        files.clear()
        paper.loadLibrary()
        assertFalse("po powrocie z ustawień lista już jest", paper.library.loading)
        assertEquals(1, paper.library.games.size)
        paper.prepare("rock", 2)
        work()
        assertEquals("Tej gry już nie ma. Wybierz inną.", paper.library.problem)
        paper.leave()
        paper.loadLibrary()
        work()
        assertEquals("nowe wejście to nowa lista", 0, paper.library.games.size)
    }

    @Test fun `od pierwszych lat można wrócić do wyboru`() {
        val paper = started()
        paper.chooseAgain()
        assertNull(paper.current)
        paper.prepare("rock", 3)
        work()
        assertEquals(3, paper.current!!.years.size)
    }

    @Test fun `liczba utworów po polsku`() {
        assertEquals(listOf("1 utwór", "2 utwory", "5 utworów", "12 utworów", "22 utwory", "837 utworów", "1054 utwory"), listOf(1, 2, 5, 12, 22, 837, 1054).map(::songCount))
    }
}
