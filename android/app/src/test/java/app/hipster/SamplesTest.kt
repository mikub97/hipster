package app.hipster

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private fun id(number: Int) = "$number".padStart(22, 'x')

class SamplesTest {
    @get:Rule val folder = TemporaryFolder()
    private var file: String? = null
    private var online = true
    private val samples by lazy {
        Samples(folder.root) { name ->
            assertEquals("sample.json", name)
            if (!online) throw IOException("brak sieci")
            file
        }
    }

    private fun song(number: Int, year: Any?, from: Any? = null) = """{"id":"${id(number)}","artist":"Wykonawca $number","title":"Tytuł $number","year":$year,"from":$from}"""
    private fun pair(number: Int, artists: String = """["Raper $number","MC $number"]""", original: String = song(number, 1975, 12), song: String = song(100 + number, 1995)) =
        """{"original":$original,"song":$song,"artists":$artists,"albums":["Album $number"],"sources":["https://example.com"]}"""
    private fun list(vararg pairs: String) = """{"version":1,"pairs":[${pairs.joinToString(",")}],"artists":["Zmyślony","raper 1"],"albums":["Ósmy","Album 2"]}"""
    private fun failure() = assertThrows(NoGame::class.java) { samples.load() }.message

    @Test fun `czyta pary i łączy podpowiedzi z fałszywymi, bez powtórek i po kolei`() {
        file = list(pair(1), pair(2))
        val loaded = samples.load()
        assertEquals(
            Sample(Song(id(1), "Wykonawca 1", "Tytuł 1", 1975), 12_000, Song(id(101), "Wykonawca 101", "Tytuł 101", 1995), 0, listOf("Raper 1", "MC 1"), listOf("Album 1")),
            loaded.pairs[0],
        )
        assertEquals(Hints(listOf("Raper 1", "Raper 2", "Zmyślony"), listOf("Album 1", "Album 2", "Ósmy")), loaded.hints)
    }

    @Test fun `popsuta para nie psuje reszty, a popsuty plik mówi, co się stało`() {
        file = list(pair(1), pair(1), "7", "{}", pair(3, artists = "[]"), pair(4, original = song(4, null)), pair(5, song = """{"id":"../zle","year":1999}"""), pair(6, artists = "\"Raper\""), pair(7))
        assertEquals(listOf(id(1), id(7)), samples.load().pairs.map { it.original.id })
        for (broken in listOf("{", "[]", "", "null")) {
            file = broken
            assertEquals(broken, true, failure()!!.isNotBlank())
        }
        file = null
        assertEquals("Nie ma jeszcze utworów do tej gry.", failure())
    }

    @Test fun `bez internetu działa ostatnio pobrana lista`() {
        online = false
        assertEquals("Brak internetu. Połącz się z nim, żeby pobrać grę. Potem zostanie w telefonie.", failure())
        online = true
        file = list(pair(1), pair(2))
        samples.load()
        online = false
        assertEquals(2, samples.load().pairs.size)
    }

    @Test fun `wyrzucona para nie wraca, dopóki DJ jej nie przywróci, a podpowiedzi zostają`() {
        file = list(pair(1), pair(2))
        val (first, second) = samples.load().pairs
        samples.drop(first.id, gone = true)
        assertEquals(listOf(second), samples.load().pairs)
        assertEquals(3, samples.load().hints.artists.size)
        assertEquals(listOf(second), Samples(folder.root) { file }.load().pairs)
        samples.drop(second.id, gone = true)
        assertEquals("Nie ma już utworów do tej gry, bo wszystkie są wyrzucone.", failure())
        samples.drop(first.id, gone = false)
        assertEquals(listOf(first), samples.load().pairs)
        // Popsuty zapis nie blokuje gry, najwyżej wrócą wyrzucone pary.
        File(folder.root, "wyrzucone.json").writeText("{popsute")
        assertEquals(2, samples.load().pairs.size)
    }
}
