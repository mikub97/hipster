package app.hipster

import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.random.Random

/** Karta z odpowiedzią. [id] to utwór w Spotify i nigdy nie opuszcza telefonu DJ-a. */
data class Song(val id: String, val artist: String, val title: String, val year: Int) {
    fun shown() = SongView(artist, title, year)
}

data class SongView(val artist: String, val title: String, val year: Int)
data class GameInfo(val id: String, val name: String, val count: Int)

/** Gry do wyboru. [offline] oznacza, że nie ma internetu i widać tylko te pobrane wcześniej. */
data class Library(val games: List<GameInfo> = emptyList(), val loading: Boolean = false, val offline: Boolean = false, val problem: String? = null)

data class Seat(val id: Int, val name: String, val isHost: Boolean, val away: Boolean, val cards: List<SongView>)

/** Ostatnio położona karta. Gdy pasuje, jest już na osi gracza, na miejscu [gap]. */
data class Reveal(val player: Int, val gap: Int, val fits: Boolean, val card: SongView)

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
    val goal: Int,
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
)

/** Stan stołu do wznowienia gry. Zawiera odpowiedzi i klucze graczy, więc zostaje w telefonie DJ-a. */
data class SavedTable(
    val version: Int,
    val players: List<SavedPlayer>,
    val nextId: Int,
    val game: GameInfo?,
    val deck: List<Song>,
    val rest: List<Song>,
    val goal: Int,
    val phase: Phase,
    val turn: Int?,
    val song: Song?,
    val gap: Int?,
    val reveal: Reveal?,
    val round: Int,
    val winners: List<Int>,
)

data class SavedPlayer(val id: Int, val key: String, val name: String, val cards: List<Song>)

/** To, o co stół prosi telefon DJ-a. Żadne z tych poleceń nie czeka na wynik. */
interface HostPhone {
    fun play(trackId: String)
    fun toggle()
    fun restart()
    fun silence()

    /** Wynik trafia do [Table.showLibrary] albo [Table.libraryFailed]. */
    fun loadLibrary()

    /** Wynik trafia do [Table.useGame] albo [Table.libraryFailed]. */
    fun loadGame(id: String)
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
    private var goal = GOALS.first()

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
            goal = saved.goal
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
            version, players.map { SavedPlayer(it.id, it.key, it.name, it.cards.toList()) }, nextId, game, deck, rest.toList(), goal,
            phase, turn?.id, song, gap, reveal, round, winners,
        )
    }

    /** Po wznowieniu muzyka już nie gra, więc wylosowany utwór zaczyna się od początku. */
    fun resume(): Unit = lock.withLock {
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
            goal = goal,
            phase = phase,
            players = players.map { Seat(it.id, it.name, it.key == hostKey, it.away, it.cards.map(Song::shown)) },
            turn = turn?.id,
            listening = song != null,
            gap = gap,
            reveal = reveal,
            round = round,
            left = rest.size,
            music = music,
            winners = winners,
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
        if (gone.isNotEmpty()) bump()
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
        if (phase == Phase.GAME && rest.isEmpty()) throw Refused("Karty się skończyły. Dosiądź się do następnej partii.")
        val player = Player(nextId++, if (key == hostKey) hostKey else newKey(), name)
        player.seenAt = now()
        // Spóźniony gracz też zaczyna od jednej karty i jest ostatni w kolejce.
        if (phase == Phase.GAME) player.cards += take()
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

    // Rozgrywka

    fun start(key: String?): Unit = lock.withLock {
        host(key)
        if (phase != Phase.LOBBY) return
        if (game == null) throw Refused("Najpierw wybierz grę.")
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
        if (phase != Phase.GAME) return
        pass()
        bump()
    }

    /** Spotify nie zagrało utworu, więc DJ bierze dla tej samej osoby inną kartę. */
    fun replaceSong(): Unit = lock.withLock {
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

    /** Najpierw losuje rok, a potem kartę z tego roku, żeby lata były równe, nawet gdy w grze nie są. */
    private fun take(): Song = rest.groupBy(Song::year).values.random(random).random(random).also(rest::remove)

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
