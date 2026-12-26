package app.hipster

import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val A = "spotify:track:A"
private const val B = "spotify:track:B"
private const val OTHER = "spotify:track:inny"
private const val DURATION = 200_000L

private class FakeTimer : Timer {
    var time = 0L
    private val tasks = linkedMapOf<String, Pair<Long, () -> Unit>>()

    override fun now() = time
    override fun schedule(key: String, delayMs: Long, action: () -> Unit) { tasks[key] = time + delayMs to action }
    override fun cancel(key: String) { tasks.remove(key) }

    fun advance(ms: Long) {
        val end = time + ms
        while (true) {
            val (key, task) = tasks.entries.filter { it.value.first <= end }.minByOrNull { it.value.first } ?: break
            tasks.remove(key)
            time = maxOf(time, task.first)
            task.second()
        }
        time = end
    }
}

/** Udaje aplikację Spotify z włączonym autoodtwarzaniem: po utworze sama gra następny. */
private class FakeSpotify(val timer: FakeTimer) : Player {
    lateinit var listener: Player.Listener
    val commands = mutableListOf<String>()
    var uri: String? = null
    var paused = true
    private var position = 0L
    private var since = 0L
    var connectResult: () -> Unit = { accept() }
    var substitute: String? = null
    var silent = false

    override var isConnected = false
    override var crossfadeMs = 0L
    val positionMs get() = if (paused) position else position + timer.time - since

    fun accept() {
        isConnected = true
        listener.onConnected()
        report()
    }
    fun report() { uri?.let { if (isConnected) listener.onState(PlayerState(it, paused, positionMs, DURATION)) } }
    private fun set(uri: String?, paused: Boolean, position: Long) {
        this.uri = uri
        this.paused = paused
        this.position = position
        since = timer.time
        // Spotify samo przechodzi dalej, gdy nikt go nie zatrzyma.
        if (paused) timer.cancel("spotify") else timer.schedule("spotify", DURATION - position) { set(OTHER, false, 0) }
        report()
    }

    override fun connect() { commands += "connect"; if (!isConnected) connectResult() }
    override fun disconnect() { commands += "disconnect"; isConnected = false }
    override fun play(uri: String) {
        commands += "play $uri"
        if (silent) return
        val actual = substitute ?: uri
        timer.schedule("load", 200) { set(actual, true, 0); set(actual, false, 0) }
    }
    override fun pause() { commands += "pause"; set(uri, true, positionMs) }
    override fun resume() { commands += "resume"; set(uri, false, positionMs) }
    override fun seekTo(positionMs: Long) { commands += "seek $positionMs"; set(uri, paused, positionMs) }
    fun userPlays(uri: String) = set(uri, false, 0)
    fun userPauses() = set(uri, true, positionMs)
}

class GameTest {
    private val timer = FakeTimer()
    private val spotify = FakeSpotify(timer)
    private var settings = Settings()
    private var online = true
    private var consentAsked = 0
    private val states = mutableListOf<GameState>()
    private val state get() = states.last()
    private val game = Game(spotify, timer, { settings }, { online }, { consentAsked++ }, Random(1)) { states += it }
        .also { spotify.listener = it }

    private fun start(uri: String = A) {
        game.scan(uri)
        timer.advance(300)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `puszcza utwor od razu po skanie i nie miga pauza przy wczytywaniu`() {
        game.shown()
        start()
        assertEquals(listOf(GameState.Starting(), GameState.Playing), states)
        assertEquals(A, spotify.uri)
    }

    @Test fun `zatrzymuje na koncu, zanim Spotify przejdzie do nastepnego`() {
        start()
        timer.advance(DURATION + 60_000)
        assertEquals(GameState.Stopped(StopReason.END), state)
        assertEquals(A, spotify.uri)
        assertTrue(spotify.paused)
        assertTrue(spotify.positionMs in DURATION - 1_000..<DURATION)
    }

    @Test fun `przy przenikaniu utworow zatrzymuje wczesniej`() {
        spotify.crossfadeMs = 5_000
        start()
        timer.advance(DURATION)
        assertTrue(spotify.positionMs <= DURATION - 5_000)
    }

    @Test fun `pauza przesuwa koniec, a wznowienie go nie gubi`() {
        start()
        timer.advance(100_000)
        game.toggle()
        assertEquals(GameState.Stopped(StopReason.PAUSE), state)
        timer.advance(500_000)
        game.toggle()
        assertEquals(GameState.Playing, state)
        timer.advance(50_000)
        assertEquals(GameState.Playing, state)
        timer.advance(100_000)
        assertEquals(GameState.Stopped(StopReason.END), state)
        assertEquals(A, spotify.uri)
    }

    @Test fun `gdy Spotify mimo wszystko przejdzie dalej, ucisza je`() {
        start()
        spotify.userPlays(OTHER)
        assertTrue(spotify.paused)
        assertEquals(GameState.Stopped(StopReason.END), state)
        // „Graj” wraca do utworu z karty, a nie do tego, który jest włączony.
        game.toggle()
        timer.advance(300)
        assertEquals(A, spotify.uri)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `od poczatku dziala w trakcie, po pauzie i po koncu`() {
        start()
        timer.advance(50_000)
        game.restart()
        assertEquals(0, spotify.positionMs)
        assertEquals(GameState.Playing, state)
        game.toggle()
        game.restart()
        assertFalse(spotify.paused)
        timer.advance(DURATION)
        assertEquals(GameState.Stopped(StopReason.END), state)
        game.restart()
        timer.advance(2_000)
        assertEquals(GameState.Playing, state)
        assertEquals(2_000, spotify.positionMs)
    }

    @Test fun `limit zatrzymuje po 30 sekundach, a graj pozwala sluchac dalej`() {
        settings = Settings(length = PlayLength.HALF_MINUTE)
        start()
        timer.advance(29_000)
        assertEquals(GameState.Playing, state)
        timer.advance(2_000)
        assertEquals(GameState.Stopped(StopReason.LIMIT), state)
        assertEquals(30_000, spotify.positionMs)
        game.toggle()
        timer.advance(60_000)
        assertEquals(GameState.Playing, state)
        game.restart()
        timer.advance(31_000)
        assertEquals(GameState.Stopped(StopReason.LIMIT), state)
    }

    @Test fun `losowy start zostawia miejsce na caly fragment, a od poczatku go cofa`() {
        settings = Settings(randomStart = true, length = PlayLength.MINUTE)
        start()
        val from = spotify.commands.single { it.startsWith("seek") }.removePrefix("seek ").toLong()
        assertTrue(from in 1..DURATION - 60_000)
        timer.advance(59_000)
        assertEquals(GameState.Playing, state)
        timer.advance(2_000)
        assertEquals(GameState.Stopped(StopReason.LIMIT), state)
        assertEquals(from + 60_000, spotify.positionMs)
        game.restart()
        assertEquals(0, spotify.positionMs)
        timer.advance(61_000)
        assertEquals(60_000, spotify.positionMs)
    }

    @Test fun `dziesiec kart z rzedu, takze z blokada ekranu`() {
        game.shown()
        repeat(10) { number ->
            val card = "spotify:track:$number"
            start(card)
            assertEquals(card, spotify.uri)
            timer.advance(20_000)
            if (number % 3 == 0) {
                game.hidden()
                timer.advance(60_000)
                game.shown()
                assertEquals(GameState.Playing, state)
            }
            game.nextCard()
            assertEquals(GameState.Scanning, state)
            assertTrue(spotify.paused)
            assertEquals(card, game.lastCard)
            timer.advance(3_000)
        }
        assertEquals(10, spotify.commands.count { it.startsWith("play") })
    }

    @Test fun `utwor konczy sie takze przy zablokowanym ekranie, a potem polaczenie znika`() {
        start()
        game.hidden()
        timer.advance(DURATION + 10_000)
        assertEquals(GameState.Stopped(StopReason.END), state)
        assertEquals(A, spotify.uri)
        assertFalse(spotify.isConnected)
        game.shown()
        game.nextCard()
        start(B)
        assertEquals(B, spotify.uri)
    }

    @Test fun `ukryty skaner nie trzyma polaczenia`() {
        game.shown()
        assertTrue(spotify.isConnected)
        game.hidden()
        assertFalse(spotify.isConnected)
    }

    @Test fun `ta sama karta drugi raz gra od poczatku`() {
        start()
        timer.advance(150_000)
        game.nextCard()
        timer.advance(2_000)
        start()
        timer.advance(1_000)
        assertTrue(spotify.positionMs < 3_000)
    }

    @Test fun `inne wydanie podstawione przez Spotify jest nasze, a muzyka sprzed gry nie`() {
        spotify.userPlays(OTHER)
        spotify.substitute = B
        start()
        assertEquals(B, spotify.uri)
        timer.advance(DURATION)
        assertEquals(GameState.Stopped(StopReason.END), state)
    }

    @Test fun `muzyka wlaczona przed gra nie udaje utworu z karty`() {
        spotify.userPlays(OTHER)
        spotify.silent = true
        game.scan(A)
        timer.advance(5_000)
        assertEquals(GameState.Starting(), state)
        timer.advance(6_000)
        assertEquals(Problem.UNAVAILABLE, (state as GameState.Failed).problem)
    }

    @Test fun `bez internetu mowi o internecie`() {
        online = false
        spotify.silent = true
        game.scan(A)
        timer.advance(11_000)
        assertEquals(Problem.NO_INTERNET, (state as GameState.Failed).problem)
        online = true
        spotify.silent = false
        game.retry()
        timer.advance(300)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `zerwane polaczenie wraca samo i nie zaczyna utworu od nowa`() {
        start()
        timer.advance(40_000)
        spotify.isConnected = false
        game.onConnectionLost()
        assertEquals(GameState.Starting(reconnecting = true), state)
        timer.advance(1_500)
        assertEquals(GameState.Playing, state)
        assertEquals(1, spotify.commands.count { it.startsWith("play") })
        timer.advance(DURATION)
        assertEquals(GameState.Stopped(StopReason.END), state)
        assertEquals(A, spotify.uri)
    }

    @Test fun `po trzech nieudanych probach zglasza zerwane polaczenie`() {
        start()
        spotify.isConnected = false
        spotify.connectResult = { game.onConnectionLost() }
        game.onConnectionLost()
        timer.advance(20_000)
        assertEquals(Problem.CONNECTION_LOST, (state as GameState.Failed).problem)
        assertEquals(4, spotify.commands.count { it == "connect" })
    }

    @Test fun `pyta o zgode raz i po niej gra`() {
        spotify.connectResult = { game.onConsentNeeded() }
        game.shown()
        assertEquals(0, consentAsked)
        game.scan(A)
        assertEquals(1, consentAsked)
        game.hidden()
        game.shown()
        assertEquals(1, consentAsked)
        spotify.connectResult = { spotify.accept() }
        game.consentAnswered(true, "")
        timer.advance(300)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `odmowa zgody i odrzucenie mimo zgody maja osobne komunikaty`() {
        spotify.connectResult = { game.onConsentNeeded() }
        game.scan(A)
        game.consentAnswered(false, "")
        assertEquals(Problem.NO_CONSENT, (state as GameState.Failed).problem)
        game.retry()
        assertEquals(2, consentAsked)
        game.consentAnswered(true, "")
        assertEquals(Problem.REJECTED, (state as GameState.Failed).problem)
    }

    @Test fun `po naprawieniu problemu probuje sam, a po zwyklym powrocie nie`() {
        spotify.connectResult = { game.onProblem(Problem.NOT_LOGGED_IN, "") }
        game.scan(A)
        assertEquals(Problem.NOT_LOGGED_IN, (state as GameState.Failed).problem)
        spotify.connectResult = { spotify.accept() }
        game.hidden()
        game.shown()
        assertTrue(state is GameState.Failed)
        game.fixStarted()
        game.hidden()
        game.shown()
        timer.advance(300)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `klopoty z polaczeniem przy skanerze nikomu nie przeszkadzaja`() {
        spotify.connectResult = { game.onProblem(Problem.NO_SPOTIFY, "") }
        game.shown()
        assertTrue(states.isEmpty())
        game.scan(A)
        assertEquals(Problem.NO_SPOTIFY, (state as GameState.Failed).problem)
        game.nextCard()
        assertEquals(GameState.Scanning, state)
    }

    @Test fun `nastepna karta w trakcie wczytywania ucisza spozniony utwor`() {
        game.shown()
        game.scan(A)
        game.nextCard()
        timer.advance(1_000)
        assertTrue(spotify.paused)
        assertEquals(GameState.Scanning, state)
    }

    @Test fun `w podrozy jeden utwor od razu zmienia drugi, takze po koncu i po pauzie`() {
        for (before in listOf<() -> Unit>({ }, { timer.advance(DURATION) }, { game.toggle() })) {
            game.play(A)
            timer.advance(300)
            assertEquals(GameState.Playing, state)
            before()
            game.play(B)
            assertEquals(GameState.Starting(), state)
            timer.advance(300)
            assertEquals(GameState.Playing, state)
            assertEquals(B, spotify.uri)
            timer.advance(DURATION)
            assertEquals(GameState.Stopped(StopReason.END), state)
            assertEquals(B, spotify.uri)
        }
    }

    @Test fun `bez limitu z ustawien utwor gra do konca, a nastepny znowu go pilnuje`() {
        settings = Settings(length = PlayLength.HALF_MINUTE)
        game.play(A, whole = true)
        timer.advance(60_000)
        assertEquals(GameState.Playing, state)
        timer.advance(DURATION)
        assertEquals(GameState.Stopped(StopReason.END), state)
        game.play(B)
        timer.advance(31_000)
        assertEquals(GameState.Stopped(StopReason.LIMIT), state)
    }

    @Test fun `podane miejsce startu jest wazniejsze niz ustawienia, a od poczatku wraca do niego`() {
        settings = Settings(randomStart = true, length = PlayLength.HALF_MINUTE)
        game.play(A, whole = true, from = 40_000)
        timer.advance(300)
        assertEquals(GameState.Playing, state)
        assertEquals("seek 40000", spotify.commands.last())
        timer.advance(50_000)
        game.restart()
        assertEquals("seek 40000", spotify.commands.last())
        assertEquals(GameState.Playing, state)
        // Zero to poczatek utworu, a nie brak wskazowki.
        game.play(B, whole = true, from = 0)
        timer.advance(300)
        assertEquals(0L, spotify.commands.count { it.startsWith("seek") && it != "seek 40000" }.toLong())
        // Krotsze wydanie: zamiast wyjsc poza koniec zaczyna wczesniej.
        game.play(A, whole = true, from = DURATION * 2)
        timer.advance(300)
        val from = spotify.commands.last().removePrefix("seek ").toLong()
        assertTrue("$from", from in 1..DURATION - 30_000)
        assertEquals(GameState.Playing, state)
    }

    @Test fun `spozniony start poprzedniego utworu nie udaje nastepnego`() {
        game.play(OTHER)
        timer.advance(300)
        game.play(A)
        game.play(B)
        spotify.userPlays(A)
        assertEquals(GameState.Starting(), state)
        timer.advance(300)
        assertEquals(GameState.Playing, state)
        assertEquals(B, spotify.uri)
    }

    @Test fun `utwor wylosowany w trakcie pytania o zgode rusza po odpowiedzi`() {
        spotify.connectResult = { game.onConsentNeeded() }
        game.play(A)
        assertEquals(1, consentAsked)
        game.play(B)
        assertEquals(1, consentAsked)
        spotify.connectResult = { spotify.accept() }
        game.consentAnswered(true, "")
        timer.advance(300)
        assertEquals(GameState.Playing, state)
        assertEquals(B, spotify.uri)
    }

    @Test fun `pauza z zewnatrz, np przez sluchawki, jest widoczna na ekranie`() {
        start()
        timer.advance(5_000)
        spotify.userPauses()
        assertEquals(GameState.Stopped(StopReason.PAUSE), state)
    }
}
