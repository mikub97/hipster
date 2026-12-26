package app.hipster

import java.net.Inet4Address
import java.net.InetAddress
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

private const val HOST = "klucz-dj"

/** Zapisuje, o co prosi stół. */
class FakePhone : HostPhone {
    val commands = mutableListOf<String>()
    var wake: Long? = null
    var from: Long? = null
    override fun play(trackId: String, whole: Boolean, from: Long?) { commands += "play $trackId"; this.from = from }
    override fun wake(ms: Long?) { wake = ms }
    override fun toggle() { commands += "toggle" }
    override fun restart() { commands += "restart" }
    override fun silence() { commands += "silence" }
    override fun loadLibrary() { commands += "library" }
    override fun loadGame(id: String) { commands += "load $id" }
    override fun loadSamples() { commands += "samples" }
    override fun dropPair(id: String, gone: Boolean) { commands += (if (gone) "drop " else "keep ") + id }
}

/** Zmyślone karty: tytuł zawiera rok, więc łatwo sprawdzić, czy nic nie wycieka. */
fun songs(years: Iterable<Int>) = years.mapIndexed { index, year -> Song("utwor$index", "Wykonawca $index", "Tytuł $index z $year", year) }

class TableTest {
    private var time = 0L
    private var keys = 0
    private val phone = FakePhone()
    private val table = Table(HOST, phone, newKey = { "klucz-${++keys}" }, now = { time }, random = Random(7))
    private fun names() = table.view(HOST).players.map { it.name }
    private fun refusal(action: () -> Unit) = assertThrows(Refused::class.java, action).message

    @Test fun `kolejka to kolejność dołączania`() {
        table.join(HOST, "Ola")
        table.join(null, "Jan")
        table.join(null, "Kuba")
        assertEquals(listOf("Ola", "Jan", "Kuba"), names())
        assertEquals(listOf(true, false, false), table.view(null).players.map { it.isHost })
    }

    @Test fun `gracz widzi siebie, ale nie klucze ani link`() {
        table.invite = "http://192.168.1.5:8080/#kod"
        table.join(HOST, "Ola")
        val jan = table.join(null, "Jan")
        assertEquals(2, table.view(jan).you)
        assertFalse(table.view(jan).isHost)
        assertNull(table.view(jan).invite)
        assertNull(table.view(null).you)
        assertEquals("http://192.168.1.5:8080/#kod", table.view(HOST).invite)
        val seen = com.google.gson.Gson().toJson(table.view(jan))
        assertFalse(seen, jan in seen || HOST in seen)
    }

    @Test fun `imię bez zbędnych spacji i nie dłuższe niż limit`() {
        table.join(null, "  Anna   Maria  ")
        table.join(null, "Wolfgang Amadeusz Mozart")
        assertEquals(listOf("Anna Maria", "Wolfgang Amadeus"), names())
        assertEquals("Wpisz swoje imię.", refusal { table.join(null, "   ") })
    }

    @Test fun `drugie takie samo imię tylko wtedy, gdy pierwszej osoby nie ma`() {
        val first = table.join(null, "Ola")
        assertEquals("Przy stole już jest ola. Wpisz inne imię.", refusal { table.join(null, "ola") })
        time += Table.AWAY_MS + 1
        val second = table.join(null, "ola")
        assertNotEquals(first, second)
        assertNull(table.view(first).you)
        assertEquals(1, table.view(second).you)
        assertEquals(1, table.view(HOST).players.size)
    }

    @Test fun `nikt nie siądzie na miejsce DJ-a`() {
        table.join(HOST, "Ola")
        time += Table.AWAY_MS + 1
        refusal { table.join(null, "Ola") }
    }

    @Test fun `ponowne dołączenie z tym samym kluczem zmienia imię`() {
        val key = table.join(null, "Jam")
        assertEquals(key, table.join(key, "Jan"))
        assertEquals(listOf("Jan"), names())
    }

    @Test fun `najwyżej dziesięć osób`() {
        repeat(Table.MAX_PLAYERS) { table.join(null, "Gracz $it") }
        assertEquals("Przy stole jest już 10 osób.", refusal { table.join(null, "Spóźniony") })
    }

    @Test fun `DJ zmienia kolejkę i zabiera graczy, inni nie mogą`() {
        table.join(HOST, "Ola")
        val jan = table.join(null, "Jan")
        val kuba = table.join(null, "Kuba")
        table.move(HOST, 3, later = false)
        assertEquals(listOf("Ola", "Kuba", "Jan"), names())
        table.move(HOST, 1, later = false)
        table.move(HOST, 2, later = true)
        assertEquals(listOf("Ola", "Kuba", "Jan"), names())
        refusal { table.move(jan, 2, later = false) }
        refusal { table.remove(jan, 3) }
        refusal { table.remove(HOST, 1) }
        table.remove(jan, 2)
        table.remove(HOST, 3)
        assertEquals(listOf("Ola"), names())
        assertNull(table.view(kuba).you)
    }

    @Test fun `nieobecny jest dopiero po chwili bez zapytań`() {
        val key = table.join(null, "Jan")
        fun away(): Boolean {
            table.awaitChange(0, 0)
            return table.view(null).players.single().away
        }
        table.startedWatching(key)
        time += 60_000
        assertFalse(away())
        table.stoppedWatching(key)
        time += Table.AWAY_MS
        assertFalse(away())
        time += 1
        assertTrue(away())
        table.startedWatching(key)
        assertFalse(away())
    }

    @Test fun `każda zmiana budzi czekających, a powtórzenie niczego nie zmienia`() {
        val version = table.view(null).version
        assertFalse(table.awaitChange(version, 0))
        table.invite = "a"
        assertTrue(table.awaitChange(version, 0))
        val next = table.view(null).version
        table.invite = "a"
        assertFalse(table.awaitChange(next, 0))
    }

    // Rozgrywka

    private fun view(key: String? = HOST) = table.view(key)
    private fun cards(id: Int) = view().players.single { it.id == id }.cards.map { it.year }
    private val drawn get() = phone.commands.last { it.startsWith("play") }.removePrefix("play ")

    /** Trzy osoby i gra z podanych lat. Zwraca klucze w kolejności. */
    private fun threeAtTable(years: Iterable<Int> = 1960..2020, goal: Int = 10): List<String> {
        val all = listOf(table.join(HOST, "Ola"), table.join(null, "Jan"), table.join(null, "Kuba"))
        table.useGame(GameInfo("proba", "Próba", years.count()), songs(years))
        table.setGoal(HOST, goal)
        table.start(HOST)
        return all
    }

    private val deck = songs(1960..2020)
    private fun yearOf(id: String) = deck.single { it.id == id }.year

    /** Kładzie wylosowaną kartę dobrze albo źle. Zwraca, czy w ogóle dało się tak zrobić. */
    private fun play(key: String, good: Boolean): Boolean {
        table.draw(key)
        val mine = cards(view(key).you!!)
        val year = yearOf(drawn)
        val gap = (0..mine.size).firstOrNull { gap -> good == ((gap == 0 || mine[gap - 1] <= year) && (gap == mine.size || year <= mine[gap])) }
        table.place(key, gap ?: 0)
        return gap != null
    }

    @Test fun `karta pasuje na początku, w środku i na końcu, a ten sam rok z obu stron`() {
        val axis = songs(listOf(1970, 1985, 1985, 2000))
        fun good(year: Int) = (0..4).filter { fits(axis, it, year) }
        assertEquals(listOf(0), good(1950))
        assertEquals(listOf(0, 1), good(1970))
        assertEquals(listOf(1), good(1980))
        assertEquals(listOf(1, 2, 3), good(1985))
        assertEquals(listOf(4), good(2020))
        assertEquals(listOf(0), (0..0).filter { fits(emptyList(), it, 1999) })
    }

    @Test fun `na start każdy ma jedną kartę, a zaczyna pierwszy w kolejce`() {
        val (_, jan) = threeAtTable()
        assertEquals(listOf(1, 1, 1), view().players.map { it.cards.size })
        assertEquals(Phase.GAME, view().phase)
        assertEquals(1, view().turn)
        assertEquals(58, view().left)
        table.draw(jan)
        assertFalse(view().listening)
        assertTrue(phone.commands.none { it.startsWith("play") })
    }

    @Test fun `przed odsłonięciem nikt, także DJ, nie dostaje odpowiedzi`() {
        val keys = threeAtTable()
        repeat(12) { turn ->
            val key = keys[turn % 3]
            table.draw(key)
            table.aim(key, 1)
            val year = yearOf(drawn)
            val song = deck.single { it.id == drawn }
            for (viewer in keys + null) {
                val seen = com.google.gson.Gson().toJson(view(viewer))
                assertTrue(view(viewer).listening)
                assertNull(view(viewer).reveal)
                assertFalse(seen, song.title in seen || song.id in seen || "\"year\":$year" in seen || "utwor" in seen)
            }
            table.place(key, 0)
            assertEquals(year, view().reveal!!.card.year)
        }
    }

    @Test fun `dobra karta zostaje na osi, zła odpada, a kolej idzie dalej`() {
        val (ola, jan) = threeAtTable()
        assertTrue(play(ola, good = true))
        assertEquals(2, cards(1).size)
        assertEquals(cards(1).sorted(), cards(1))
        assertTrue(view().reveal!!.fits)
        assertEquals(view().reveal!!.card.year, cards(1)[view().reveal!!.gap])
        assertEquals(2, view().turn)
        assertTrue(play(jan, good = false))
        assertEquals(1, cards(2).size)
        assertFalse(view().reveal!!.fits)
        assertEquals(3, view().turn)
    }

    @Test fun `miejsce, nad którym ktoś się zastanawia, widzą wszyscy`() {
        val (ola, jan, kuba) = threeAtTable()
        table.aim(ola, 0)
        assertNull(view(kuba).gap)
        table.draw(ola)
        table.aim(ola, 1)
        assertEquals(1, view(kuba).gap)
        table.aim(jan, 0)
        table.aim(ola, 2)
        table.aim(ola, -1)
        assertEquals(1, view(kuba).gap)
    }

    @Test fun `powtórzone i cudze dotknięcia niczego nie psują`() {
        val (ola, jan) = threeAtTable()
        table.draw(ola)
        table.draw(ola)
        assertEquals(1, phone.commands.count { it.startsWith("play") })
        table.place(jan, 0)
        table.place(ola, 5)
        assertTrue(view().listening)
        table.place(ola, 0)
        table.place(ola, 0)
        assertEquals(2, view().turn)
        refusal { table.start(jan) }
        refusal { table.skip(jan) }
        refusal { table.again(jan) }
        refusal { table.pick(jan, "proba") }
        refusal { table.setGoal(jan, 5) }
        refusal { table.openLibrary(jan) }
    }

    @Test fun `wygrywa pierwsza osoba z pięcioma kartami, a potem można zagrać jeszcze raz`() {
        val keys = threeAtTable(goal = 5)
        var turn = 0
        while (view().phase == Phase.GAME) {
            play(keys[turn % 3], good = turn % 3 == 1)
            assertTrue(++turn < 20)
        }
        assertEquals(listOf(2), view().winners)
        assertEquals(5, cards(2).size)
        assertNull(view().turn)
        assertNotNull(view().reveal)
        val left = view().left
        table.again(HOST)
        assertEquals("silence", phone.commands.last())
        assertEquals(Phase.LOBBY, view().phase)
        assertTrue(view().players.all { it.cards.isEmpty() })
        table.start(HOST)
        // Karty z poprzedniej partii nie wracają, dopóki wystarcza nowych.
        assertEquals(left - 3, view().left)
        table.again(HOST)
        table.setGoal(HOST, 10)
        repeat(6) {
            table.start(HOST)
            table.again(HOST)
        }
        table.start(HOST)
        assertTrue(view().left >= 27)
    }

    @Test fun `gdy karty się skończą, wygrywa największa oś, także remis`() {
        val (ola, jan, kuba) = threeAtTable(1960..1964)
        assertEquals(2, view().left)
        play(ola, good = true)
        assertEquals("Karty się skończyły. Dosiądź się do następnej partii.", run {
            table.draw(jan)
            refusal { table.join(null, "Późny") }
        })
        table.place(jan, 0)
        assertEquals(Phase.OVER, view().phase)
        val most = view().players.maxOf { it.cards.size }
        assertEquals(view().players.filter { it.cards.size == most }.map { it.id }, view().winners)
        table.draw(kuba)
        assertFalse(view().listening)
    }

    @Test fun `spóźniony gracz dostaje kartę i siada na końcu, a na koniec stosu nic się nie psuje`() {
        val (ola) = threeAtTable(1960..1964)
        table.join(null, "Zofia")
        table.join(null, "Ewa")
        assertEquals(listOf(1, 1, 1, 1, 1), view().players.map { it.cards.size })
        assertEquals(0, view().left)
        table.draw(ola)
        assertEquals(Phase.OVER, view().phase)
        assertEquals(5, view().winners.size)
        assertTrue(phone.commands.none { it.startsWith("play") })
    }

    @Test fun `DJ pomija nieobecnego, a odejście w swojej kolejce nie zatrzymuje gry`() {
        val (ola, jan, kuba) = threeAtTable()
        play(ola, good = true)
        table.draw(jan)
        table.skip(HOST)
        assertEquals("silence", phone.commands.last())
        assertEquals(3, view().turn)
        assertFalse(view().listening)
        table.draw(kuba)
        table.remove(HOST, 3)
        assertEquals(1, view().turn)
        assertFalse(view().listening)
        table.remove(HOST, 2)
        play(ola, good = false)
        assertEquals(1, view().turn)
    }

    @Test fun `gracz wraca ze swoją osią`() {
        val (ola, jan) = threeAtTable()
        play(ola, good = true)
        play(jan, good = true)
        val before = cards(2)
        time += Table.AWAY_MS + 1
        val again = table.join(null, "Jan")
        assertEquals(2, view(again).you)
        assertEquals(before, cards(2))
        assertNull(view(jan).you)
    }

    @Test fun `po zamknięciu apki gra wraca dokładnie w to samo miejsce, a muzyka rusza`() {
        val keys = threeAtTable()
        play(keys[0], good = true)
        play(keys[1], good = false)
        table.draw(keys[2])
        table.aim(keys[2], 1)
        val song = drawn
        val before = keys.map(::view)
        val file = SavedGameFile(java.io.File.createTempFile("stol", ".json"))
        file.write(SavedGame(SavedGame.FORMAT, "kod", HOST, table.save()))
        val saved = file.read()!!
        assertEquals("Próba: Ola 2, Jan 1, Kuba 1", saved.summary())
        val phone = FakePhone()
        val again = Table(HOST, phone, { "nowy" }, { 900_000 }, saved = saved.table)
        keys.forEachIndexed { index, key ->
            val after = again.view(key)
            assertTrue(after.version > before[index].version)
            assertEquals(before[index].copy(version = 0, music = Music.NONE), after.copy(version = 0))
        }
        again.resume()
        assertEquals(listOf("play $song"), phone.commands)
        // Dalej gra się normalnie, a wylosowana wcześniej karta nie wraca na stos.
        again.place(keys[2], 0)
        assertEquals(1, again.view(HOST).turn)
        again.resume()
        assertEquals(1, phone.commands.size)
        val left = again.view(HOST).left
        again.draw(keys[0])
        assertEquals(left - 1, again.view(HOST).left)
        assertEquals("Późny", again.view(again.join(null, "Późny")).players.last().name)
    }

    @Test fun `nie proponuje powrotu do pustego stołu, starej gry ani popsutego pliku`() {
        var time = 0L
        val path = java.io.File.createTempFile("stol", ".json")
        val file = SavedGameFile(path, now = { path.lastModified() + time })
        fun write(format: Int = SavedGame.FORMAT) = file.write(SavedGame(format, "kod", HOST, table.save()))
        assertNull(file.read())
        table.join(HOST, "Ola")
        write()
        assertNull(file.read())
        table.join(null, "Jan")
        write()
        assertNotNull(file.read())
        time = 25 * 60 * 60 * 1_000L
        assertNull(file.read())
        time = 0
        write(format = 0)
        assertNull(file.read())
        for (broken in listOf("", "{", "[]", "7", "{}")) {
            path.writeText(broken)
            assertNull(broken, file.read())
        }
        file.delete()
        assertNull(file.read())
    }

    @Test fun `muzyką sterują DJ, osoba na ruchu i ta, której utwór gra`() {
        val (ola, jan, kuba) = threeAtTable()
        play(ola, good = true)
        phone.commands.clear()
        table.toggleMusic(ola)
        table.toggleMusic(jan)
        table.toggleMusic(kuba)
        table.restartMusic(null)
        assertEquals(listOf("toggle", "toggle"), phone.commands)
        table.draw(jan)
        table.toggleMusic(ola)
        table.restartMusic(jan)
        assertEquals(listOf("toggle", "restart"), phone.commands.takeLast(2))
    }

    @Test fun `utwór, którego Spotify nie zagra, zastępuje inny dla tej samej osoby`() {
        val (ola) = threeAtTable()
        table.draw(ola)
        table.aim(ola, 1)
        val broken = drawn
        table.replaceSong()
        assertNotEquals(broken, drawn)
        assertEquals(1, view().turn)
        assertNull(view().gap)
        assertEquals(2, view().round)
        table.place(ola, 0)
        table.replaceSong()
        assertEquals("silence", phone.commands.last())
        assertEquals(2, view().turn)
    }

    @Test fun `lata są losowane po równo, choćby jednych było dużo więcej`() {
        val years = List(60) { 1999 } + (1961..1970)
        var common = 0
        repeat(200) { seed ->
            val table = Table(HOST, FakePhone(), { "k" }, { 0 }, Random(seed))
            table.join(HOST, "Ola")
            table.useGame(GameInfo("proba", "Próba", 70), songs(years))
            table.start(HOST)
            if (table.view(null).players.single().cards.single().year == 1999) common++
        }
        // Bez wyrównania byłoby około 170 na 200.
        assertTrue("$common", common in 5..40)
    }

    @Test fun `bez gry albo z za małą grą nie da się zacząć`() {
        table.join(HOST, "Ola")
        table.join(null, "Jan")
        assertEquals("Najpierw wybierz grę.", refusal { table.start(HOST) })
        table.useGame(GameInfo("mala", "Mała", 2), songs(1960..1961))
        assertEquals("Ta gra ma za mało kart dla tylu osób.", refusal { table.start(HOST) })
    }

    @Test fun `wybór gry widzi tylko DJ, a w trakcie partii gra się nie zmienia`() {
        val jan = table.join(null, "Jan")
        table.openLibrary(HOST)
        assertTrue(view().library!!.loading)
        table.showLibrary(Library(listOf(GameInfo("rock", "Rock", 97))))
        assertNull(view(jan).library)
        table.pick(HOST, "rock")
        assertEquals(listOf("library", "load rock"), phone.commands)
        table.libraryFailed("Brak internetu.")
        assertEquals(Library(listOf(GameInfo("rock", "Rock", 97)), problem = "Brak internetu."), view().library)
        table.useGame(GameInfo("rock", "Rock", 61), songs(1960..2020))
        assertEquals("Rock", view(jan).game!!.name)
        table.setGoal(HOST, 7)
        assertEquals(10, view().goal)
        table.start(HOST)
        table.pick(HOST, "inna")
        table.useGame(GameInfo("inna", "Inna", 5), songs(1960..1964))
        assertEquals("rock", view().game!!.id)
        assertEquals("load rock", phone.commands.last())
    }

    private fun at(card: String, address: String) = NetworkAddress(card, InetAddress.getByName(address) as Inet4Address)

    @Test fun `adres dla graczy to hotspot albo Wi-Fi, nigdy sieć komórkowa`() {
        val mobile = at("rmnet_data2", "10.120.3.4")
        val home = at("wlan0", "192.168.1.5")
        val hotspot = at("swlan0", "192.168.43.1")
        val vpn = at("tun0", "10.8.0.2")
        val known = setOf("wlan0")
        assertEquals("192.168.1.5", pickAddress(listOf(at("lo", "127.0.0.1"), mobile, vpn, home), setOf("rmnet_data2", "tun0"), known))
        assertEquals("192.168.43.1", pickAddress(listOf(home, mobile, hotspot), setOf("rmnet_data2"), known))
        assertNull(pickAddress(listOf(mobile, vpn, at("eth9", "10.0.0.1")), setOf("eth9"), emptySet()))
        assertNull(pickAddress(listOf(at("wlan0", "100.64.0.3")), emptySet(), known))
    }
}
