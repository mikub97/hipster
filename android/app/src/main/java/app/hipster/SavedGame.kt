package app.hipster

import com.google.gson.Gson
import com.google.gson.JsonParseException
import java.io.File
import java.io.IOException

/** Przerwana gra. Ma ten sam kod i te same klucze co wcześniej, więc telefony graczy same wracają do stołu. */
data class SavedGame(val format: Int, val code: String, val hostKey: String, val table: SavedTable) {
    /** Nazwa gry i wyniki, żeby DJ wiedział, do czego wraca. */
    fun summary() = listOfNotNull(if (table.mode == Mode.SAMPLED) "Who sampled?" else table.game?.name, table.players.joinToString { "${it.name} ${table.quiz?.run { points[it.id] ?: 0 } ?: it.cards.size}" }).joinToString(": ")

    companion object {
        /** Zwiększ po każdej zmianie w [SavedTable], bo starego zapisu nowa apka nie odczyta. */
        const val FORMAT = 3
    }
}

class SavedGameFile(private val file: File, private val now: () -> Long = System::currentTimeMillis) {
    private val gson = Gson()

    fun write(game: SavedGame) = file.writeWhole(gson.toJson(game))

    fun delete() {
        file.delete()
    }

    /** Gra, do której warto wrócić: z ostatniej doby i nie sama pusta poczekalnia. */
    fun read(): SavedGame? = try {
        if (now() - file.lastModified() > DAY_MS) null
        else gson.fromJson(file.readText(), SavedGame::class.java)?.takeIf {
            it.format == SavedGame.FORMAT && (it.table.phase != Phase.LOBBY || it.table.players.size > 1)
        }
    } catch (_: IOException) {
        null
    } catch (_: JsonParseException) {
        null
    }

    private companion object {
        const val DAY_MS = 24 * 60 * 60 * 1_000L
    }
}

/** Zapisuje najpierw obok, żeby przerwany zapis nie popsuł poprzedniej treści. */
fun File.writeWhole(text: String) {
    parentFile?.mkdirs()
    val fresh = File(parentFile, "$name.nowy")
    fresh.writeText(text)
    if (!fresh.renameTo(this)) throw IOException("Nie udało się zapisać $name")
}
