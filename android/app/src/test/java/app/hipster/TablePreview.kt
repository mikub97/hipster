package app.hipster

import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.random.Random

/**
 * Stół na komputerze, do pracy nad planszą bez telefonu i bez Spotify. Utwory są wymyślone, a muzyka tylko udaje, że gra.
 * Uruchamia się z folderu android/app: argumenty to kod stołu, klucz DJ-a i link pokazywany graczom.
 */
fun main(args: Array<String>) {
    val (code, hostKey, invite) = args
    val later = Executors.newSingleThreadScheduledExecutor()
    lateinit var table: Table
    fun soon(ms: Long, action: () -> Unit) { later.schedule(action, ms, TimeUnit.MILLISECONDS) }
    val phone = object : HostPhone {
        private var waking: ScheduledFuture<*>? = null
        override fun wake(ms: Long?) {
            waking?.cancel(false)
            waking = ms?.let { later.schedule({ table.tick() }, it, TimeUnit.MILLISECONDS) }
        }
        override fun play(trackId: String, whole: Boolean, from: Long?) = soon(400) { table.music = Music.PLAYING }
        override fun loadSamples() = soon(600) { table.useSamples(inventedSamples()) }
        override fun dropPair(id: String, gone: Boolean) = Unit
        override fun toggle() = soon(50) { table.music = if (table.music == Music.PLAYING) Music.PAUSED else Music.PLAYING }
        override fun restart() = play("")
        override fun silence() = soon(50) { table.music = Music.NONE }
        override fun loadLibrary() = soon(300) { table.showLibrary(Library(listOf(GameInfo("rock", "Rock", 97), GameInfo("mala", "Na próbę, z dłuższą nazwą", 12)))) }
        override fun loadGame(id: String) = soon(300) {
            val years = if (id == "mala") (1970..2014 step 4).toList() else (1964..2021).toList() + (1972..2010)
            table.useGame(GameInfo(id, if (id == "mala") "Na próbę, z dłuższą nazwą" else "Rock", years.size), years.mapIndexed { index, year -> invented(index, year) })
        }
    }
    var keys = 0
    table = Table(hostKey, phone, newKey = { "gracz-${++keys}" }, now = { System.nanoTime() / 1_000_000 }, random = Random(args.getOrNull(3)?.toInt() ?: 1))
    val server = TableServer(table, code) { name -> File("src/main/assets/table", name).takeIf { it.isFile }?.readBytes() }
    table.invite = invite.takeIf { it != "-" }
    println("http://127.0.0.1:${server.port}/#$code/$hostKey")
    Thread.currentThread().join()
}

private val ARTISTS = listOf("Broda", "Wąs i Spółka", "Rogowe Oprawki", "Orkiestra Reprezentacyjna Kawiarni pod Zegarem", "Igła w Rowku", "Adapter",
    "Fajka", "Trzy Swetry", "Kapela z Trzeciego Piętra bez Windy", "Gramofon", "Szalik", "Kwiaciarnia Nocna", "Rower")
private val TITLES = listOf("Winyl w kieszeni", "Kawa o północy", "Sweter po dziadku", "Ostatni tramwaj", "Pocztówka z molo", "Piosenka o tym, że tytuł bywa naprawdę bardzo długi - wersja z koncertu", "Neon")
private val ALBUMS = listOf("Pierwszy nakład", "Drugie bicie", "Kawa i rymy", "Broda na bicie: opowieści z osiedla przy torach", "Trzaski", "Pętla", "Nocny autobus", "Wosk", "Cztery ściany", "Blok 7", "Kasety", "Bit z piwnicy")
private fun inventedSamples(): SampleList {
    val pairs = (0 until 12).map { index ->
        val rapper = "Raper ${ARTISTS[index]}"
        Sample(invented(index, 1965 + index), 5_000, Song("hh$index", rapper, TITLES[(index + 3) % TITLES.size], 1994 + index * 2), 0, listOf(rapper), listOf(ALBUMS[index]))
    }
    return SampleList(pairs, Hints((pairs.map { it.artists.first() } + ARTISTS.map { "MC $it" }).sorted(), (ALBUMS + ALBUMS.map { "$it 2" }).sorted()))
}
private fun invented(index: Int, year: Int) = Song("$index", ARTISTS[index % ARTISTS.size], TITLES[index % TITLES.size], year)
