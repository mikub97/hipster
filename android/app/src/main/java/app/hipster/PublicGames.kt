package app.hipster

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.time.Year

/** Nie ma internetu ani wcześniej pobranej kopii albo pobrany plik jest popsuty. Treść jest dla DJ-a. */
class NoGame(message: String) : Exception(message)

/**
 * Gry, które twórca udostępnił na stronie: spis i po jednym pliku na grę, w formacie z web/src/publish.ts.
 * Pobrane zostają w telefonie, więc w podróży wystarczy internet dla Spotify albo żaden, jeśli grę wczytano wcześniej.
 */
class PublicGames(folder: File, download: (String) -> String? = ::fromGitHub) {
    private val files = PublicFiles(folder, download)

    fun list(): Library {
        val (text, offline) = files.read(INDEX)
        val games = files.parse(text).objects().mapNotNull(::gameInfo)
        return Library(games, offline = offline, problem = if (games.isEmpty()) "Nie ma jeszcze żadnej udostępnionej gry." else null)
    }

    fun load(id: String): Pair<GameInfo, List<Song>> {
        if (!GAME_ID.matches(id)) throw NoGame(GONE)
        val (text, _) = files.read("gra-$id.json")
        val file = files.parse(text ?: throw NoGame(GONE)) as? JsonObject ?: throw NoGame(BROKEN)
        val songs = file["cards"].objects().mapNotNull(::track).distinctBy(Song::id)
        if (songs.isEmpty()) throw NoGame(BROKEN)
        return GameInfo(id, file.text("name").ifBlank { "Gra bez nazwy" }, songs.size) to songs
    }

    private fun gameInfo(entry: JsonObject): GameInfo? {
        val id = entry.text("id").takeIf(GAME_ID::matches) ?: return null
        return GameInfo(id, entry.text("name").ifBlank { "Gra bez nazwy" }, entry.number("count") ?: 0)
    }

    private companion object {
        const val INDEX = "gry.json"
        const val GONE = "Tej gry już nie ma. Wybierz inną."
        val GAME_ID = Regex("[a-z0-9-]{1,40}")
    }
}

private const val BROKEN = "Nie udało się odczytać gry. Spróbuj ponownie."
private val TRACK_ID = Regex("[A-Za-z0-9]{22}")

/** Pliki z publicznego repozytorium. Ostatnia pobrana wersja zostaje w telefonie na czas bez internetu. */
class PublicFiles(private val folder: File, private val download: (String) -> String?) {
    /** Zwraca treść pliku albo null, gdy go nie ma, i to, czy pochodzi z telefonu, a nie z internetu. */
    fun read(name: String): Pair<String?, Boolean> {
        val copy = File(folder, name)
        val text = try {
            download(name)
        } catch (_: IOException) {
            if (copy.exists()) return copy.readText() to true
            throw NoGame("Brak internetu. Połącz się z nim, żeby pobrać grę. Potem zostanie w telefonie.")
        }
        try {
            if (text == null) copy.delete() else copy.writeWhole(text)
        } catch (_: IOException) {
            // Brak miejsca w telefonie. Gra i tak jest już pobrana, tylko nie zostanie na później.
        }
        return text to false
    }

    fun parse(text: String?): JsonElement? = try {
        text?.let(JsonParser::parseString)
    } catch (_: JsonParseException) {
        throw NoGame(BROKEN)
    }
}

fun JsonElement?.objects() = (this as? JsonArray)?.filterIsInstance<JsonObject>().orEmpty()
fun JsonObject.text(name: String) = this[name]?.takeIf { it.isJsonPrimitive }?.asString.orEmpty()
fun JsonObject.number(name: String) = text(name).toDoubleOrNull()?.toInt()

/** Utwór z pliku albo null, gdy brakuje w nim czegoś, bez czego nie da się grać. */
fun track(card: JsonObject): Song? {
    val id = card.text("id").takeIf(TRACK_ID::matches) ?: return null
    val year = card.number("year")?.takeIf { it in 1900..Year.now().value + 1 } ?: return null
    return Song(id, card.text("artist"), card.text("title"), year)
}

/** Publiczne repozytorium z grami. We własnej wersji Hipstera wpisz tu swoje. */
private const val GAMES_URL = "https://raw.githubusercontent.com/mikub97/hipster-gry/HEAD/"

/** Treść pliku albo null, gdy go nie ma. */
fun fromGitHub(name: String): String? {
    val connection = URI(GAMES_URL + name).toURL().openConnection() as HttpURLConnection
    connection.connectTimeout = 8_000
    connection.readTimeout = 8_000
    try {
        return when (val status = connection.responseCode) {
            200 -> connection.inputStream.use { it.readBytes().decodeToString() }
            404 -> null
            else -> throw IOException("GitHub odpowiedział błędem $status")
        }
    } finally {
        connection.disconnect()
    }
}
