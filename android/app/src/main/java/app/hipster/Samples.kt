package app.hipster

import com.google.gson.Gson
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import java.io.File
import java.io.IOException

/**
 * Oryginał i hiphopowy utwór, który go wykorzystał. Rok w [song] to rok wydania albumu.
 * Pierwsza nazwa w [artists] i [albums] jest w podpowiedziach, a pozostałe też się liczą.
 */
data class Sample(val original: Song, val originalFrom: Long, val song: Song, val songFrom: Long, val artists: List<String>, val albums: List<String>) {
    val id get() = "${original.id}-${song.id}"
}

/** Podpowiedzi przy wpisywaniu. Są w nich odpowiedzi do wszystkich par i jeszcze więcej fałszywych. */
data class Hints(val artists: List<String> = emptyList(), val albums: List<String> = emptyList())
data class SampleList(val pairs: List<Sample>, val hints: Hints)

/** Pary do „Who sampled?” z pliku sample.json, który leży obok publicznych gier. Wyrzucone przez DJ-a pamięta ten telefon. */
class Samples(folder: File, download: (String) -> String? = ::fromGitHub) {
    private val files = PublicFiles(folder, download)
    private val droppedFile = File(folder, "wyrzucone.json")

    fun load(): SampleList {
        val (text, _) = files.read(FILE)
        val file = files.parse(text) as? JsonObject ?: throw NoGame("Nie ma jeszcze utworów do tej gry.")
        val dropped = dropped()
        val all = file["pairs"].objects().mapNotNull(::pair).distinctBy(Sample::id)
        val pairs = all.filter { it.id !in dropped }
        if (pairs.isEmpty()) throw NoGame("Nie ma już utworów do tej gry, bo wszystkie są wyrzucone.")
        return SampleList(pairs, Hints(merged(file.texts("artists"), all.map { it.artists.first() }), merged(file.texts("albums"), all.map { it.albums.first() })))
    }

    /** Z [gone] para już nie wróci na tym telefonie, a bez niego wraca. */
    fun drop(id: String, gone: Boolean) {
        val next = if (gone) dropped() + id else dropped() - id
        droppedFile.writeWhole(Gson().toJson(next))
    }

    private fun dropped(): Set<String> = try {
        if (droppedFile.exists()) Gson().fromJson(droppedFile.readText(), Array<String>::class.java).orEmpty().toSet() else emptySet()
    } catch (_: IOException) {
        emptySet()
    } catch (_: JsonParseException) {
        emptySet()
    }

    private fun merged(wrong: List<String>, right: List<String>) = (right + wrong).distinctBy(String::plain).sortedBy(String::plain)

    private fun pair(entry: JsonObject): Sample? {
        val original = entry["original"] as? JsonObject ?: return null
        val song = entry["song"] as? JsonObject ?: return null
        val artists = entry.texts("artists").ifEmpty { return null }
        val albums = entry.texts("albums").ifEmpty { return null }
        return Sample(track(original) ?: return null, original.start(), track(song) ?: return null, song.start(), artists, albums)
    }

    private fun JsonObject.start() = (number("from") ?: 0).coerceAtLeast(0) * 1_000L
    private fun JsonObject.texts(name: String) = (this[name] as? JsonArray)?.filter { it.isJsonPrimitive }?.map { it.asString.trim() }?.filter(String::isNotEmpty).orEmpty()

    private companion object {
        const val FILE = "sample.json"
    }
}
