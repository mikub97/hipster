package app.hipster

import app.hipster.CardReader.Result
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private const val ID = "5ghIJDpPoe3CfHMGu71E6T"
private const val LINK = "https://open.spotify.com/track/"

class CardTest {
    @Test fun `czyta karty i linki ze Spotify`() {
        for (code in listOf(
            "$LINK$ID", "$LINK$ID/", " $LINK$ID\n", "$LINK$ID?si=abc123", "HTTPS://OPEN.SPOTIFY.COM/track/$ID",
            "http://open.spotify.com/track/$ID", "https://open.spotify.com/intl-pl/track/$ID", "https://open.spotify.com/intl-pt-br/track/$ID", "spotify:track:$ID",
        )) assertEquals(code, "spotify:track:$ID", trackUri(code))
    }

    @Test fun `odrzuca wszystko inne`() {
        for (code in listOf(
            "", ID, "https://example.com", "https://open.spotify.com/album/$ID", "https://open.spotify.com/playlist/$ID", "spotify:album:$ID",
            "https://open.spotify.com.example.com/track/$ID", "https://example.com/?u=$LINK$ID", "${LINK}za-krotkie", "$LINK${ID}X", "https://spotify.link/abc", "WIFI:S:dom;T:WPA;P:haslo;;",
        )) assertNull(code, trackUri(code))
    }

    private val a = "a".repeat(22)
    private val b = "b".repeat(22)

    @Test fun `rozpoznaje jedna karte, dwie karty i obcy kod`() {
        val reader = CardReader(null, 0)
        assertEquals(Result.Nothing, reader.read(emptyList(), 0))
        assertEquals(Result.NotACard, reader.read(listOf("https://example.com"), 0))
        assertEquals(Result.TwoCards, reader.read(listOf(LINK + a, LINK + b), 0))
        assertEquals(Result.Card("spotify:track:$a"), reader.read(listOf(LINK + a, "spotify:track:$a", "cokolwiek"), 0))
    }

    @Test fun `nie puszcza drugi raz karty, ktora zostala przed aparatem`() {
        val reader = CardReader("spotify:track:$a", 0)
        for (time in 0L..5_000L step 100) assertEquals(Result.Nothing, reader.read(listOf(LINK + a), time))
        // Nowa karta działa od razu, nawet gdy stara leży obok.
        assertEquals(Result.Card("spotify:track:$b"), reader.read(listOf(LINK + a, LINK + b), 5_100))
        // Stara karta działa, gdy zniknie z kadru na ponad sekundę.
        assertEquals(Result.Nothing, reader.read(emptyList(), 5_600))
        assertEquals(Result.Nothing, reader.read(listOf(LINK + a), 6_000))
        assertEquals(Result.Nothing, reader.read(emptyList(), 7_100))
        assertEquals(Result.Card("spotify:track:$a"), reader.read(listOf(LINK + a), 7_200))
    }
}
