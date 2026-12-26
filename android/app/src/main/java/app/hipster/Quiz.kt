package app.hipster

/** Odpowiedź do wyboru. Bez roku, bo rok poznaje się dopiero po odsłonięciu. */
data class Choice(val artist: String, val title: String)

/** Co zrobił gracz w rundzie, która się skończyła. Brak [choice] i [guess] oznacza, że nie odpowiedział. */
data class RoundResult(val player: Int, val points: Int, val choice: Int? = null, val guess: Guess? = null, val hits: Hits? = null)

/** Runda z punktu widzenia jednego gracza. */
data class QuizView(
    val rounds: Int,
    /** Czy ten gracz odpowiada w tej rundzie. Spóźniony czeka na następną. */
    val taking: Boolean,
    /** Czy muzyka już ruszyła. Dopiero wtedy widać, co można wybrać, więc wolne wczytywanie nikomu nie szkodzi. */
    val started: Boolean,
    /** Ile czasu minęło w chwili wysłania i ile go jest w całości. */
    val elapsed: Long,
    val limit: Long,
    /** Zegar stoi, gdy stoi muzyka. */
    val running: Boolean,
    /** Kto już odpowiedział. Co wybrał, widać dopiero po odsłonięciu. */
    val answered: List<Int>,
    /** Odsłonięta karta. */
    val card: SongView?,
    val results: List<RoundResult>?,
    /** Za ile ruszy następny utwór. Brak, gdy DJ kazał poczekać. */
    val nextIn: Long?,
    // Tylko „Jaka to melodia?”
    val choices: List<Choice>? = null,
    val yours: Int? = null,
    val right: Int? = null,
    // Tylko „Who sampled?”
    /** To, co ten gracz wpisał do tej pory. */
    val guess: Guess? = null,
    val album: String? = null,
    val original: SongView? = null,
    /** DJ wyrzucił tę parę i już się nie powtórzy. */
    val dropped: Boolean? = null,
)

/** Do wznowienia wystarczą skończone rundy. Przerwana zaczyna się od nowa, z innym utworem. */
data class SavedQuiz(val rounds: Int, val done: Int, val points: Map<Int, Int>)

/**
 * Gra na punkty, w której wszyscy odpowiadają naraz: rundy, zegar i punkty. Należy do [Table], a ten pilnuje,
 * żeby naraz używał jej tylko jeden wątek.
 */
sealed class Quiz<A : Any>(val rounds: Int, private val now: () -> Long, saved: SavedQuiz?) {
    /** Odpowiedź i to, po ilu milisekundach muzyki padła. */
    protected class Given<A>(val what: A, val at: Long)

    /** Numer rundy, od jedynki. */
    var round = saved?.done ?: 0
        private set
    private val points = saved?.points.orEmpty().toMutableMap()
    private var taking = emptySet<Int>()

    /** W kolejności, w jakiej padały. */
    protected val answers = linkedMapOf<Int, Given<A>>()

    /** Zegar: ile czasu minęło do ostatniego zatrzymania i od kiedy znowu idzie. */
    private var ran = 0L
    private var since: Long? = null
    private var started = false
    protected val elapsed get() = ran + (since?.let { now() - it } ?: 0)

    private var asked = false
    protected var revealed = false
        private set
    private var nextAt: Long? = null
    private var scores = emptyMap<Int, Int>()

    /** Tyle jest na odpowiedź. */
    protected abstract val limit: Long

    /** Tyle widać odpowiedź, zanim ruszy następny utwór. */
    protected abstract val pause: Long

    /** Punkty za rundę, dla tych, którzy odpowiedzieli. */
    protected abstract fun score(): Map<Int, Int>

    /** Dokłada do widoku to, co jest tylko w tej grze. */
    protected abstract fun QuizView.fill(player: Int?): QuizView

    /** Czy trwa odpowiadanie. */
    val asking get() = asked && !revealed
    val isLast get() = round >= rounds

    fun save() = SavedQuiz(rounds, if (asking) round - 1 else round, points.toMap())

    fun pointsOf(player: Int) = points[player] ?: 0

    /** Zaczyna rundę, w której odpowiadają [players]. Bez nich to ta sama runda z innym utworem, bo poprzedniego Spotify nie zagrało. */
    protected fun begin(players: List<Int>?) {
        if (players != null) {
            round++
            taking = players.toSet()
        }
        asked = true
        revealed = false
        answers.clear()
        nextAt = null
        ran = 0
        since = null
        started = false
    }

    /** Zegar idzie, dopóki gra muzyka. Gdy utwór sam się skończył, też, bo inaczej runda by utknęła. */
    fun musicChanged(music: Music) {
        if (!asking) return
        val runs = music == Music.PLAYING || music == Music.ENDED && started
        if (runs) {
            started = true
            if (since == null) since = now()
        } else {
            ran = elapsed
            since = null
        }
    }

    /** Czy ten gracz może teraz odpowiedzieć. [forRound] odrzuca spóźnione dotknięcie, które trafiłoby już w następny utwór. */
    protected fun accepts(player: Int, forRound: Int) =
        asking && forRound == round && player in taking && player !in answers && since != null && elapsed < limit

    /** Czy nie ma już na kogo czekać. [present] to gracze, którzy nie stracili połączenia. */
    fun everyoneAnswered(present: List<Int>) = answers.isNotEmpty() && present.filter { it in taking }.all { it in answers }

    open fun reveal() {
        if (!asking) return
        revealed = true
        ran = elapsed
        since = null
        scores = score()
        for ((player, more) in scores) points[player] = pointsOf(player) + more
        nextAt = now() + pause
    }

    /** DJ chce chwilę pogadać o utworze. */
    fun hold() {
        nextAt = null
    }

    /** Za ile trzeba zajrzeć do quizu, bo coś się samo wydarzy. Null, gdy nic. */
    fun wait(): Long? = when {
        asking -> since?.let { limit - elapsed }
        else -> nextAt?.let { it - now() }
    }?.coerceAtLeast(0)

    /** Zapomina o graczu, który odszedł od stołu. */
    open fun forget(player: Int) {
        points -= player
        answers -= player
        taking = taking - player
    }

    fun view(player: Int?) = QuizView(
        rounds = rounds,
        taking = player in taking,
        started = started,
        elapsed = elapsed.coerceAtMost(limit),
        limit = limit,
        running = since != null,
        answered = answers.keys.toList(),
        card = null,
        results = if (revealed) taking.map { RoundResult(it, scores[it] ?: 0) } else null,
        nextIn = if (revealed) nextAt?.let { (it - now()).coerceAtLeast(0) } else null,
    ).fill(player)
}
