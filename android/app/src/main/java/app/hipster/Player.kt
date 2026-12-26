package app.hipster

/** Stan odtwarzacza. Celowo bez tytułu i wykonawcy, bo to są odpowiedzi w grze. */
data class PlayerState(val uri: String, val paused: Boolean, val positionMs: Long, val durationMs: Long)

/** To, czego gra potrzebuje od Spotify. W testach zastępuje to atrapa. */
interface Player {
    val isConnected: Boolean

    /** Wynik przychodzi do [Listener]. Kolejne wywołanie w trakcie łączenia nic nie robi. */
    fun connect()
    fun disconnect()
    fun play(uri: String)
    fun pause()
    fun resume()
    fun seekTo(positionMs: Long)

    /** Na ile przed końcem utworu Spotify zaczyna już następny (przenikanie utworów). */
    val crossfadeMs: Long

    interface Listener {
        fun onConnected()
        fun onState(state: PlayerState)
        fun onConsentNeeded()

        /** Zerwane połączenie, które warto po cichu nawiązać jeszcze raz. */
        fun onConnectionLost()
        fun onProblem(problem: Problem, details: String)
    }
}

/** Zegar i odliczanie. W testach czas płynie na żądanie. */
interface Timer {
    fun now(): Long

    /** Zastępuje wcześniejsze odliczanie z tym samym kluczem. */
    fun schedule(key: String, delayMs: Long, action: () -> Unit)
    fun cancel(key: String)
}
