package app.hipster

/** Co użytkownik może zrobić oprócz ponowienia próby. */
enum class Fix { INSTALL_SPOTIFY, OPEN_SPOTIFY, INTERNET }

enum class Problem(val message: String, val fix: Fix? = null) {
    NO_SPOTIFY("Na tym telefonie nie ma aplikacji Spotify. Zainstaluj ją ze Sklepu Play i zaloguj się.", Fix.INSTALL_SPOTIFY),
    OLD_SPOTIFY("Ta wersja Spotify jest za stara. Zaktualizuj ją w Sklepie Play.", Fix.INSTALL_SPOTIFY),
    NOT_LOGGED_IN("Nikt nie jest zalogowany w Spotify. Otwórz Spotify, zaloguj się i wróć tutaj.", Fix.OPEN_SPOTIFY),
    OFFLINE_MODE("Spotify działa w trybie offline. Wyłącz go w ustawieniach Spotify i wróć tutaj.", Fix.OPEN_SPOTIFY),
    NO_PREMIUM("To konto Spotify nie ma Premium, a bez niego nie da się puścić wybranego utworu. Zaloguj się w Spotify na konto z Premium.", Fix.OPEN_SPOTIFY),
    NO_CONSENT("Bez Twojej zgody Spotify nie pozwoli tej apce puszczać muzyki. Spróbuj ponownie i wybierz zgodę."),
    REJECTED("Spotify odrzuciło apkę. Zwykle znaczy to, że Twojego konta nie ma na liście użytkowników w panelu Spotify albo że w panelu brakuje pakietu lub odcisku SHA-1 tej apki."),
    NO_INTERNET("Telefon nie ma połączenia z internetem. Włącz Wi-Fi albo dane komórkowe.", Fix.INTERNET),
    UNAVAILABLE("Spotify nie może teraz zagrać tego utworu. Spróbuj ponownie, a jeśli to nie pomoże, odłóż kartę i weź następną."),
    NO_ANSWER("Spotify nie odpowiada. Otwórz je na chwilę i wróć tutaj.", Fix.OPEN_SPOTIFY),
    CONNECTION_LOST("Połączenie ze Spotify zostało zerwane i nie udało się go przywrócić.", Fix.OPEN_SPOTIFY),
    UNKNOWN("Spotify zgłosiło nieznany błąd. Spróbuj ponownie.", Fix.OPEN_SPOTIFY),
}
