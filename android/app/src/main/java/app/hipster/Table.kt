package app.hipster

import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.random.Random

/** Karta z odpowiedzią. [id] to utwór w Spotify i nigdy nie opuszcza telefonu DJ-a. */
data class Song(val id: String, val artist: String, val title: String, val year: Int) {
    fun shown() = SongView(artist, title, year)
}

/** Losuje najpierw rok, a potem utwór z tego roku, żeby lata były równe, nawet gdy w grze nie są. */
fun List<Song>.pick(random: Random): Song = groupBy(Song::year).values.random(random).random(random)

data class SongView(val artist: String, val title: String, val year: Int)
data class GameInfo(val id: String, val name: String, val count: Int)

/** Gry do wyboru. [offline] oznacza, że nie ma internetu i widać tylko te pobrane wcześniej. */
data class Library(val games: List<GameInfo> = emptyList(), val loading: Boolean = false, val offline: Boolean = false, val problem: String? = null)

data class Seat(val id: Int, val name: String, val isHost: Boolean, val away: Boolean, val cards: List<SongView>, val points: Int)

/** Ostatnio położona karta. Gdy pasuje, jest już na osi gracza, na miejscu [gap]. */
data class Reveal(val player: Int, val gap: Int, val fits: Boolean, val card: SongView)

/** Pary do „Who sampled?” z punktu widzenia DJ-a. */
data class PairsView(val count: Int = 0, val loading: Boolean = false, val problem: String? = null)

/** AXIS to układanie kart na osi czasu po kolei, MELODY to „Jaka to melodia?”, a SAMPLED „Who sampled?”. W [rounds] są długości gry do wyboru. */
enum class Mode(val rounds: List<Int>) { AXIS(emptyList()), MELODY(listOf(10, 20)), SAMPLED(listOf(5, 10)) }
enum class Phase { LOBBY, GAME, OVER }
enum class Music { NONE, LOADING, PLAYING, PAUSED, ENDED, FAILED }

/** Wszystko, co widzi jeden gracz. Nic innego nie wychodzi z telefonu DJ-a, a już na pewno nie grany właśnie utwór. */
data class TableView(
    /** Rośnie przy każdej zmianie, więc telefon gracza wie, czy ma już najnowszy stan. */
    val version: Int,
    /** Numer gracza, który patrzy, albo null, gdy jeszcze się nie dosiadł. */
    val you: Int?,
    val isHost: Boolean,
    /** Link do dołączenia. Tylko dla DJ-a, a null oznacza, że jego telefon nie jest w żadnej sieci. */
    val invite: String?,
    /** Gry do wyboru. Tylko dla DJ-a. */
    val library: Library?,
    val game: GameInfo?,
    val mode: Mode,
    /** Tyle kart na osi wygrywa. */
    val goal: Int,
    /** Tyle rund ma gra na punkty. */
    val rounds: Int,
    /** Tylko dla DJ-a. */
    val pairs: PairsView?,
    val phase: Phase,
    val players: List<Seat>,
    /** Czyja kolej. */
    val turn: Int?,
    /** Karta jest już wylosowana i czeka na miejsce na osi. */
    val listening: Boolean,
    /** Miejsce, nad którym zastanawia się gracz: tyle kart jest przed nim na osi. */
    val gap: Int?,
    val reveal: Reveal?,
    /** Numer losowania. Po nim widać, że to już inna karta. */
    val round: Int,
    /** Ile kart zostało do wylosowania. */
    val left: Int,
    val music: Music,
    val winners: List<Int>,
    /** Tylko w grze na punkty. */
    val quiz: QuizView?,
)

/** Stan stołu do wznowienia gry. Zawiera odpowiedzi i klucze graczy, więc zostaje w telefonie DJ-a. */
data class SavedTable(
    val version: Int,
    val players: List<SavedPlayer>,
    val nextId: Int,
    val game: GameInfo?,
    val deck: List<Song>,
    val rest: List<Song>,
    val mode: Mode,
    val goal: Int,
    val rounds: Int,
    val phase: Phase,
    val turn: Int?,
    val song: Song?,
    val gap: Int?,
    val reveal: Reveal?,
    val round: Int,
    val winners: List<Int>,
    val quiz: SavedQuiz?,
    val samples: SampleList?,
    val pairsLeft: List<String>,
)

data class SavedPlayer(val id: Int, val key: String, val name: String, val cards: List<Song>)

/** To, o co stół prosi telefon DJ-a. Żadne z tych poleceń nie czeka na wynik. */
interface HostPhone {
    /**
     * Z [whole] utwór gra dalej, niż każą ustawienia apki, bo długości rundy pilnuje stół.
     * [from] to miejsce w utworze w milisekundach, a bez niego decydują ustawienia.
     */
    fun play(trackId: String, whole: Boolean = false, from: Long? = null)
    fun toggle()
    fun restart()
    fun silence()

    /** Za [ms] milisekund woła [Table.tick]. Zastępuje wcześniejszą prośbę, a null ją odwołuje. */
    fun wake(ms: Long?)

    /** Wynik trafia do [Table.showLibrary] albo [Table.libraryFailed]. */
    fun loadLibrary()

    /** Wynik trafia do [Table.useGame] albo [Table.libraryFailed]. */
    fun loadGame(id: String)

    /** Wynik trafia do [Table.useSamples] albo [Table.samplesFailed]. */
    fun loadSamples()

    /** Pamięta, że ta para ma się już nie pojawiać, albo z [gone] równym false przywraca ją. */
    fun dropPair(id: String, gone: Boolean)
}

/** Ruch, którego nie wolno zrobić. Treść jest dla gracza. */
class Refused(message: String) : Exception(message)

/** Czy karta z tego roku pasuje w miejscu, przed którym jest [gap] kart. Ten sam rok co u sąsiada jest dobry. */
fun fits(cards: List<Song>, gap: Int, year: Int) =
    (gap == 0 || cards[gap - 1].year <= year) && (gap == cards.size || year <= cards[gap].year)

/**
 * Stół do gry w podróży. Leży na telefonie DJ-a, a pozostali grają przez [TableServer].
 * Gracza rozpoznaje tajny klucz, a inni widzą tylko jego numer i imię. Można go używać z wielu wątków.
 */
class Table(
    private val hostKey: String,
    private val phone: HostPhone,
    private val newKey: () -> String,
    private val now: () -> Long,
    private val random: Random = Random,
    saved: SavedTable? = null,
) {
    private class Player(val id: Int, var key: String, var name: String) {
        val cards = mutableListOf<Song>()

        /** Ile zapytań tego gracza właśnie czeka na zmianę. Gdy choć jedno, gracz patrzy na stół. */
        var watching = 0
        var seenAt = 0L
        var away = false
    }

    private val lock = ReentrantLock()
    private val changed = lock.newCondition()
    private var version = 1
    private val players = mutableListOf<Player>()
    private var nextId = 1

    private var library = Library()
    private var game: GameInfo? = null
    private var deck = emptyList<Song>()
    private var mode = Mode.AXIS
    private var goal = GOALS.first()
    private var rounds = Mode.MELODY.rounds.first()
    private var quiz: Quiz<*>? = null
    private var samples: SampleList? = null
    private var pairs = PairsView()

    /** Pary, których jeszcze nikt nie słyszał. */
    private val pairsLeft = mutableListOf<Sample>()

    /** Karty, których jeszcze nikt nie słyszał. Zostają na następną partię, żeby utwory się nie powtarzały. */
    private val rest = mutableListOf<Song>()
    private var phase = Phase.LOBBY
    private var turn: Player? = null
    private var song: Song? = null
    private var gap: Int? = null
    private var reveal: Reveal? = null
    private var round = 0
    private var winners = emptyList<Int>()

    var invite: String? = null
        get() = lock.withLock { field }
        set(value) = lock.withLock {
            if (value != field) {
                field = value
                bump()
            }
        }

    var music = Music.NONE
        get() = lock.withLock { field }
        set(value) = lock.withLock {
            if (value != field) {
                field = value
                quiz?.musicChanged(value)
                if (quiz != null) planWake()
                bump()
            }
        }

    init {
        if (saved != null) {
            // Przeglądarki graczy pomijają stan starszy niż ten, który już widziały, a ostatnia zmiana mogła się nie zapisać.
            version = saved.version + 1_000
            nextId = saved.nextId
            players += saved.players.map { one -> Player(one.id, one.key, one.name).also { it.cards += one.cards } }
            game = saved.game
            deck = saved.deck
            rest += saved.rest
            mode = saved.mode
            goal = saved.goal
            rounds = saved.rounds
            quiz = saved.quiz?.let { newQuiz(it.rounds, it) }
            samples = saved.samples
            saved.samples?.pairs?.filterTo(pairsLeft) { it.id in saved.pairsLeft }
            phase = saved.phase
            turn = players.find { it.id == saved.turn }
            song = saved.song
            gap = saved.gap
            reveal = saved.reveal
            round = saved.round
            winners = saved.winners
        }
    }

    fun save(): SavedTable = lock.withLock {
        SavedTable(
            version, players.map { SavedPlayer(it.id, it.key, it.name, it.cards.toList()) }, nextId, game, deck, rest.toList(), mode, goal, rounds,
            phase, turn?.id, song, gap, reveal, round, winners, quiz?.save(), samples, pairsLeft.map(Sample::id),
        )
    }

    /** Po wznowieniu muzyka już nie gra, więc wylosowany utwór zaczyna się od początku, a w grze na punkty rusza następny. */
    fun resume(): Unit = lock.withLock {
        if (quiz != null && phase == Phase.GAME) return nextRound()
        val card = song ?: return
        music = Music.LOADING
        phone.play(card.id)
    }

    val hasGuests get() = lock.withLock { players.any { it.key != hostKey } }

    fun view(key: String?): TableView = lock.withLock {
        val isHost = key == hostKey
        TableView(
            version = version,
            you = find(key)?.id,
            isHost = isHost,
            invite = if (isHost) invite else null,
            library = if (isHost) library else null,
            game = game,
            mode = mode,
            goal = goal,
            rounds = rounds,
            pairs = if (isHost) pairs.copy(count = samples?.pairs?.size ?: 0) else null,
            phase = phase,
            players = players.map { Seat(it.id, it.name, it.key == hostKey, it.away, it.cards.map(Song::shown), quiz?.pointsOf(it.id) ?: 0) },
            turn = turn?.id,
            listening = song != null,
            gap = gap,
            reveal = reveal,
            round = quiz?.round ?: round,
            left = if (quiz is Sampled) pairsLeft.size else rest.size,
            music = music,
            winners = winners,
            quiz = quiz?.view(find(key)?.id),
        )
    }

    // Kto patrzy na stół

    /** Czeka, aż stan będzie inny niż [after], najdłużej [ms]. Zwraca, czy się zmienił. */
    fun awaitChange(after: Int, ms: Long): Boolean = lock.withLock {
        checkAway()
        if (version == after) changed.await(ms, TimeUnit.MILLISECONDS)
        checkAway()
        version != after
    }

    fun startedWatching(key: String?): Unit = lock.withLock {
        val player = find(key) ?: return
        player.watching++
        checkAway()
    }

    fun stoppedWatching(key: String?): Unit = lock.withLock {
        val player = find(key) ?: return
        player.watching = maxOf(0, player.watching - 1)
        player.seenAt = now()
    }

    private fun checkAway() {
        val gone = players.filter { it.away != (it.watching == 0 && now() - it.seenAt > AWAY_MS) }
        gone.forEach { it.away = !it.away }
        if (gone.isEmpty()) return
        // Być może runda czekała już tylko na kogoś, kto stracił połączenie.
        revealWhenReady()
        bump()
    }

    // Miejsca przy stole

    /** Sadza gracza przy stole albo zmienia mu imię. Zwraca jego klucz. */
    fun join(key: String?, typed: String): String = lock.withLock {
        val name = typed.trim().replace(Regex("""\s+"""), " ").take(MAX_NAME).trim()
        if (name.isEmpty()) throw Refused("Wpisz swoje imię.")
        checkAway()
        val known = find(key)
        val namesake = players.find { it !== known && it.name.equals(name, ignoreCase = true) }
        if (namesake != null) {
            // Ktoś wraca z innej przeglądarki albo po wyczyszczeniu danych, więc siada na swoje miejsce.
            if (known != null || key == hostKey || namesake.key == hostKey || !namesake.away) throw Refused("Przy stole już jest $name. Wpisz inne imię.")
            namesake.key = newKey()
            namesake.watching = 0
            namesake.seenAt = now()
            checkAway()
            return namesake.key
        }
        if (known != null) {
            if (known.name != name) {
                known.name = name
                bump()
            }
            return known.key
        }
        if (players.size == MAX_PLAYERS) throw Refused("Przy stole jest już $MAX_PLAYERS osób.")
        if (phase == Phase.GAME && quiz == null && rest.isEmpty()) throw Refused("Karty się skończyły. Dosiądź się do następnej partii.")
        val player = Player(nextId++, if (key == hostKey) hostKey else newKey(), name)
        player.seenAt = now()
        // Spóźniony gracz też zaczyna od jednej karty i jest ostatni w kolejce. W grze na punkty wchodzi od następnej rundy.
        if (phase == Phase.GAME && quiz == null) player.cards += take()
        players += player
        bump()
        return player.key
    }

    /** Gracz odchodzi sam albo DJ zabiera go od stołu. */
    fun remove(key: String?, id: Int): Unit = lock.withLock {
        val player = players.find { it.id == id } ?: return
        if (key != hostKey && player.key != key) throw Refused(HOST_ONLY)
        if (player.key == hostKey) throw Refused("DJ musi zostać przy stole.")
        if (turn === player) pass()
        players -= player
        quiz?.forget(id)
        revealWhenReady()
        bump()
    }

    /** Przesuwa gracza w kolejce o jedno miejsce. */
    fun move(key: String?, id: Int, later: Boolean): Unit = lock.withLock {
        host(key)
        val from = players.indexOfFirst { it.id == id }
        val to = if (later) from + 1 else from - 1
        if (from < 0 || to !in players.indices) return
        players.add(to, players.removeAt(from))
        bump()
    }

    // Wybór gry

    fun openLibrary(key: String?): Unit = lock.withLock {
        host(key)
        library = library.copy(loading = true, problem = null)
        bump()
        phone.loadLibrary()
    }

    fun showLibrary(next: Library): Unit = lock.withLock {
        library = next
        bump()
    }

    /** Pobieranie się nie udało. Lista gier, jeśli już jest, zostaje. */
    fun libraryFailed(problem: String): Unit = lock.withLock {
        library = library.copy(loading = false, problem = problem)
        bump()
    }

    fun pick(key: String?, id: String): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY) return
        if (game?.id == id) return
        library = library.copy(loading = true, problem = null)
        bump()
        phone.loadGame(id)
    }

    fun useGame(info: GameInfo, songs: List<Song>): Unit = lock.withLock {
        library = library.copy(loading = false, problem = null)
        if (phase == Phase.LOBBY) {
            game = info
            deck = songs
            rest.clear()
        }
        bump()
    }

    fun setGoal(key: String?, cards: Int): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY || cards !in GOALS) return
        goal = cards
        bump()
    }

    fun setMode(key: String?, next: Mode): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY) return
        // Każda gra na punkty zaczyna od swojej krótszej wersji.
        if (next != mode && next != Mode.AXIS) rounds = next.rounds.first()
        mode = next
        if (next == Mode.SAMPLED && samples == null && !pairs.loading) {
            pairs = PairsView(loading = true)
            phone.loadSamples()
        }
        bump()
    }

    fun setRounds(key: String?, count: Int): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY || count !in mode.rounds) return
        rounds = count
        bump()
    }

    fun useSamples(list: SampleList): Unit = lock.withLock {
        pairs = PairsView()
        samples = list
        pairsLeft.clear()
        bump()
    }

    /** Pobieranie się nie udało. Ponowny wybór trybu próbuje jeszcze raz. */
    fun samplesFailed(problem: String): Unit = lock.withLock {
        pairs = PairsView(problem = problem)
        bump()
    }

    /** Podpowiedzi przy wpisywaniu. Są te same przez całą grę, więc telefony pobierają je raz. */
    fun hints(): Hints = lock.withLock { samples?.hints ?: Hints() }

    // Rozgrywka

    fun start(key: String?): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY) return
        if (mode == Mode.SAMPLED) return startSampled()
        if (game == null) throw Refused("Najpierw wybierz grę.")
        if (mode == Mode.MELODY) return startMelody()
        if (deck.size <= players.size) throw Refused("Ta gra ma za mało kart dla tylu osób.")
        if (rest.size < players.size * goal) {
            rest.clear()
            rest += deck
        }
        players.forEach {
            it.cards.clear()
            it.cards += take()
        }
        phase = Phase.GAME
        turn = players.first()
        clearCard()
        winners = emptyList()
        bump()
    }

    /** Wraca do poczekalni, żeby zagrać jeszcze raz albo w co innego. */
    fun again(key: String?): Unit = lock.withLock {
        host(key)
        if (phase == Phase.LOBBY) return
        phase = Phase.LOBBY
        turn = null
        quiz = null
        planWake()
        clearCard()
        winners = emptyList()
        players.forEach { it.cards.clear() }
        phone.silence()
        bump()
    }

    /** Bierze kartę ze stosu. Muzyka rusza na telefonie DJ-a. */
    fun draw(key: String?): Unit = lock.withLock {
        // Powtórzone dotknięcie przycisku nie bierze drugiej karty.
        if (!isTurn(key) || song != null) return
        clearCard()
        playNext()
    }

    /** Gracz pokazuje miejsce na osi, ale jeszcze może zmienić zdanie. */
    fun aim(key: String?, at: Int): Unit = lock.withLock {
        val player = turn
        if (!isTurn(key) || player == null || song == null || at !in 0..player.cards.size || gap == at) return
        gap = at
        bump()
    }

    /** Karta zostaje położona i wszyscy naraz widzą odpowiedź. */
    fun place(key: String?, at: Int): Unit = lock.withLock {
        val player = turn
        val card = song
        if (!isTurn(key) || player == null || card == null || at !in 0..player.cards.size) return
        val good = fits(player.cards, at, card.year)
        if (good) player.cards.add(at, card)
        reveal = Reveal(player.id, at, good, card.shown())
        song = null
        gap = null
        when {
            good && player.cards.size >= goal -> finish(listOf(player))
            rest.isEmpty() -> finish(leaders())
            else -> turn = after(player)
        }
        bump()
    }

    /** Kolej przechodzi na następną osobę, np. gdy ta odeszła od telefonu. */
    fun skip(key: String?): Unit = lock.withLock {
        host(key)
        if (phase != Phase.GAME || quiz != null) return
        pass()
        bump()
    }

    /** Spotify nie zagrało utworu, więc DJ bierze inny: dla tej samej osoby albo do tej samej rundy. */
    fun replaceSong(): Unit = lock.withLock {
        if (quiz?.asking == true) return putOn(null)
        if (song == null) return phone.silence()
        playNext()
    }

    fun toggleMusic(key: String?) = control(key, phone::toggle)
    fun restartMusic(key: String?) = control(key, phone::restart)

    /** Muzyką steruje DJ, osoba, której kolej, i ta, której utwór jeszcze gra. */
    private fun control(key: String?, action: () -> Unit): Unit = lock.withLock {
        val player = find(key)
        if (key == hostKey || player != null && (player === turn || player.id == reveal?.player)) action()
    }

    // Gra na punkty

    private fun startMelody() {
        if (!Question.enough(deck)) throw Refused("Ta gra ma za mało utworów różnych wykonawców.")
        if (rest.size < rounds) {
            rest.clear()
            rest += deck
        }
        startQuiz()
    }

    private fun startSampled() {
        val list = samples ?: throw Refused("Utwory jeszcze się nie wczytały.")
        if (pairsLeft.size < rounds) {
            pairsLeft.clear()
            pairsLeft += list.pairs
        }
        if (pairsLeft.isEmpty()) throw Refused("Nie ma już utworów do tej gry, bo wszystkie są wyrzucone.")
        startQuiz()
    }

    private fun startQuiz() {
        players.forEach { it.cards.clear() }
        clearCard()
        winners = emptyList()
        phase = Phase.GAME
        quiz = newQuiz(rounds)
        nextRound()
    }

    private fun newQuiz(rounds: Int, saved: SavedQuiz? = null) = if (mode == Mode.SAMPLED) Sampled(rounds, now, saved) else Melody(rounds, now, saved)

    /** Odpowiedź w „Jaka to melodia?” w rundzie [forRound]. Zmienić się jej nie da. */
    fun answer(key: String?, forRound: Int, choice: Int): Unit = lock.withLock {
        val player = find(key) ?: return
        if (phase != Phase.GAME || (quiz as? Melody)?.answer(player.id, forRound, choice) != true) return
        answered()
    }

    /** To, co gracz wpisał w „Who sampled?”. Z [done] skończył i nic już nie zmieni. */
    fun guess(key: String?, forRound: Int, typed: Guess, done: Boolean): Unit = lock.withLock {
        val player = find(key) ?: return
        // Dopóki ktoś tylko pisze, inni nie mają czego oglądać.
        if (phase != Phase.GAME || (quiz as? Sampled)?.guess(player.id, forRound, typed, done) != true) return
        answered()
    }

    private fun answered() {
        revealWhenReady()
        planWake()
        bump()
    }

    /** DJ wyrzuca odsłoniętą parę na dobre albo z [gone] równym false zmienia zdanie. */
    fun drop(key: String?, forRound: Int, gone: Boolean): Unit = lock.withLock {
        host(key)
        val current = quiz as? Sampled ?: return
        val pair = current.pair ?: return
        if (current.asking || forRound != current.round || current.dropped == gone) return
        current.dropped = gone
        samples = samples?.let { it.copy(pairs = if (gone) it.pairs - pair else it.pairs + pair) }
        phone.dropPair(pair.id, gone)
        bump()
    }

    /** DJ nie czeka, aż następny utwór ruszy sam. Powtórzone dotknięcie nie przeskakuje dwóch. */
    fun next(key: String?, forRound: Int): Unit = lock.withLock {
        host(key)
        val current = quiz ?: return
        if (phase == Phase.GAME && !current.asking && forRound == current.round) nextRound()
    }

    /** DJ zatrzymuje odliczanie do następnego utworu. */
    fun hold(key: String?, forRound: Int): Unit = lock.withLock {
        host(key)
        val current = quiz ?: return
        if (current.asking || forRound != current.round) return
        current.hold()
        planWake()
        bump()
    }

    /** Woła telefon DJ-a o porze podanej w [HostPhone.wake]: minął czas na odpowiedź albo na obejrzenie karty. */
    fun tick(): Unit = lock.withLock {
        val current = quiz ?: return
        if (phase != Phase.GAME) return
        if (current.wait() != 0L) return planWake()
        if (!current.asking) return nextRound()
        showAnswer(current)
        bump()
    }

    private fun revealWhenReady() {
        val current = quiz ?: return
        if (phase != Phase.GAME || !current.asking || !current.everyoneAnswered(players.filter { !it.away }.map { it.id })) return
        showAnswer(current)
    }

    private fun showAnswer(current: Quiz<*>) {
        current.reveal()
        val pair = (current as? Sampled)?.pair
        // Po odsłonięciu wchodzi hiphopowy utwór, żeby było słychać sampel.
        if (pair != null) turnOn(pair.song, pair.songFrom)
        planWake()
    }

    private fun nextRound() {
        val current = quiz ?: return
        val more = if (current is Sampled) pairsLeft.isNotEmpty() else rest.isNotEmpty()
        if (!current.isLast && more) return putOn(players.map(Player::id))
        val most = players.maxOf { current.pointsOf(it.id) }
        finish(if (most == 0) emptyList() else players.filter { current.pointsOf(it.id) == most })
        planWake()
        bump()
    }

    /** Losuje utwór i włącza go na telefonie DJ-a. Bez [answering] to ta sama runda, tylko z innym utworem. */
    private fun putOn(answering: List<Int>?) {
        when (val current = quiz) {
            is Melody -> {
                if (rest.isEmpty()) rest += deck
                val next = take()
                current.ask(Question.of(next, deck, random), answering)
                turnOn(next)
            }
            is Sampled -> {
                if (pairsLeft.isEmpty()) pairsLeft += samples?.pairs.orEmpty()
                val next = pairsLeft.random(random).also(pairsLeft::remove)
                current.ask(next, answering)
                turnOn(next.original, next.originalFrom)
            }
            null -> return
        }
        planWake()
        bump()
    }

    private fun turnOn(song: Song, from: Long? = null) {
        music = Music.LOADING
        phone.play(song.id, whole = true, from)
    }

    private fun planWake() = phone.wake(if (phase == Phase.GAME) quiz?.wait() else null)

    private fun playNext() {
        if (rest.isEmpty()) {
            clearCard()
            finish(leaders())
            return bump()
        }
        val next = take()
        song = next
        gap = null
        round++
        // Do pierwszej wiadomości ze Spotify mija chwila, a gracz już widzi, że coś się dzieje.
        music = Music.LOADING
        phone.play(next.id)
        bump()
    }

    private fun take(): Song = rest.pick(random).also(rest::remove)

    private fun pass() {
        val player = turn ?: return
        val heard = song != null
        clearCard()
        if (heard) phone.silence()
        turn = after(player)
    }

    private fun after(player: Player) = players[(players.indexOf(player) + 1) % players.size]

    private fun leaders() = players.filter { one -> one.cards.size == players.maxOf { it.cards.size } }

    private fun finish(best: List<Player>) {
        phase = Phase.OVER
        turn = null
        winners = best.map(Player::id)
    }

    private fun clearCard() {
        song = null
        gap = null
        reveal = null
    }

    private fun find(key: String?) = if (key == null) null else players.find { it.key == key }

    private fun isTurn(key: String?) = phase == Phase.GAME && turn != null && find(key) === turn

    private fun host(key: String?) {
        if (key != hostKey) throw Refused(HOST_ONLY)
    }

    private fun bump() {
        version++
        changed.signalAll()
    }

    companion object {
        const val MAX_PLAYERS = 10
        const val MAX_NAME = 16
        val GOALS = listOf(10, 5)
        private const val HOST_ONLY = "Tylko DJ może to zrobić."

        /** Między dwoma zapytaniami telefon na chwilę znika. Dopiero po tym czasie uznaję, że gracza nie ma. */
        const val AWAY_MS = 5_000L
    }
}
