package app.hipster

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val T1 = "0123456789abcdefghijkl"
private const val T2 = "0123456789abcdefghijkm"

class PublicGamesTest {
    @get:Rule val folder = TemporaryFolder()
    private val files = mutableMapOf<String, String>()
    private var online = true
    private val asked = mutableListOf<String>()
    private val games by lazy {
        PublicGames(folder.root) { name ->
            asked += name
            if (!online) throw IOException("brak sieci")
            files[name]
        }
    }

    private fun card(id: String, year: Any?) = """{"id":"$id","artist":"Wykonawca","title":"Tytuł \"A\"","year":$year,"yearSource":"manual","yearChecked":true,"addedBy":"","tags":[]}"""
    private fun failure(action: () -> Unit) = assertThrows(NoGame::class.java, action).message

    @Test fun `czyta spis i grę ze strony, a potem działa bez internetu`() {
        files["gry.json"] = """[{"id":"rock","name":"Rock","count":2},{"id":"../zla","name":"Zła","count":1},{"id":"bez-nazwy","name":" "},7]"""
        files["gra-rock.json"] = """{"version":1,"name":"Rock","cards":[${card(T1, 1994)},${card(T2, 2001)}]}"""
        val list = games.list()
        assertEquals(listOf(GameInfo("rock", "Rock", 2), GameInfo("bez-nazwy", "Gra bez nazwy", 0)), list.games)
        assertFalse(list.offline)
        assertNull(list.problem)
        val loaded = games.load("rock")
        assertEquals(GameInfo("rock", "Rock", 2), loaded.first)
        assertEquals(Song(T1, "Wykonawca", "Tytuł \"A\"", 1994), loaded.second.first())
        online = false
        assertEquals(list.games, games.list().games)
        assertTrue(games.list().offline)
        assertEquals(loaded, games.load("rock"))
        assertEquals("Brak internetu. Połącz się z nim, żeby pobrać grę. Potem zostanie w telefonie.", failure { games.load("bez-nazwy") })
    }

    @Test fun `pomija karty bez roku, z popsutym linkiem i powtórzone`() {
        files["gra-x.json"] = """{"cards":[${card(T1, null)},${card("krotkie", 1990)},${card(T2, 1990)},${card(T2, 1991)},${card(T1, 3000)},null,{"id":null}]}"""
        val (info, songs) = games.load("x")
        assertEquals(listOf(T2), songs.map(Song::id))
        assertEquals(GameInfo("x", "Gra bez nazwy", 1), info)
    }

    @Test fun `wycofana gra znika też z telefonu`() {
        files["gra-rock.json"] = """{"name":"Rock","cards":[${card(T1, 1994)}]}"""
        games.load("rock")
        files.clear()
        assertEquals("Tej gry już nie ma. Wybierz inną.", failure { games.load("rock") })
        online = false
        failure { games.load("rock") }
        assertTrue(folder.root.list()!!.isEmpty())
    }

    @Test fun `brak gier, popsuty plik i podejrzany adres mają swoje komunikaty`() {
        assertEquals("Nie ma jeszcze żadnej udostępnionej gry.", games.list().problem)
        files["gra-a.json"] = "<html>"
        files["gra-b.json"] = """{"cards":"tekst"}"""
        assertEquals("Nie udało się odczytać gry. Spróbuj ponownie.", failure { games.load("a") })
        assertEquals("Nie udało się odczytać gry. Spróbuj ponownie.", failure { games.load("b") })
        asked.clear()
        assertEquals("Tej gry już nie ma. Wybierz inną.", failure { games.load("../../sekret") })
        assertTrue(asked.isEmpty())
    }
}
