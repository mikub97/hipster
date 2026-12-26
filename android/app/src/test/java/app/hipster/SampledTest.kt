package app.hipster

import com.google.gson.Gson
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

private const val HOST = "klucz-dj"

/** Zmyślone pary. Oryginał ma w tytule „Sekret”, a odpowiedź „Album” i „Raper”, więc łatwo sprawdzić, czy nic nie wycieka. */
fun samples(count: Int): SampleList {
    val pairs = (1..count).map {
        Sample(
            Song("oryginal$it", "Zespół $it", "Sekret $it", 1970 + it), it * 1_000L,
            Song("hiphop$it", "Raper $it, Gość", "Kawałek $it", 1990 + it), it * 100L,
            listOf("Raper $it", "MC $it"), listOf("Album $it"),
        )
    }
    return SampleList(pairs, Hints(pairs.map { it.artists.first() } + "Ktoś Inny", pairs.map { it.albums.first() } + "Coś Innego"))
}

/** „Who sampled?” przy całym stole, z zegarem przesuwanym ręcznie. */
class SampledTest {
    private var time = 0L
    private var keys = 0
    private val phone = FakePhone()
    private val list = samples(15)
    private val table = Table(HOST, phone, newKey = { "klucz-${++keys}" }, now = { time }, random = Random(3))

    private fun quiz(key: String? = HOST) = table.view(key).quiz!!
    private fun points() = table.view(HOST).players.map { it.points }
    private val pair get() = list.pairs.single { it.original.id == phone.commands.last { command -> command.startsWith("play oryginal") }.removePrefix("play ") }
    private fun best() = Guess(pair.artists.first(), pair.albums.first(), pair.song.year)
    private fun guess(key: String, guess: Guess, done: Boolean = true, round: Int = table.view(HOST).round) = table.guess(key, round, guess, done)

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

    /** Ola (DJ), Jan i Kuba, a pierwszy oryginał już gra. */
    private fun playing(rounds: Int = 5): List<String> {
        val all = listOf(table.join(HOST, "Ola"), table.join(null, "Jan"), table.join(null, "Kuba"))
        table.setMode(HOST, Mode.SAMPLED)
        table.useSamples(list)
        table.setRounds(HOST, rounds)
        all.forEach(table::startedWatching)
        table.start(HOST)
        table.music = Music.PLAYING
        return all
    }

    @Test fun `wybór trybu pobiera pary raz, a bez nich gra nie ruszy`() {
        table.join(HOST, "Ola")
        assertEquals(10, table.view(HOST).rounds)
        table.setMode(HOST, Mode.SAMPLED)
        table.setMode(HOST, Mode.SAMPLED)
        assertEquals(listOf("samples"), phone.commands)
        assertEquals(PairsView(loading = true), table.view(HOST).pairs)
        assertThrows(Refused::class.java) { table.start(HOST) }
        table.samplesFailed("Brak internetu.")
        assertEquals("Brak internetu.", table.view(HOST).pairs!!.problem)
        table.setMode(HOST, Mode.SAMPLED)
        table.useSamples(list)
        assertEquals(PairsView(count = 15), table.view(HOST).pairs)
        assertNull(table.view(null).pairs)
        table.setMode(HOST, Mode.MELODY)
        table.setRounds(HOST, 20)
        table.setMode(HOST, Mode.SAMPLED)
        assertEquals(2, phone.commands.count { it == "samples" })
        // Dwudziestu rund tu nie ma, więc zostaje pierwsza możliwość.
        assertEquals(5, table.view(HOST).rounds)
        table.setRounds(HOST, 20)
        assertEquals(5, table.view(HOST).rounds)
        table.start(HOST)
        assertEquals(Phase.GAME, table.view(HOST).phase)
    }

    @Test fun `gra oryginał od wskazanego miejsca, a po odsłonięciu hiphopowy utwór`() {
        val all = playing()
        assertEquals(pair.originalFrom, phone.from)
        assertTrue(quiz().started)
        all.forEach { guess(it, Guess(artist = "Raper 99")) }
        assertEquals("play ${pair.song.id}", phone.commands.last())
        assertEquals(pair.songFrom, phone.from)
        assertEquals(Music.LOADING, table.music)
        // Zegar odpowiadania już nie idzie, choć gra następny utwór.
        table.music = Music.PLAYING
        assertFalse(quiz().running)
        assertEquals(SongView("Raper ${pair.song.id.drop(6)}, Gość", pair.song.title, pair.song.year), quiz().card)
        assertEquals(pair.original.title, quiz().original!!.title)
        assertEquals(pair.albums.first(), quiz().album)
    }

    @Test fun `każda część liczy się osobno, a rok także z pomyłką`() {
        val pair = list.pairs[4]
        val year = pair.song.year
        fun hits(guess: Guess) = Hits.of(guess, pair).run { listOf(artist, album, this.year) }
        assertEquals(listOf(3, 2, 3), hits(Guess("Raper 5", "Album 5", year)))
        assertEquals(listOf(3, 0, 0), hits(Guess("mc  5", "Album 6")))
        assertEquals(listOf(0, 0, 0), hits(Guess()))
        assertEquals(listOf(0, 0, 0), hits(Guess("the", " . ", 0)))
        for ((off, points) in listOf(0 to 3, 1 to 2, -1 to 2, 2 to 1, -2 to 1, 3 to 1, -3 to 1, 4 to 0, -4 to 0)) assertEquals("$off", points, hits(Guess(year = year + off))[2])
    }

    @Test fun `nazwa liczy się bez względu na wielkość liter, kropki, znaki i The`() {
        val pair = list.pairs[0].copy(artists = listOf("The Żółty B.I.G. & Łoś"), albums = listOf("Kinematografia"))
        for (typed in listOf("The Żółty B.I.G. & Łoś", "zolty big and los", "ŻÓŁTY BIG & ŁOŚ")) assertEquals(typed, 3, Hits.of(Guess(artist = typed), pair).artist)
        for (typed in listOf("Żółty", "Łoś", "")) assertEquals(typed, 0, Hits.of(Guess(artist = typed), pair).artist)
    }

    @Test fun `premię dostaje pierwszy bezbłędny, a nie pierwszy w ogóle`() {
        val (ola, jan, kuba) = playing()
        guess(ola, best().copy(year = pair.song.year + 1))
        pass(3_000)
        guess(kuba, best())
        pass(3_000)
        guess(jan, best())
        assertEquals(listOf(7, 8, 10), points())
        assertEquals(listOf(0, 0, 2), quiz().results!!.map { it.hits!!.first })
    }

    @Test fun `przed odsłonięciem nikt, także DJ, nie dostaje odpowiedzi ani cudzych wpisów`() {
        val (ola, jan, kuba) = playing()
        guess(jan, Guess(artist = "Tajny wpis", year = 2001), done = false)
        guess(kuba, Guess(album = "Drugi tajny wpis"))
        val secrets = listOf("Sekret", "Zespół", "oryginal", "hiphop", "Raper", "Kawałek", "Album", "${pair.song.year}", "${pair.original.year}")
        for (key in listOf(ola, jan, kuba, null)) {
            val sent = Gson().toJson(table.view(key))
            for (secret in secrets) assertFalse("$key: $secret w $sent", secret in sent)
            assertEquals(key == jan, "Tajny wpis" in sent)
            assertEquals(key == kuba, "Drugi tajny wpis" in sent)
        }
        assertEquals(listOf(3), quiz(ola).answered)
        // Podpowiedzi są te same dla wszystkich i na całą grę, więc nie mówią nic o tej rundzie.
        assertEquals(16, table.hints().artists.size)
    }

    @Test fun `gdy pierwszy skończy, reszta ma dwadzieścia sekund, ale poddanie się nikogo nie pogania`() {
        val (ola, jan, _) = playing()
        pass(10_000)
        guess(ola, Guess())
        assertEquals(60_000, quiz().limit)
        guess(jan, Guess(artist = "Raper 99"))
        assertEquals(30_000, quiz().limit)
        pass(19_900)
        assertNull(quiz().card)
        pass(200)
        assertEquals(3, quiz().results!!.size)
        assertEquals(19_900L, quiz().nextIn)
    }

    @Test fun `pod koniec czasu pierwszy gotowy już go nie wydłuża`() {
        val (_, jan, _) = playing()
        pass(50_000)
        guess(jan, Guess(year = 1999))
        assertEquals(60_000, quiz().limit)
    }

    @Test fun `gdy czas minie, liczy się to, co ktoś zdążył wpisać, tylko bez premii`() {
        val (ola, jan, kuba) = playing()
        guess(jan, best().copy(album = ""), done = false)
        guess(jan, best(), done = false)
        assertEquals(best(), quiz(jan).guess)
        assertEquals(emptyList<Int>(), quiz(jan).answered)
        guess(kuba, Guess(), done = false)
        pass(60_000)
        assertEquals(listOf(0, 8, 0), points())
        val results = quiz().results!!
        assertEquals(listOf(null, best(), null), results.map { it.guess })
        guess(ola, best())
        assertEquals(listOf(0, 8, 0), points())
    }

    @Test fun `po „Gotowe” nic już nie można zmienić`() {
        val (_, jan, _) = playing()
        guess(jan, Guess(artist = "Raper 99"))
        guess(jan, best())
        guess(jan, best(), done = false)
        assertEquals("Raper 99", quiz(jan).guess!!.artist)
        assertEquals(listOf(2), quiz().answered)
    }

    @Test fun `pisanie nie budzi innych telefonów, a za długi tekst jest ucinany`() {
        val (_, jan, _) = playing()
        val version = table.view(HOST).version
        guess(jan, Guess(artist = "x".repeat(500)), done = false)
        assertEquals(version, table.view(HOST).version)
        assertEquals(80, quiz(jan).guess!!.artist.length)
    }

    @Test fun `pauza zatrzymuje zegar i wpisywanie`() {
        val (_, jan, _) = playing()
        pass(5_000)
        table.music = Music.PAUSED
        pass(100_000)
        guess(jan, best(), done = false)
        assertNull(quiz(jan).guess)
        table.music = Music.PLAYING
        assertEquals(5_000, quiz().elapsed)
        guess(jan, best(), done = false)
        assertEquals(best(), quiz(jan).guess)
    }

    @Test fun `pary się nie powtarzają, także w następnej partii, a na koniec jest ranking`() {
        val all = playing(rounds = 5)
        val heard = mutableListOf(pair.id)
        repeat(2) { game ->
            while (table.view(HOST).phase == Phase.GAME) {
                table.music = Music.PLAYING
                guess(all[1], best())
                guess(all[0], Guess())
                guess(all[2], Guess())
                table.next(HOST, table.view(HOST).round)
                if (table.view(HOST).phase == Phase.GAME) heard += pair.id
            }
            assertEquals(listOf(2), table.view(HOST).winners)
            assertEquals(listOf(0, 50, 0), points())
            if (game == 0) {
                table.again(HOST)
                assertEquals(Phase.LOBBY, table.view(HOST).phase)
                table.start(HOST)
                heard += pair.id
            }
        }
        assertEquals(10, heard.size)
        assertEquals(10, heard.distinct().size)
    }

    @Test fun `wyrzucona para nie wraca, punkty zostają, a DJ może zmienić zdanie`() {
        val (ola, jan, kuba) = playing(rounds = 10)
        val gone = pair
        table.drop(HOST, 1, gone = true)
        assertNull(quiz().dropped)
        listOf(jan, kuba, ola).forEach { guess(it, best()) }
        assertThrows(Refused::class.java) { table.drop(jan, 1, gone = true) }
        table.drop(HOST, 7, gone = true)
        assertEquals(false, quiz().dropped)
        table.drop(HOST, 1, gone = true)
        table.drop(HOST, 1, gone = true)
        assertEquals(true, quiz().dropped)
        table.drop(HOST, 1, gone = false)
        table.drop(HOST, 1, gone = true)
        assertEquals(listOf("drop ${gone.id}", "keep ${gone.id}", "drop ${gone.id}"), phone.commands.filter { "drop" in it || "keep" in it })
        assertEquals(listOf(8, 10, 8), points())
        assertEquals(14, table.view(HOST).pairs!!.count)
        // Trzy kolejne partie przejdą przez wszystkie pary co najmniej dwa razy.
        table.again(HOST)
        repeat(3) {
            table.start(HOST)
            while (table.view(HOST).phase == Phase.GAME) {
                assertFalse(pair.id == gone.id)
                table.music = Music.PLAYING
                listOf(ola, jan, kuba).forEach { guess(it, Guess()) }
                table.next(HOST, table.view(HOST).round)
            }
            table.again(HOST)
        }
    }

    @Test fun `utwór, którego Spotify nie zagra, zastępuje inny w tej samej rundzie`() {
        val (_, jan, _) = playing()
        val first = pair
        guess(jan, best())
        table.music = Music.FAILED
        table.replaceSong()
        assertFalse(first.id == pair.id)
        assertEquals(1, table.view(HOST).round)
        assertEquals(emptyList<Int>(), quiz(jan).answered)
        assertNull(quiz(jan).guess)
        assertEquals(60_000, quiz().limit)
    }

    @Test fun `gdy po odsłonięciu nie zagra hiphopowy utwór, gra idzie dalej`() {
        val all = playing()
        all.forEach { guess(it, Guess()) }
        table.music = Music.FAILED
        table.replaceSong()
        assertEquals("silence", phone.commands.last())
        pass(20_000)
        assertEquals(2, table.view(HOST).round)
    }

    @Test fun `po zamknięciu apki punkty i pary zostają, a przerwana runda ma nową parę`() {
        val all = playing()
        all.forEach { guess(it, best()) }
        table.next(HOST, 1)
        val heard = phone.commands.filter { it.startsWith("play oryginal") }
        val saved = Gson().fromJson(Gson().toJson(table.save()), SavedTable::class.java)
        val again = Table(HOST, phone, newKey = { "nowy" }, now = { time }, saved = saved)
        again.resume()
        val view = again.view(HOST)
        assertEquals(2, view.round)
        assertEquals(listOf(10, 8, 8), view.players.map { it.points })
        assertFalse(phone.commands.last() in heard)
        assertEquals(12, view.left)
        assertEquals("Who sampled?: Ola 10, Jan 8, Kuba 8", SavedGame(SavedGame.FORMAT, "kod", HOST, saved).summary())
        assertEquals(16, again.hints().artists.size)
    }

    @Test fun `ruchy z innych trybów nie psują gry`() {
        val (ola, jan, _) = playing()
        table.answer(jan, 1, 0)
        table.draw(ola)
        table.place(ola, 0)
        table.skip(HOST)
        assertEquals(emptyList<Int>(), quiz().answered)
        assertEquals(1, table.view(HOST).round)
    }
}
