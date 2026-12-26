package app.hipster

import kotlin.math.abs
import kotlin.random.Random

/** Utwór i trzy fałszywe odpowiedzi, dla wszystkich w tej samej kolejności. */
class Question(val song: Song, val options: List<Song>) {
    val right = options.indexOf(song)

    companion object {
        const val OPTIONS = 4

        /** Fałszywe odpowiedzi wybieram z tylu utworów najbliższych rokiem, żeby się nie powtarzały. */
        private const val NEAREST = 12

        /** Czy w grze jest z czego zrobić fałszywe odpowiedzi. */
        fun enough(deck: List<Song>) = deck.distinctBy(::mainArtist).size >= 2 * OPTIONS

        /** Fałszywe odpowiedzi są z podobnych lat, a każda ma innego wykonawcę i tytuł. */
        fun of(song: Song, deck: List<Song>, random: Random): Question {
            val wrong = deck.shuffled(random)
                .filter { !sameArtist(it, song) && mainTitle(it) != mainTitle(song) }
                .distinctBy(::mainArtist)
                // Dwa takie same tytuły zdradzałyby, że żaden nie jest dobry.
                .distinctBy(::mainTitle)
                .sortedBy { abs(it.year - song.year) }
                .take(NEAREST).shuffled(random).take(OPTIONS - 1)
            // Utwór z bardzo wieloma wykonawcami mógłby wykluczyć za dużo innych.
            val more = if (wrong.size < OPTIONS - 1) deck.filter { it != song && it !in wrong }.take(OPTIONS - 1 - wrong.size) else emptyList()
            return Question(song, (wrong + more + song).shuffled(random))
        }

        private fun mainArtist(song: Song) = song.artist.substringBefore(", ").trim().lowercase()

        /** Bez dopisków w rodzaju „- Remastered 2011” i „(Live)”. */
        private fun mainTitle(song: Song) = song.title.substringBefore(" - ").substringBefore(" (").trim().lowercase()

        /** Także wtedy, gdy ktoś z wykonawców jest w obu utworach. */
        private fun sameArtist(one: Song, other: Song): Boolean {
            fun names(song: Song) = song.artist.split(", ").map { it.trim().lowercase() }.toSet()
            return names(one).any(names(other)::contains)
        }
    }
}

/** „Jaka to melodia?”: cztery odpowiedzi, a im szybciej, tym więcej punktów. */
class Melody(rounds: Int, now: () -> Long, saved: SavedQuiz? = null) : Quiz<Int>(rounds, now, saved) {
    private var question: Question? = null
    override val limit get() = LIMIT_MS
    override val pause get() = PAUSE_MS

    fun ask(next: Question, players: List<Int>?) {
        question = next
        begin(players)
    }

    /** Zwraca, czy odpowiedź się liczy. Zmienić się jej nie da. */
    fun answer(player: Int, forRound: Int, choice: Int): Boolean {
        if (choice !in question?.options.orEmpty().indices || !accepts(player, forRound)) return false
        answers[player] = Given(choice, elapsed)
        return true
    }

    override fun score() = answers.mapValues { (_, given) -> if (given.what == question?.right) worth(given.at) else 0 }

    override fun QuizView.fill(player: Int?) = copy(
        choices = question?.options?.takeIf { started }?.map { Choice(it.artist, it.title) },
        yours = answers[player]?.what,
        right = question?.right?.takeIf { revealed },
        card = question?.song?.shown()?.takeIf { revealed },
        results = results?.map { it.copy(choice = answers[it.player]?.what) },
    )

    companion object {
        const val LIMIT_MS = 20_000L
        const val PAUSE_MS = 8_000L
        const val MOST = 100
        const val LEAST = 50

        /** Dobra odpowiedź po [ms] milisekundach. */
        fun worth(ms: Long) = MOST - ((MOST - LEAST) * ms.coerceIn(0, LIMIT_MS) / LIMIT_MS).toInt()
    }
}
