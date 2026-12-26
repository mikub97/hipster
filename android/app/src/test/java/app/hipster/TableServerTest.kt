package app.hipster

import com.google.gson.Gson
import com.google.gson.JsonObject
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val CODE = "abc234"
private const val HOST_KEY = "klucz-dj"
private const val HOLD_MS = 2_000L

/** Prawdziwe połączenia z serwerem uruchomionym na tym komputerze. */
class TableServerTest {
    private var keys = 0

    /** O tyle zegar stołu wyprzedza prawdziwy. Dzięki temu test nie czeka, aż gracz zostanie uznany za nieobecnego. */
    @Volatile private var ahead = 0L
    private val table = Table(HOST_KEY, FakePhone(), newKey = { "klucz-${++keys}" }, now = { System.nanoTime() / 1_000_000 + ahead })
    private val pages = mapOf("index.html" to "<p>ąę</p>", "assets/plansza-A_b1.js" to "1")
    private val server = TableServer(table, CODE, HOLD_MS) { pages[it]?.toByteArray() }
    private val players = Executors.newCachedThreadPool()

    @After fun close() {
        players.shutdownNow()
        server.close()
    }

    private class Answer(val status: Int, val text: String, val type: String?) {
        val json: JsonObject get() = Gson().fromJson(text, JsonObject::class.java)
    }

    private fun ask(path: String, key: String? = null, code: String? = CODE, body: String? = null): Answer {
        val connection = URI("http://127.0.0.1:${server.port}$path").toURL().openConnection() as HttpURLConnection
        connection.readTimeout = 20_000
        code?.let { connection.setRequestProperty("X-Stol", it) }
        key?.let { connection.setRequestProperty("X-Gracz", it) }
        if (body != null) {
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toByteArray()) }
        }
        val status = connection.responseCode
        val text = (if (status < 400) connection.inputStream else connection.errorStream)?.use { it.readBytes().decodeToString() }.orEmpty()
        return Answer(status, text, connection.contentType)
    }

    private fun join(name: String, key: String? = null) = ask("/ruch", key, body = """{"type":"join","name":"$name"}""").json["key"].asString

    @Test fun `podaje planszę każdemu, a nieznane i podejrzane ścieżki odrzuca`() {
        val home = ask("/", code = null)
        assertEquals("<p>ąę</p>", home.text)
        assertEquals("text/html; charset=utf-8", home.type)
        assertEquals("1", ask("/assets/plansza-A_b1.js", code = null).text)
        for (path in listOf("/nie-ma.js", "/../index.html", "/assets/../index.html", "//index.html", "/assets/%2e%2e/index.html")) assertEquals(path, 404, ask(path).status)
    }

    @Test fun `bez kodu z linku nie ma ani stanu, ani ruchów`() {
        for (code in listOf(null, "zly", "")) {
            assertEquals(403, ask("/stan?po=0", code = code).status)
            assertEquals(403, ask("/ruch", code = code, body = """{"type":"join","name":"Jan"}""").status)
        }
        assertTrue(table.view(null).players.isEmpty())
    }

    @Test fun `dołączenie z polskimi znakami i odmowa z powodem`() {
        val key = join("Żaneta 🎧")
        val seen = ask("/stan?po=0", key).json
        assertEquals("Żaneta 🎧", seen["players"].asJsonArray[0].asJsonObject["name"].asString)
        assertEquals(1, seen["you"].asInt)
        val refused = ask("/ruch", body = """{"type":"join","name":"żaneta 🎧"}""")
        assertEquals(409, refused.status)
        assertEquals("Przy stole już jest żaneta 🎧. Wpisz inne imię.", refused.json["error"].asString)
    }

    @Test fun `popsute i za duże zapytania dostają błąd, a serwer działa dalej`() {
        for (body in listOf("", "{", "[]", "null", """{"type":"czary"}""", """{"type":"remove"}""", """{"type":"remove","id":"x"}""", """{"type":"aim"}""", """{"type":"pick"}""", """{"type":"goal"}""")) {
            assertEquals(body, 400, ask("/ruch", HOST_KEY, body = body).status)
        }
        assertEquals(413, ask("/ruch", body = "x".repeat(5_000)).status)
        assertEquals(405, raw("DELETE / HTTP/1.1\r\n\r\n"))
        assertEquals(400, raw("ble\r\n\r\n"))
        assertEquals(431, raw("GET /" + "x".repeat(5_000) + " HTTP/1.1\r\n\r\n"))
        assertEquals(413, raw("POST /ruch HTTP/1.1\r\nContent-Length: -5\r\n\r\n"))
        assertEquals(200, ask("/").status)
    }

    private fun raw(text: String): Int = Socket("127.0.0.1", server.port).use {
        it.getOutputStream().write(text.toByteArray())
        it.getInputStream().bufferedReader().readLine().split(' ')[1].toInt()
    }

    @Test fun `zmiana dociera od razu do dziesięciu czekających graczy`() {
        join("Ola", HOST_KEY)
        val guests = (2..10).map { join("Gracz $it") }
        val version = table.view(null).version
        val waiting = (guests + HOST_KEY).map { key -> players.submit(Callable { ask("/stan?po=$version", key).json to System.nanoTime() }) }
        Thread.sleep(300)
        assertFalse(waiting.any { it.isDone })
        val changed = System.nanoTime()
        ask("/ruch", HOST_KEY, body = """{"type":"later","id":1}""")
        for (answer in waiting) {
            val (seen, at) = answer.get(5, TimeUnit.SECONDS)
            assertEquals("Gracz 2", seen["players"].asJsonArray[0].asJsonObject["name"].asString)
            assertTrue(at - changed < 500_000_000)
        }
    }

    @Test fun `po zamknięciu strony gracz znika, a po powrocie jest z powrotem`() {
        val key = join("Jan")
        fun away() = table.view(null).players.single().away
        val waiting = Socket("127.0.0.1", server.port)
        waiting.getOutputStream().write("GET /stan?po=${table.view(null).version} HTTP/1.1\r\nX-Stol: $CODE\r\nX-Gracz: $key\r\n\r\n".toByteArray())
        Thread.sleep(300)
        assertFalse(away())
        // Dopóki zapytanie czeka, gracz jest obecny, choćby minęła minuta.
        ahead += 60_000
        table.awaitChange(0, 0)
        assertFalse(away())
        waiting.close()
        // Serwer zauważa zamknięcie w ciągu sekundy, a potem liczy się czas nieobecności.
        Thread.sleep(1_300)
        ahead += Table.AWAY_MS
        table.awaitChange(0, 0)
        assertTrue(away())
        ask("/stan?po=0", key)
        assertFalse(away())
    }

    @Test fun `cała kolejka przez sieć, bez odpowiedzi przed odsłonięciem`() {
        fun move(key: String, body: String) = ask("/ruch", key, body = body)
        join("Ola", HOST_KEY)
        val jan = join("Jan")
        table.useGame(GameInfo("proba", "Próba", 61), songs(1960..2020))
        assertEquals(409, move(jan, """{"type":"start"}""").status)
        assertEquals(200, move(HOST_KEY, """{"type":"goal","goal":5}""").status)
        assertEquals("GAME", move(HOST_KEY, """{"type":"start"}""").json["phase"].asString)
        move(HOST_KEY, """{"type":"draw"}""")
        move(HOST_KEY, """{"type":"aim","gap":1}""")
        val before = ask("/stan?po=0", jan)
        assertEquals(1, before.json["gap"].asInt)
        assertTrue(before.json["listening"].asBoolean)
        assertFalse(before.json.has("reveal"))
        val after = move(HOST_KEY, """{"type":"place","gap":0}""").json
        val year = after["reveal"].asJsonObject["card"].asJsonObject["year"].asInt
        assertFalse(before.text, "\"year\":$year" in before.text || "utwor" in before.text)
        assertEquals(2, after["turn"].asInt)
    }

    @Test fun `runda Jaka to melodia przez sieć, bez zdradzania, która odpowiedź jest dobra`() {
        fun move(key: String, body: String) = ask("/ruch", key, body = body)
        join("Ola", HOST_KEY)
        val jan = join("Jan")
        table.useGame(GameInfo("proba", "Próba", 61), songs(1960..2020))
        for (body in listOf("""{"type":"mode"}""", """{"type":"mode","mode":"CZARY"}""", """{"type":"rounds"}""", """{"type":"answer","choice":1}""", """{"type":"answer","round":1}""", """{"type":"next"}""", """{"type":"hold"}""")) {
            assertEquals(body, 400, move(HOST_KEY, body).status)
        }
        assertEquals(409, move(jan, """{"type":"mode","mode":"MELODY"}""").status)
        assertEquals("MELODY", move(HOST_KEY, """{"type":"mode","mode":"MELODY"}""").json["mode"].asString)
        assertEquals(20, move(HOST_KEY, """{"type":"rounds","rounds":20}""").json["rounds"].asInt)
        val started = move(HOST_KEY, """{"type":"start"}""").json["quiz"].asJsonObject
        assertFalse(started.has("choices"))

        table.music = Music.PLAYING
        val before = ask("/stan?po=0", jan)
        val choices = before.json["quiz"].asJsonObject["choices"].asJsonArray
        assertEquals(4, choices.size())
        // Zmyślone tytuły zawierają rok, więc szukam pól, a nie samych liczb.
        for (secret in listOf("\"right\"", "\"card\"", "\"year\"", "\"results\"", "\"yours\"", "utwor")) assertFalse(secret, secret in before.text)

        assertEquals(200, move(jan, """{"type":"answer","round":1,"choice":2}""").status)
        val waiting = ask("/stan?po=0", HOST_KEY)
        assertEquals(2, waiting.json["quiz"].asJsonObject["answered"].asJsonArray.single().asInt)
        for (secret in listOf("\"right\"", "\"card\"", "\"year\"", "\"results\"", "\"yours\"", "utwor")) assertFalse(secret, secret in waiting.text)
        val after = move(HOST_KEY, """{"type":"answer","round":1,"choice":2}""").json["quiz"].asJsonObject
        val right = choices[after["right"].asInt].asJsonObject
        assertEquals(right["title"].asString, after["card"].asJsonObject["title"].asString)

        assertEquals(409, move(jan, """{"type":"next","round":1}""").status)
        assertFalse(move(HOST_KEY, """{"type":"hold","round":1}""").json["quiz"].asJsonObject.has("nextIn"))
        assertEquals(2, move(HOST_KEY, """{"type":"next","round":1}""").json["round"].asInt)
    }

    @Test fun `runda Who sampled przez sieć, z podpowiedziami tylko dla stołu`() {
        fun move(key: String, body: String) = ask("/ruch", key, body = body)
        join("Ola", HOST_KEY)
        val jan = join("Jan")
        assertEquals("SAMPLED", move(HOST_KEY, """{"type":"mode","mode":"SAMPLED"}""").json["mode"].asString)
        assertEquals("""{"artists":[],"albums":[]}""", ask("/podpowiedzi", jan).text)
        table.useSamples(samples(15))
        assertEquals(403, ask("/podpowiedzi", code = "zly").status)
        assertEquals(16, ask("/podpowiedzi", jan).json["artists"].asJsonArray.size())
        move(HOST_KEY, """{"type":"start"}""")
        table.music = Music.PLAYING
        for (body in listOf("""{"type":"guess","artist":"a"}""", """{"type":"guess","round":1,"year":"x"}""", """{"type":"drop"}""", """{"type":"keep"}""")) assertEquals(body, 400, move(HOST_KEY, body).status)
        val draft = move(jan, """{"type":"guess","round":1,"artist":"Raper 3","year":1993}""").json["quiz"].asJsonObject
        assertEquals("Raper 3", draft["guess"].asJsonObject["artist"].asString)
        assertEquals(0, draft["answered"].asJsonArray.size())
        val before = move(jan, """{"type":"guess","round":1,"artist":"Raper 3","album":"","year":1993,"done":true}""")
        assertEquals(1, before.json["quiz"].asJsonObject["answered"].asJsonArray.size())
        for (secret in listOf("\"card\"", "\"original\"", "\"results\"", "oryginal", "hiphop", "Sekret", "Kawałek")) assertFalse(secret, secret in before.text)
        val after = move(HOST_KEY, """{"type":"guess","round":1,"done":true}""").json["quiz"].asJsonObject
        assertTrue(after["original"].asJsonObject["title"].asString.startsWith("Sekret"))
        assertEquals(409, move(jan, """{"type":"drop","round":1}""").status)
        assertTrue(move(HOST_KEY, """{"type":"drop","round":1}""").json["quiz"].asJsonObject["dropped"].asBoolean)
        assertFalse(move(HOST_KEY, """{"type":"keep","round":1}""").json["quiz"].asJsonObject["dropped"].asBoolean)
    }

    @Test fun `bez zmian odpowiada po ustalonym czasie`() {
        val started = System.nanoTime()
        val version = table.view(null).version
        assertEquals(version, ask("/stan?po=$version").json["version"].asInt)
        assertTrue((System.nanoTime() - started) / 1_000_000 in HOLD_MS - 100..HOLD_MS + 1_500)
    }
}
