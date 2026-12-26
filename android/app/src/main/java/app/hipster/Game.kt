package app.hipster

import kotlin.random.Random

enum class StopReason { PAUSE, LIMIT, END }

sealed interface GameState {
    /** Aparat czeka na kartę. */
    data object Scanning : GameState
    data class Starting(val reconnecting: Boolean = false) : GameState
    data object Playing : GameState
    data class Stopped(val reason: StopReason) : GameState
    data class Failed(val problem: Problem, val details: String) : GameState
}

/** Przebieg gry: karta, muzyka, następna karta. Wszystko dzieje się w głównym wątku. */
class Game(
    private val player: Player,
    private val timer: Timer,
    private val settings: () -> Settings,
    private val isOnline: () -> Boolean,
    private val askForConsent: () -> Unit,
    private val random: Random = Random,
    private val onChange: (GameState) -> Unit,
) : Player.Listener {

    /** Jedna karta od skanu do przejścia do następnej. */
    private class Round(val uri: String, var randomStart: Boolean, val limitMs: Long?, val previous: Set<String> = emptySet(), var startAt: Long? = null) {
        /** Adres, pod którym Spotify naprawdę gra utwór. Bywa inny niż na karcie, gdy Spotify podstawia inne wydanie. */
        var playing: String? = null

        /** Co było włączone w Spotify przed tą kartą. */
        var before: String? = null

        /** Miejsce w utworze, w którym muzyka ma stanąć. */
        var stopAt: Long? = null

        /** Miejsce, do którego trzeba przeskoczyć, gdy utwór ruszy. */
        var jumpTo: Long? = null
        var consentAsked = false
        var retries = 0
    }

    private var state: GameState = GameState.Scanning
    private var round: Round? = null
    private var last: PlayerState? = null
    private val replacements = mutableMapOf<String, String>()

    /** Utwór zatrzymany przy przejściu do następnej karty. */
    private var silenced: String? = null

    /** Polecenie, które czeka na połączenie. */
    private var afterConnect: (() -> Unit)? = null

    /** Do tej chwili Spotify może jeszcze zgłaszać stan sprzed ostatniego polecenia albo pauzę na czas wczytywania. */
    private var settledAt = 0L
    private var hidden = false
    private var awaitingConsent = false
    private var fixing = false

    /** Ostatnio zagrana karta. */
    var lastCard: String? = null
        private set

    // Polecenia z ekranu

    fun scan(uri: String) {
        if (state != GameState.Scanning) return
        val chosen = settings()
        round = Round(uri, chosen.randomStart, chosen.length.limitMs)
        lastCard = uri
        begin()
    }

    /**
     * Od razu zmienia utwór na następny. W grze w podróży między utworami nie ma skanowania.
     * Z [whole] nie liczy się limit z ustawień, a z [from] miejsce startu z ustawień.
     */
    fun play(uri: String, whole: Boolean = false, from: Long? = null) {
        val chosen = settings()
        cancelTimers()
        afterConnect = null
        // Spotify może jeszcze zgłosić start poprzedniego utworu, który nie zdążył zagrać.
        round = Round(uri, chosen.randomStart, chosen.length.limitMs.takeUnless { whole }, previous = setOfNotNull(round?.uri, round?.playing), startAt = from)
        // Gdy DJ właśnie odpowiada na pytanie o zgodę, utwór ruszy po odpowiedzi.
        if (awaitingConsent) show(GameState.Starting()) else begin()
    }

    fun toggle() {
        val current = round ?: return
        when (val now = state) {
            GameState.Playing -> {
                settledAt = 0
                whenConnected { player.pause() }
            }
            is GameState.Stopped -> {
                // W międzyczasie ktoś mógł włączyć w Spotify coś innego.
                if (now.reason == StopReason.END || last?.uri != current.playing) return restart()
                // Po odsłuchanym fragmencie „Graj” oznacza: chcemy usłyszeć więcej.
                if (now.reason == StopReason.LIMIT) current.stopAt = null
                whenConnected {
                    settle()
                    player.resume()
                }
            }
            else -> Unit
        }
    }

    fun restart() {
        val current = round ?: return
        current.randomStart = false
        val loaded = last
        if (loaded == null || loaded.uri != current.playing) return begin()
        val startAt = current.startAt ?: 0
        current.stopAt = current.limitMs?.let { startAt + it }
        whenConnected {
            settle()
            player.seekTo(startAt)
            if (loaded.paused) player.resume()
        }
    }

    fun nextCard() {
        val current = round ?: return
        val wasSilent = state is GameState.Stopped || state is GameState.Failed
        silenced = current.playing ?: current.uri
        round = null
        afterConnect = null
        awaitingConsent = false
        cancelTimers()
        show(GameState.Scanning)
        if (wasSilent) return
        if (player.isConnected) return player.pause()
        afterConnect = { player.pause() }
        player.connect()
    }

    fun retry() {
        val current = round ?: return
        current.consentAsked = false
        current.retries = 0
        begin()
    }

    /** Użytkownik wyszedł naprawić problem, więc po powrocie warto od razu spróbować ponownie. */
    fun fixStarted() {
        fixing = true
    }

    fun consentAnswered(granted: Boolean, details: String) {
        awaitingConsent = false
        if (round == null) return
        if (granted) begin() else fail(Problem.NO_CONSENT, details)
    }

    /** Ekran wrócił. Łączy się zawczasu, żeby następna karta zagrała od razu. */
    fun shown() {
        hidden = false
        timer.cancel(LEAVE)
        if (state is GameState.Failed) {
            if (fixing) retry()
        } else if (!player.isConnected && !awaitingConsent) player.connect()
        fixing = false
    }

    /**
     * Ekran zniknął, np. po zablokowaniu telefonu. Grający utwór trzeba dalej pilnować,
     * bo po jego końcu Spotify samo włączyłoby następny.
     */
    fun hidden() {
        hidden = true
        if (state != GameState.Playing && state !is GameState.Starting) player.disconnect()
    }

    // Zdarzenia ze Spotify

    override fun onConnected() {
        last = null
        val action = afterConnect
        afterConnect = null
        val current = round
        if (action != null) action()
        else if (current != null && current.playing == null && state is GameState.Starting) begin()
    }

    override fun onState(state: PlayerState) {
        last = state
        val current = round
        if (current == null) {
            if (!state.paused && state.uri == silenced) player.pause()
            return
        }
        if (current.playing == null && current.before == null && state.uri != current.uri) {
            current.before = state.uri
            return
        }
        val wait = settledAt - timer.now()
        if (state.paused && wait > 0) return timer.schedule(SETTLE, wait) { last?.let(::onState) }
        timer.cancel(SETTLE)

        if (current.playing == null && !accept(current, state)) return
        if (state.uri != current.playing) return movedOn(state)
        if (state.paused) {
            timer.cancel(STOP)
            if (this.state !is GameState.Stopped) show(GameState.Stopped(StopReason.PAUSE))
            return
        }
        current.retries = 0
        current.jumpTo?.let { target ->
            current.jumpTo = null
            settle()
            timer.schedule(STOP, stopPosition(current, state) - target, ::stop)
            show(GameState.Playing)
            return player.seekTo(target)
        }
        val left = maxOf(stopPosition(current, state) - state.positionMs, wait)
        if (left <= 0) return stop()
        timer.schedule(STOP, left, ::stop)
        show(GameState.Playing)
    }

    override fun onConsentNeeded() {
        val current = round ?: return
        if (current.consentAsked) return fail(Problem.REJECTED, "")
        current.consentAsked = true
        awaitingConsent = true
        askForConsent()
    }

    override fun onConnectionLost() {
        val current = round ?: return
        // Gdy muzyka stoi, połączy się następne polecenie.
        if (state != GameState.Playing && state !is GameState.Starting) return
        cancelTimers()
        if (current.retries == MAX_RETRIES) return fail(Problem.CONNECTION_LOST, "")
        timer.schedule(RETRY, 1_000L shl current.retries++) { player.connect() }
        show(GameState.Starting(reconnecting = true))
    }

    override fun onProblem(problem: Problem, details: String) {
        if (round != null) fail(problem, details)
    }

    // Szczegóły

    private fun begin() {
        val current = round ?: return
        current.playing = null
        show(GameState.Starting())
        whenConnected {
            current.before = last?.uri
            settle()
            timer.schedule(START, START_TIMEOUT_MS) { fail(Problem.UNAVAILABLE, "") }
            player.play(current.uri)
        }
    }

    /** Sprawdza, czy Spotify gra już utwór z karty, i ustala, gdzie zacząć i skończyć. */
    private fun accept(current: Round, state: PlayerState): Boolean {
        val isOurs = state.uri == current.uri || state.uri == replacements[current.uri] ||
            (!state.paused && state.uri != current.before && state.uri !in current.previous)
        if (!isOurs) return false
        timer.cancel(START)
        current.playing = state.uri
        replacements[current.uri] = state.uri

        val latestStart = state.durationMs - margin() - (current.limitMs ?: MIN_RANDOM_MS)
        // Podane miejsce może być za daleko, gdy Spotify podstawia krótsze wydanie.
        current.startAt = current.startAt?.coerceIn(0, maxOf(0, latestStart))
        val startAt = current.startAt ?: if (current.randomStart && latestStart > 0) random.nextLong(latestStart) else 0
        current.stopAt = current.limitMs?.let { startAt + it }
        current.jumpTo = startAt.takeIf { it > 0 || state.positionMs > LATE_START_MS }
        return true
    }

    private fun margin() = END_MARGIN_MS + player.crossfadeMs

    private fun stopPosition(current: Round, state: PlayerState) =
        minOf(current.stopAt ?: Long.MAX_VALUE, state.durationMs - margin())

    private fun stop() {
        val current = round ?: return
        val loaded = last ?: return
        player.pause()
        finish(if (stopPosition(current, loaded) == current.stopAt) StopReason.LIMIT else StopReason.END)
    }

    /** Spotify przeszło już do innego utworu. */
    private fun movedOn(state: PlayerState) {
        if (this.state == GameState.Stopped(StopReason.PAUSE)) return
        if (!state.paused) player.pause()
        finish(StopReason.END)
    }

    private fun finish(reason: StopReason) {
        timer.cancel(STOP)
        show(GameState.Stopped(reason))
        // Chwila na wykonanie pauzy, zanim zniknie połączenie.
        if (hidden) timer.schedule(LEAVE, 2_000) { player.disconnect() }
    }

    private fun fail(problem: Problem, details: String) {
        cancelTimers()
        afterConnect = null
        val offline = !isOnline() && problem in setOf(Problem.UNAVAILABLE, Problem.NO_ANSWER, Problem.CONNECTION_LOST, Problem.UNKNOWN)
        show(GameState.Failed(if (offline) Problem.NO_INTERNET else problem, details))
    }

    private fun whenConnected(action: () -> Unit) {
        if (player.isConnected) return action()
        afterConnect = action
        show(GameState.Starting())
        player.connect()
    }

    private fun settle() {
        settledAt = timer.now() + SETTLE_MS
    }

    private fun cancelTimers() = listOf(START, SETTLE, STOP, RETRY).forEach(timer::cancel)

    private fun show(next: GameState) {
        if (next == state) return
        state = next
        onChange(next)
    }

    private companion object {
        const val START = "start"
        const val SETTLE = "settle"
        const val STOP = "stop"
        const val RETRY = "retry"
        const val LEAVE = "leave"

        const val START_TIMEOUT_MS = 10_000L
        const val SETTLE_MS = 1_500L
        const val MAX_RETRIES = 3

        /** Pauza musi zdążyć przed następnym utworem. */
        const val END_MARGIN_MS = 700L

        /** Dalej niż tu utwór nie zaczął się od początku, tylko od miejsca z poprzedniego razu. */
        const val LATE_START_MS = 3_000L

        /** Tyle muzyki zostaje co najmniej po starcie w losowym miejscu. */
        const val MIN_RANDOM_MS = 30_000L
    }
}
