# Jak zainstalować Hipstera

Potrzebujesz telefonu z Androidem 9 lub nowszym, aplikacji Spotify i konta Spotify Premium.

1. Podaj osobie, od której masz apkę, e-mail swojego konta Spotify. Musi go dodać na listę użytkowników, bo inaczej Spotify odrzuci apkę.
2. Zainstaluj Spotify ze Sklepu Play i zaloguj się.
3. Otwórz na telefonie https://michalweiss.pl/hipster/, naciśnij „Pobierz na telefon” i otwórz pobrany plik. Gdy telefon odmówi instalacji, naciśnij „Ustawienia”, włącz „Zezwalaj z tego źródła” i wróć.
4. Samsung może zablokować instalację. Wtedy wejdź w Ustawienia, „Bezpieczeństwo i prywatność”, „Automatyczna blokada” i wyłącz ją, a po instalacji włącz z powrotem.
5. Otwórz Hipstera, naciśnij „Graj” i zezwól na aparat.
6. Zeskanuj pierwszą kartę i zgódź się, żeby Hipster sterował Spotify. Apka pyta o to tylko raz.

## Dla właściciela

- Użytkowników dodajesz w [panelu Spotify](https://developer.spotify.com/dashboard): wybierz aplikację, a potem „User Management”.
- Plik do wysłania graczom powstaje poleceniem `./gradlew assembleRelease` w folderze `android` i leży w `app/build/outputs/apk/release/`. Strona pobiera go z najnowszego wydania na GitHubie, w którym musi się nazywać `hipster.apk`.
- Aktualizacja musi być podpisana tym samym kluczem. Trzymaj kopię folderu `keystore` i pliku `keystore.properties` poza tym komputerem.
