package app.hipster

import java.text.Normalizer
import kotlin.math.abs

/** Co wpisał gracz. Puste pole oznacza, że nie wie. */
data class Guess(val artist: String = "", val album: String = "", val year: Int? = null) {
    val isEmpty get() = artist.isBlank() && album.isBlank() && year == null
}

/** Punkty za każdą część odpowiedzi. [first] to premia dla pierwszego, kto wiedział wszystko. */
data class Hits(val artist: Int, val album: Int, val year: Int, val first: Int = 0) {
    val total get() = artist + album + year + first
    val isPerfect get() = artist == ARTIST && album == ALBUM && year == YEAR

    companion object {
        const val ARTIST = 3
        const val ALBUM = 2
        const val YEAR = 3
        const val FIRST = 2

        fun of(guess: Guess, pair: Sample) = Hits(
            artist = if (guess.artist.isOneOf(pair.artists)) ARTIST else 0,
            album = if (guess.album.isOneOf(pair.albums)) ALBUM else 0,
            year = when (guess.year?.let { abs(it - pair.song.year) }) {
                0 -> YEAR
                1 -> YEAR - 1
                2, 3 -> YEAR - 2
                else -> 0
            },
        )
    }
}

/** „Who sampled?”: gra oryginał, a zgaduje się hiphopowy utwór, który go wykorzystał. */
class Sampled(rounds: Int, now: () -> Long, saved: SavedQuiz? = null) : Quiz<Guess>(rounds, now, saved) {
    var pair: Sample? = null
        private set
    private var hits = emptyMap<Int, Hits>()

    /** Wpisane, ale jeszcze bez „Gotowe”. Liczy się, gdy skończy się czas. */
    private val drafts = mutableMapOf<Int, Guess>()

    /** Do kiedy odpowiadają pozostali, skoro ktoś już skończył. */
    private var hurry = LIMIT_MS
    override val limit get() = minOf(LIMIT_MS, hurry)
    override val pause get() = PAUSE_MS

    /** DJ uznał, że ta para jest zła. */
    var dropped = false

    fun ask(next: Sample, players: List<Int>?) {
        pair = next
        drafts.clear()
        hits = emptyMap()
        hurry = LIMIT_MS
        dropped = false
        begin(players)
    }

    /** Zapamiętuje, co gracz wpisał. Z [done] kończy i nic już nie zmieni. Zwraca, czy skończył. */
    fun guess(player: Int, forRound: Int, typed: Guess, done: Boolean): Boolean {
        if (!accepts(player, forRound)) return false
        val guess = typed.copy(artist = typed.artist.trim().take(MAX_TEXT), album = typed.album.trim().take(MAX_TEXT))
        drafts[player] = guess
        if (!done) return false
        answers[player] = Given(guess, elapsed)
        // Kto się od razu poddaje, nie pogania reszty.
        if (!guess.isEmpty) hurry = minOf(hurry, elapsed + HURRY_MS)
        return true
    }

    override fun score(): Map<Int, Int> {
        val pair = pair ?: return emptyMap()
        val rated = answers.mapValues { (_, given) -> Hits.of(given.what, pair) }
        val first = rated.entries.firstOrNull { it.value.isPerfect }?.key
        val late = drafts.filter { (player, guess) -> player !in answers && !guess.isEmpty }.mapValues { (_, guess) -> Hits.of(guess, pair) }
        hits = rated.mapValues { (player, hits) -> if (player == first) hits.copy(first = Hits.FIRST) else hits } + late
        return hits.mapValues { it.value.total }
    }

    override fun forget(player: Int) {
        super.forget(player)
        drafts -= player
    }

    override fun QuizView.fill(player: Int?): QuizView {
        val shown = pair?.takeIf { revealed }
        return copy(
            guess = drafts[player],
            card = shown?.song?.shown(),
            album = shown?.albums?.first(),
            original = shown?.original?.shown(),
            dropped = this@Sampled.dropped.takeIf { shown != null },
            results = results?.map { it.copy(guess = drafts[it.player]?.takeUnless(Guess::isEmpty), hits = hits[it.player]) },
        )
    }

    companion object {
        const val LIMIT_MS = 60_000L

        /** Tyle zostaje pozostałym, gdy ktoś pierwszy skończy. */
        const val HURRY_MS = 20_000L

        /** Dłużej niż w „Jaka to melodia?”, bo hiphopowy utwór dopiero się zaczyna i jest co porównać. */
        const val PAUSE_MS = 20_000L
        private const val MAX_TEXT = 80
    }
}

/** Czy to ta sama nazwa, bez zwracania uwagi na wielkość liter, znaki diakrytyczne, kropki i „The”. */
private fun String.isOneOf(names: List<String>): Boolean {
    val typed = plain()
    return typed.isNotEmpty() && names.any { it.plain() == typed }
}

fun String.plain(): String = Normalizer.normalize(lowercase(), Normalizer.Form.NFD)
    .replace('ł', 'l').replace("&", " and ").replace('$', 's')
    .replace(Regex("""\p{M}"""), "")
    .replace(Regex("""^\s*the\s+"""), "")
    .replace(Regex("""[^\p{L}\p{N}]"""), "")
