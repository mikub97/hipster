package app.hipster

import com.google.gson.Gson
import java.io.File
import kotlin.math.abs
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

private const val HOST = "klucz-dj"

/** „Jaka to melodia?” przy całym stole, z zegarem przesuwanym ręcznie. */
class QuizTest {
    private var time = 0L
    private var keys = 0
    private val phone = FakePhone()
    private val deck = songs(1960..2020)
    private val table = Table(HOST, phone, newKey = { "klucz-${++keys}" }, now = { time }, random = Random(7))

    private fun view(key: String? = HOST) = table.view(key)
    private fun quiz(key: String? = HOST) = view(key).quiz!!
    private fun points() = view().players.map { it.points }
    private val drawn get() = phone.commands.last { it.startsWith("play") }.removePrefix("play ")
    private val song get() = deck.single { it.id == drawn }
    private fun right() = quiz().choices!!.indexOf(Choice(song.artist, song.title))
    private fun wrong() = (right() + 1) % 4

    /** Czas płynie, a telefon DJ-a budzi stół, kiedy ten o to prosił. */
    private fun pass(ms: Long) {
        val end = time + ms
        while (true) {
            val wake = phone.wake ?: break
            if (time + wake > end) break
            time += wake
            phone.wake = null
            table.tick()
        }
        phone.wake = phone.wake?.let { it - (end - time) }
        time = end
    }

    private fun answer(key: String, choice: Int) = table.answer(key, view().round, choice)

    /** Ola (DJ), Jan i Kuba przy stole, na którym właśnie zaczęła się pierwsza runda. */
    private fun threePlaying(): List<String> {
        val all = listOf(table.join(HOST, "Ola"), table.join(null, "Jan"), table.join(null, "Kuba"))
        table.useGame(GameInfo("proba", "Próba", deck.size), deck)
        table.setMode(HOST, Mode.MELODY)
        all.forEach(table::startedWatching)
        table.start(HOST)
        return all
    }

    private fun playing() = threePlaying().also { table.music = Music.PLAYING }

    @Test fun `punkty maleją równo od stu do pięćdziesięciu`() {
        assertEquals(listOf(100, 100, 88, 75, 51, 50), listOf(0L, 399L, 5_000L, 10_000L, 19_999L, 20_000L).map(Melody::worth))
    }

    @Test fun `odpowiedzi pojawiają się u wszystkich razem z muzyką, w tej samej kolejności`() {
        val all = threePlaying()
        assertEquals(Phase.GAME, view().phase)
        assertEquals(1, view().round)
        assertNull(view().turn)
        assertNull(quiz().choices)
        assertFalse(quiz().running)
        time += 30_000
        table.music = Music.PLAYING
        assertEquals(1, all.map { quiz(it).choices }.distinct().size)
        assertEquals(4, quiz().choices!!.distinct().size)
        assertEquals(0L, quiz().elapsed)
        assertTrue(right() >= 0)
    }

    @Test fun `szybsza dobra odpowiedź daje więcej, a zła nic`() {
        val (ola, jan, kuba) = playing()
        pass(2_000)
        answer(jan, right())
        pass(8_000)
        answer(ola, wrong())
        assertEquals(listOf(0, 0, 0), points())
        assertEquals(listOf(2, 1), quiz().answered)
        val choices = listOf(wrong(), right(), right())
        answer(kuba, right())
        assertEquals(listOf(0, 95, 75), points())
        assertEquals(song.year, quiz().card!!.year)
        assertEquals(listOf(1, 2, 3).zip(choices).map { (id, choice) -> RoundResult(id, points()[id - 1], choice) }, quiz().results)
    }

    @Test fun `przed odsłonięciem nikt, także DJ, nie dostaje odpowiedzi`() {
        val all = playing()
        repeat(9) {
            answer(all[1], right())
            answer(all[2], wrong())
            for (viewer in all + null) {
                val seen = Gson().toJson(view(viewer))
                val own = quiz(viewer)
                assertNull(own.right)
                assertNull(own.card)
                assertNull(own.results)
                assertNull(own.nextIn)
                assertFalse(seen, song.id in seen || "year" in seen || "\"points\":1" in seen && it == 0)
            }
            // Cudzy wybór też jest tajemnicą, bo można by odpisać.
            assertNull(quiz(all[0]).yours)
            assertEquals(wrong(), quiz(all[2]).yours)
            answer(all[0], 0)
            assertEquals(right(), quiz(all[1]).right)
            table.next(HOST, view().round)
            table.music = Music.PLAYING
        }
    }

    @Test fun `odpowiedzi nie da się zmienić, a dotknięcie z poprzedniej rundy się nie liczy`() {
        val (ola, jan, kuba) = playing()
        answer(jan, wrong())
        answer(jan, right())
        assertEquals(wrong(), quiz(jan).yours)
        answer(jan, 7)
        answer(ola, wrong())
        answer(kuba, wrong())
        table.answer(kuba, 1, right())
        assertEquals(listOf(0, 0, 0), points())
        table.next(HOST, 1)
        table.next(HOST, 1)
        assertEquals(2, view().round)
        table.music = Music.PLAYING
        table.answer(jan, 1, right())
        assertTrue(quiz().answered.isEmpty())
        table.answer("obcy", 2, right())
        table.answer(null, 2, right())
        assertTrue(quiz().answered.isEmpty())
    }

    @Test fun `po dwudziestu sekundach karta odsłania się sama, a po ośmiu rusza następny utwór`() {
        val (_, jan) = playing()
        answer(jan, right())
        val first = drawn
        pass(19_999)
        assertNull(quiz().card)
        pass(1)
        assertEquals(song.title, quiz().card!!.title)
        assertEquals(listOf(null, 100, null), quiz().results!!.map { it.points.takeIf { _ -> it.choice != null } })
        assertEquals(8_000L, quiz().nextIn)
        answer(HOST, right())
        assertEquals(0, points()[0])
        pass(7_999)
        assertEquals(1, view().round)
        pass(1)
        assertEquals(2, view().round)
        assertNotEquals(first, drawn)
        assertNull(quiz().choices)
        assertNull(quiz(jan).yours)
    }

    @Test fun `pauza zatrzymuje zegar i odpowiadanie`() {
        val (_, jan) = playing()
        pass(4_000)
        table.music = Music.PAUSED
        pass(60_000)
        assertEquals(4_000L, quiz().elapsed)
        assertFalse(quiz().running)
        assertEquals(4, quiz().choices!!.size)
        answer(jan, right())
        assertTrue(quiz().answered.isEmpty())
        table.music = Music.PLAYING
        pass(1_000)
        answer(jan, right())
        pass(20_000)
        assertEquals(Melody.worth(5_000), points()[1])
    }

    @Test fun `krótki utwór kończy się przed czasem, a runda i tak dobiega końca`() {
        playing()
        pass(5_000)
        table.music = Music.ENDED
        pass(14_999)
        assertNull(quiz().card)
        pass(1)
        assertEquals(20_000L, quiz().elapsed)
        assertEquals(song.year, quiz().card!!.year)
    }

    @Test fun `DJ może poczekać albo ruszyć od razu, inni nie`() {
        val all = playing()
        all.forEach { answer(it, 0) }
        assertThrows(Refused::class.java) { table.hold(all[1], 1) }
        assertThrows(Refused::class.java) { table.next(all[1], 1) }
        table.hold(HOST, 1)
        assertNull(quiz().nextIn)
        assertNull(phone.wake)
        pass(600_000)
        assertEquals(1, view().round)
        table.next(HOST, 1)
        assertEquals(2, view().round)
        // W trakcie odpowiadania nie ma czego przeskakiwać.
        table.next(HOST, 2)
        table.hold(HOST, 2)
        assertEquals(2, view().round)
    }

    @Test fun `na nieobecnego nikt nie czeka, a po powrocie może jeszcze odpowiedzieć`() {
        val (ola, jan, kuba) = playing()
        table.stoppedWatching(kuba)
        pass(1_000)
        answer(ola, wrong())
        answer(jan, right())
        assertNull(quiz().card)
        pass(Table.AWAY_MS)
        table.awaitChange(0, 0)
        assertEquals(song.year, quiz().card!!.year)
        table.next(HOST, 1)
        table.music = Music.PLAYING
        table.startedWatching(kuba)
        answer(kuba, right())
        answer(ola, wrong())
        answer(jan, wrong())
        assertEquals(100, points()[2])
    }

    @Test fun `spóźniony wchodzi od następnej rundy, a odejście nie zatrzymuje gry`() {
        val (ola, jan, kuba) = playing()
        val ewa = table.join(null, "Ewa")
        table.startedWatching(ewa)
        assertFalse(quiz(ewa).taking)
        assertTrue(quiz(jan).taking)
        answer(ewa, right())
        assertTrue(quiz().answered.isEmpty())
        answer(ola, right())
        answer(jan, right())
        table.remove(HOST, 3)
        assertEquals(listOf(1, 2), quiz().results!!.map { it.player })
        assertNull(view(kuba).you)
        table.next(HOST, 1)
        assertTrue(quiz(ewa).taking)
        assertEquals(listOf(100, 100, 0), points())
    }

    @Test fun `po ostatniej rundzie wygrywa najwięcej punktów, także remis, a potem można zagrać jeszcze raz`() {
        val all = playing()
        val heard = mutableSetOf<String>()
        repeat(10) { round ->
            assertTrue(heard.add(drawn))
            assertEquals(round + 1, view().round)
            answer(all[0], right())
            answer(all[1], right())
            answer(all[2], if (round < 9) right() else wrong())
            table.next(HOST, round + 1)
            if (round < 9) table.music = Music.PLAYING
        }
        assertEquals(Phase.OVER, view().phase)
        assertEquals(listOf(1, 2), view().winners)
        assertEquals(listOf(1_000, 1_000, 900), points())
        assertNull(phone.wake)
        table.again(HOST)
        assertNull(view().quiz)
        assertEquals("silence", phone.commands.last())
        table.start(HOST)
        assertEquals(listOf(0, 0, 0), points())
        // Utwory z poprzedniej partii nie wracają, dopóki wystarcza nowych.
        assertTrue(heard.add(drawn))
        assertEquals(deck.size - 11, view().left)
    }

    @Test fun `gdy nikt nie trafił, nikt nie wygrywa`() {
        playing()
        repeat(10) { round ->
            pass(20_000)
            table.next(HOST, round + 1)
            table.music = Music.PLAYING
        }
        assertEquals(Phase.OVER, view().phase)
        assertTrue(view().winners.isEmpty())
    }

    @Test fun `utwór, którego Spotify nie zagra, zastępuje inny w tej samej rundzie`() {
        val (ola) = playing()
        answer(ola, right())
        val broken = drawn
        table.music = Music.FAILED
        assertFalse(quiz().running)
        table.replaceSong()
        assertNotEquals(broken, drawn)
        assertEquals(1, view().round)
        assertTrue(quiz().answered.isEmpty())
        table.music = Music.PLAYING
        assertEquals(0L, quiz().elapsed)
        assertEquals(4, quiz().choices!!.size)
    }

    @Test fun `po zamknięciu apki punkty zostają, a przerwana runda zaczyna się z nowym utworem`() {
        val all = playing()
        answer(all[0], wrong())
        answer(all[1], right())
        answer(all[2], wrong())
        fun reopened(): Pair<Table, FakePhone> {
            val file = SavedGameFile(File.createTempFile("stol", ".json"))
            file.write(SavedGame(SavedGame.FORMAT, "kod", HOST, table.save()))
            val saved = file.read()!!
            assertEquals("Próba: Ola 0, Jan 100, Kuba 0", saved.summary())
            val phone = FakePhone()
            return Table(HOST, phone, { "nowy" }, { time }, saved = saved.table).also(Table::resume) to phone
        }
        // Odsłonięta runda już się liczy, więc rusza druga.
        reopened().let { (again, _) -> assertEquals(2, again.view(HOST).round) }
        table.next(HOST, 1)
        table.music = Music.PLAYING
        answer(all[2], right())
        val (again, phone) = reopened()
        assertEquals(2, again.view(HOST).round)
        assertNotEquals("play $drawn", phone.commands.single())
        assertEquals(listOf(0, 100, 0), again.view(HOST).players.map { it.points })
        assertTrue(again.view(all[2]).quiz!!.run { taking && answered.isEmpty() })
        again.music = Music.PLAYING
        assertEquals(4, again.view(HOST).quiz!!.choices!!.size)
    }

    @Test fun `fałszywe odpowiedzi są z podobnych lat i każda innego wykonawcy`() {
        val band = listOf("Broda, Igła", "Igła, Wąs", "broda", "Igła")
        val deck = songs(1950..2019) + band.mapIndexed { index, artist -> Song("zespol$index", artist, "Wspólny $index", 1985) }
        val song = deck.first { it.id == "zespol0" }
        repeat(200) { seed ->
            val question = Question.of(song, deck, Random(seed))
            val others = question.options - song
            assertEquals(song, question.options[question.right])
            assertEquals(3, others.map { it.artist.lowercase() }.distinct().size)
            assertTrue(others.none { it.artist.contains("Broda", true) || it.artist.contains("Igła") })
            assertTrue(others.all { abs(it.year - 1985) <= 6 })
        }
        assertEquals(4, (0 until 200).map { Question.of(song, deck, Random(it)).right }.distinct().size)
    }

    @Test fun `wśród odpowiedzi nie ma dwóch takich samych tytułów, także w innej wersji`() {
        val titles = listOf("Neon", "neon - Remastered 2011", "Neon (Live)", "Kawa", "Kawa - wersja z koncertu", "Rower", "Molo", "(Nie) Tramwaj", "Szalik")
        val deck = titles.mapIndexed { index, title -> Song("u$index", "Wykonawca $index", title, 1980 + index) }
        for (song in deck) repeat(50) { seed ->
            val shown = Question.of(song, deck, Random(seed)).options.map { it.title.lowercase().substringBefore(" - ").substringBefore(" (") }
            assertEquals(shown.toString(), 4, shown.distinct().size)
        }
    }

    @Test fun `tryb i liczbę utworów wybiera DJ przed grą, a za mała gra nie wystarczy`() {
        table.join(HOST, "Ola")
        val jan = table.join(null, "Jan")
        assertThrows(Refused::class.java) { table.setMode(jan, Mode.MELODY) }
        assertThrows(Refused::class.java) { table.setRounds(jan, 20) }
        table.setMode(HOST, Mode.MELODY)
        table.setRounds(HOST, 13)
        assertEquals(10, view().rounds)
        table.setRounds(HOST, 20)
        table.useGame(GameInfo("mala", "Mała", 7), songs(1960..1966))
        assertEquals("Ta gra ma za mało utworów różnych wykonawców.", assertThrows(Refused::class.java) { table.start(HOST) }.message)
        assertEquals(Phase.LOBBY, view().phase)
        table.useGame(GameInfo("srednia", "Średnia", 8), songs(1960..1967))
        table.start(HOST)
        table.setMode(HOST, Mode.AXIS)
        assertEquals(Mode.MELODY, view().mode)
        assertEquals(20, quiz().rounds)
        // Utworów jest mniej niż rund, więc gra kończy się wcześniej, zamiast się powtarzać.
        repeat(8) { round ->
            table.music = Music.PLAYING
            pass(20_000)
            table.next(HOST, round + 1)
        }
        assertEquals(Phase.OVER, view().phase)
    }

    @Test fun `ruchy z osi czasu nie psują gry na punkty`() {
        val (ola, jan) = playing()
        phone.commands.clear()
        table.draw(ola)
        table.aim(ola, 0)
        table.place(ola, 0)
        table.skip(HOST)
        table.toggleMusic(jan)
        assertTrue(phone.commands.isEmpty())
        assertEquals(1, view().round)
        table.toggleMusic(HOST)
        assertEquals(listOf("toggle"), phone.commands)
    }
}
