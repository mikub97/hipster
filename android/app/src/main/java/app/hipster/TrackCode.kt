package app.hipster

private val TRACK_LINK = Regex("""https?://open\.spotify\.com/(?:intl-[a-z]{2,3}(?:-[a-z]{2,4})?/)?track/([A-Za-z0-9]{22})/?(?:[?#].*)?""", RegexOption.IGNORE_CASE)
private val TRACK_URI = Regex("""spotify:track:([A-Za-z0-9]{22})""")

/** Adres utworu dla Spotify z treści kodu QR albo null, gdy to nie jest karta z tej gry. */
fun trackUri(code: String): String? {
    val text = code.trim()
    val id = (TRACK_LINK.matchEntire(text) ?: TRACK_URI.matchEntire(text))?.groupValues?.get(1) ?: return null
    return "spotify:track:$id"
}
