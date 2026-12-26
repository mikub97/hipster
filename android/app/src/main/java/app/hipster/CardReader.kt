package app.hipster

/** Decyduje, co zrobić z kodami widocznymi w jednej klatce z aparatu. */
class CardReader(private var ignored: String?, private var ignoredSeenAt: Long) {
    sealed interface Result {
        data object Nothing : Result
        data object NotACard : Result
        data object TwoCards : Result
        data class Card(val uri: String) : Result
    }

    fun read(codes: List<String>, now: Long): Result {
        val cards = codes.mapNotNull(::trackUri).distinct()
        // Karta, która przed chwilą grała, często leży jeszcze przed aparatem. Wróci do gry, gdy zniknie z kadru.
        if (ignored != null) {
            if (ignored in cards) ignoredSeenAt = now
            else if (now - ignoredSeenAt > FORGET_MS) ignored = null
        }
        val fresh = cards - setOfNotNull(ignored)
        return when {
            fresh.size == 1 -> Result.Card(fresh.single())
            fresh.size > 1 -> Result.TwoCards
            codes.isNotEmpty() && cards.isEmpty() -> Result.NotACard
            else -> Result.Nothing
        }
    }

    private companion object {
        const val FORGET_MS = 1_000L
    }
}
