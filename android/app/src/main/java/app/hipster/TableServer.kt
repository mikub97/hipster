package app.hipster

import com.google.gson.Gson
import com.google.gson.JsonParseException
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Podaje planszę przeglądarkom graczy w tej samej sieci. Bez [code] z linku nie pokaże stołu ani nie przyjmie ruchu.
 *
 * GET /stan?po=N odpowiada, gdy stan jest nowszy niż N, a najpóźniej po [holdMs]. POST /ruch zmienia stan.
 * Klucz gracza jest w nagłówku, więc nie zostaje w historii przeglądarki.
 */
class TableServer(
    private val table: Table,
    private val code: String,
    private val holdMs: Long = 10_000,
    private val page: (String) -> ByteArray?,
) : Closeable {
    private val gson = Gson()
    private val socket = listen()
    private val workers = ThreadPoolExecutor(0, MAX_CONNECTIONS, 30, TimeUnit.SECONDS, SynchronousQueue()) { work ->
        Thread(work, "stol-gracz").apply { isDaemon = true }
    }
    val port get() = socket.localPort

    init {
        thread(name = "stol", isDaemon = true) {
            while (!socket.isClosed) {
                val client = try {
                    socket.accept()
                } catch (_: IOException) {
                    continue
                }
                try {
                    workers.execute { client.use(::serve) }
                } catch (_: RejectedExecutionException) {
                    client.close()
                }
            }
        }
    }

    override fun close() {
        socket.close()
        workers.shutdownNow()
    }

    /** Stały port, żeby po ponownym otwarciu stołu przeglądarka gracza pamiętała jego imię. */
    private fun listen() = try {
        bind(PORT)
    } catch (_: IOException) {
        bind(0)
    }

    private fun bind(port: Int) = ServerSocket().apply {
        try {
            reuseAddress = true
            bind(InetSocketAddress(port))
        } catch (error: IOException) {
            close()
            throw error
        }
    }

    private class Request(val method: String, val path: String, val query: String, val headers: Map<String, String>, val body: String)

    /** Jedno polecenie gracza. Pola, których dany ruch nie używa, są puste. */
    private class Move(
        val type: String?, val name: String?, val id: Int?, val gap: Int?, val game: String?, val goal: Int?, val mode: String?, val rounds: Int?,
        val round: Int?, val choice: Int?, val artist: String?, val album: String?, val year: Int?, val done: Boolean?,
    )
    private class Joined(val key: String)
    private class Failure(val error: String)

    /** Odpowiedź, która kończy zapytanie z błędem. */
    private class Rejected(val status: String, message: String) : Exception(message)

    private fun serve(client: Socket) {
        try {
            client.soTimeout = READ_TIMEOUT_MS
            val request = try {
                read(client.getInputStream())
            } catch (error: Rejected) {
                return client.answer(error.status, Failure(error.message!!))
            } ?: return
            try {
                when {
                    request.method == "GET" && request.path == "/stan" -> state(client, request)
                    request.method == "GET" && request.path == "/podpowiedzi" -> {
                        player(request)
                        client.answer("200 OK", table.hints())
                    }
                    request.method == "POST" && request.path == "/ruch" -> client.answer("200 OK", move(request))
                    request.method == "GET" -> file(client, request.path)
                    else -> throw Rejected("405 Method Not Allowed", "Nie ma takiego polecenia.")
                }
            } catch (error: Rejected) {
                client.answer(error.status, Failure(error.message!!))
            } catch (error: Refused) {
                client.answer("409 Conflict", Failure(error.message!!))
            }
        } catch (_: IOException) {
            // Gracz zamknął stronę albo stracił zasięg. Jego telefon sam zapyta ponownie.
        } catch (_: InterruptedException) {
            // DJ zamknął stół.
        }
    }

    private fun state(client: Socket, request: Request) {
        val key = player(request)
        val after = Regex("""po=(\d{1,9})""").matchEntire(request.query)?.groupValues?.get(1)?.toInt() ?: 0
        table.startedWatching(key)
        try {
            var waited = 0L
            while (!table.awaitChange(after, STEP_MS) && waited < holdMs) {
                waited += STEP_MS
                if (client.isGone()) return
            }
            client.answer("200 OK", table.view(key))
        } finally {
            table.stoppedWatching(key)
        }
    }

    private fun move(request: Request): Any {
        val key = player(request)
        val move = try {
            gson.fromJson(request.body, Move::class.java)
        } catch (_: JsonParseException) {
            null
        }
        fun <T> need(value: T?) = value ?: throw Rejected("400 Bad Request", "Nie rozumiem tego ruchu.")
        when (move?.type) {
            "join" -> return Joined(table.join(key, move.name.orEmpty()))
            "remove" -> table.remove(key, need(move.id))
            "earlier" -> table.move(key, need(move.id), later = false)
            "later" -> table.move(key, need(move.id), later = true)
            "library" -> table.openLibrary(key)
            "pick" -> table.pick(key, need(move.game))
            "goal" -> table.setGoal(key, need(move.goal))
            "mode" -> table.setMode(key, need(Mode.entries.find { it.name == move.mode }))
            "rounds" -> table.setRounds(key, need(move.rounds))
            "start" -> table.start(key)
            "again" -> table.again(key)
            "draw" -> table.draw(key)
            "aim" -> table.aim(key, need(move.gap))
            "place" -> table.place(key, need(move.gap))
            "skip" -> table.skip(key)
            "answer" -> table.answer(key, need(move.round), need(move.choice))
            "guess" -> table.guess(key, need(move.round), Guess(move.artist.orEmpty(), move.album.orEmpty(), move.year), move.done == true)
            "drop" -> table.drop(key, need(move.round), gone = true)
            "keep" -> table.drop(key, need(move.round), gone = false)
            "next" -> table.next(key, need(move.round))
            "hold" -> table.hold(key, need(move.round))
            "toggle" -> table.toggleMusic(key)
            "restart" -> table.restartMusic(key)
            else -> need(null)
        }
        return table.view(key)
    }

    /** Sprawdza kod stołu i zwraca klucz gracza, jeśli już go ma. */
    private fun player(request: Request): String? {
        if (request.headers["x-stol"] != code) throw Rejected("403 Forbidden", "Tego stołu już nie ma.")
        return request.headers["x-gracz"]
    }

    private fun file(client: Socket, path: String) {
        val name = if (path == "/") "index.html" else path.drop(1)
        val bytes = (if (FILE.matches(name)) page(name) else null) ?: throw Rejected("404 Not Found", "Nie ma takiej strony.")
        // Nazwy plików poza samymi stronami zmieniają się razem z treścią.
        val cache = if (name.endsWith(".html")) "no-cache" else "max-age=31536000, immutable"
        client.send("200 OK", typeOf(name), bytes, cache)
    }

    private fun Socket.answer(status: String, body: Any) = send(status, TYPES.getValue("json"), gson.toJson(body).toByteArray(), "no-store")

    private fun Socket.send(status: String, type: String, body: ByteArray, cache: String) = getOutputStream().run {
        val head = listOf(
            "HTTP/1.1 $status", "Content-Type: $type", "Content-Length: ${body.size}", "Cache-Control: $cache", "Connection: close",
            "Content-Security-Policy: $POLICY", "X-Content-Type-Options: nosniff", "Referrer-Policy: no-referrer",
        )
        write((head.joinToString("\r\n") + "\r\n\r\n").toByteArray())
        write(body)
        flush()
    }

    /** Czy przeglądarka przerwała czekanie. Po wysłaniu zapytania nic już nie przysyła, więc wystarczy sprawdzić koniec połączenia. */
    private fun Socket.isGone(): Boolean {
        soTimeout = 1
        return try {
            getInputStream().read() < 0
        } catch (_: SocketTimeoutException) {
            false
        } finally {
            soTimeout = READ_TIMEOUT_MS
        }
    }

    private fun read(input: InputStream): Request? {
        val first = input.line() ?: return null
        val (method, target) = first.split(' ').takeIf { it.size == 3 } ?: throw Rejected("400 Bad Request", "Nie rozumiem tego zapytania.")
        val headers = mutableMapOf<String, String>()
        while (true) {
            val line = input.line() ?: return null
            if (line.isEmpty()) break
            if (headers.size == MAX_HEADERS) throw Rejected("431 Request Header Fields Too Large", "Za długie zapytanie.")
            headers[line.substringBefore(':').trim().lowercase()] = line.substringAfter(':', "").trim()
        }
        val length = headers["content-length"]?.let { it.toIntOrNull() ?: -1 } ?: 0
        if (length !in 0..MAX_BODY) throw Rejected("413 Content Too Large", "Za długie zapytanie.")
        val body = ByteArray(length)
        var filled = 0
        while (filled < length) {
            val count = input.read(body, filled, length - filled)
            if (count < 0) return null
            filled += count
        }
        return Request(method, target.substringBefore('?'), target.substringAfter('?', ""), headers, body.decodeToString())
    }

    /** Czyta po jednym bajcie, bo za nagłówkami może iść treść. Zapytania są krótkie. */
    private fun InputStream.line(): String? {
        val line = StringBuilder()
        while (true) {
            val byte = read()
            if (byte < 0) return null
            if (byte == '\n'.code) return line.toString().removeSuffix("\r")
            if (line.length == MAX_LINE) throw Rejected("431 Request Header Fields Too Large", "Za długie zapytanie.")
            line.append(byte.toChar())
        }
    }

    companion object {
        fun typeOf(name: String) = TYPES[name.substringAfterLast('.')] ?: "application/octet-stream"

        private const val PORT = 8080
        private const val MAX_CONNECTIONS = 60
        private const val MAX_HEADERS = 60
        private const val MAX_LINE = 4_096
        private const val MAX_BODY = 4_096
        private const val READ_TIMEOUT_MS = 5_000

        /** Co tyle sprawdzam, czy czekający gracz nie zamknął strony. */
        private const val STEP_MS = 1_000L

        private val FILE = Regex("""[\w-]+(\.[\w-]+)*(/[\w-]+(\.[\w-]+)*)?""")
        private val TYPES = mapOf(
            "html" to "text/html; charset=utf-8", "js" to "text/javascript; charset=utf-8", "css" to "text/css; charset=utf-8",
            "json" to "application/json; charset=utf-8", "svg" to "image/svg+xml", "png" to "image/png", "woff2" to "font/woff2",
        )
        private const val POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
            "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }
}
