# Kod jest publiczny, a opis błędu na ekranie zawiera nazwę klasy, więc nazwy zostają prawdziwe.
-dontobfuscate

# Pola naszych klas czyta i zapisuje Gson: zapis gry, ruchy graczy i stan stołu.
-keep class app.hipster.** { *; }

# Biblioteka Spotify ma też wariant z Jacksonem, którego sama nie dokłada. Apka używa Gsona.
-dontwarn com.fasterxml.jackson.**
-dontwarn com.spotify.base.annotations.**
