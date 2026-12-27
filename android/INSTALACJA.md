# Jak zainstalować Hipstera

Potrzebujesz telefonu z Androidem 9 lub nowszym, aplikacji Spotify i konta Spotify Premium. Do wspólnej gry wystarczy jeden taki telefon, także w podróży.

1. Podaj osobie, od której masz apkę, e-mail swojego konta Spotify. Musi go dodać na listę użytkowników, bo inaczej Spotify odrzuci apkę.
2. Zainstaluj Spotify ze Sklepu Play i zaloguj się.
3. Otwórz na telefonie https://michalweiss.pl/hipster/, naciśnij „Pobierz na telefon” i otwórz pobrany plik. Gdy telefon odmówi instalacji, naciśnij „Ustawienia”, włącz „Zezwalaj z tego źródła” i wróć.
4. Samsung może zablokować instalację. Wtedy wejdź w Ustawienia, „Bezpieczeństwo i prywatność”, „Automatyczna blokada” i wyłącz ją, a po instalacji włącz z powrotem.
5. Otwórz Hipstera, naciśnij „Graj” i zezwól na aparat.
6. Zeskanuj pierwszą kartę i zgódź się, żeby Hipster sterował Spotify. Apka pyta o to tylko raz.

## Gra na kartkach, bez druku

Potrzebujecie jednego telefonu z apką, małych kartek (po 10 na osobę) i czegoś do pisania.

1. Naciśnij „Gra na kartkach, bez druku”. Pod „Jak grać” jest krótka animowana instrukcja.
2. Ustaw, ilu was gra, wybierz, z jakiej gry są utwory, i naciśnij „Losuj pierwsze lata”.
3. Każdy zapisuje jeden rok na swojej kartce. Potem naciśnij „Losuj pierwszy utwór”.
4. Gdy ktoś położy pustą kartkę na swojej osi, naciśnijcie „Odkryj rok”.

Za pierwszym razem potrzebny jest internet, żeby pobrać grę. Potem zostaje w telefonie, ale Spotify i tak potrzebuje internetu, chyba że utwory są w nim pobrane. Gdy apka się zamknie, otwórz ją, naciśnij „Gra na kartkach, bez druku”, a potem „Wróć do gry”. Przerwana gra czeka dobę.

## Gra w podróży, bez kart

Telefon z apką jest DJ-em. Pozostali niczego nie instalują, bo grają w przeglądarce. W aucie kierowca nie gra.

1. Połączcie wszystkie telefony z tą samą siecią Wi-Fi. Gdy jej nie ma, włącz hotspot w telefonie DJ-a i połączcie z nim pozostałe.
2. Na telefonie DJ-a naciśnij „Gra w podróży, bez kart”. Jeśli apka poprosi o dostęp do urządzeń w pobliżu, zezwól.
3. Wpisz imię i wybierz, w co gracie: „Oś czasu”, „Jaka to melodia?” albo „Who sampled?”. Na ekranie pojawi się kod.
4. Pozostali skanują kod zwykłym aparatem, otwierają link i wpisują imię.
5. Naciśnij „Zaczynamy”.

W „Who sampled?” trafił się zły utwór? Gdy odpowiedź jest już odsłonięta, DJ może nacisnąć „Wyrzuć tę parę” i ten utwór nie wróci na jego telefonie.

Gdy coś nie działa:

- **Link się nie otwiera.** Sprawdź, czy oba telefony są w tej samej sieci. Niektóre publiczne sieci Wi-Fi nie pozwalają telefonom się łączyć, wtedy użyjcie hotspotu.
- **Gracze widzą „Czekam na telefon DJ-a”.** Hipster musi być na ekranie DJ-a. Wróć do niego, a gra ruszy dalej.
- **Zmieniliście sieć w trakcie gry.** Pokaż kod jeszcze raz. Kto go zeskanuje i wpisze to samo imię, wróci do swoich kart i punktów.
- **Ktoś się spóźnił.** Na telefonie DJ-a naciśnij „Pokaż kod do dołączenia”. Link jest na dole ekranu, gdy DJ akurat nie układa swojej karty.
- **Apka się zamknęła.** Otwórz ją, naciśnij „Gra w podróży, bez kart”, a potem „Wróć do gry”. Gracze wrócą sami. Przerwana gra czeka dobę.

Gra w przeglądarce na iPhonie powinna działać, ale nie była jeszcze testowana.

## Dla właściciela

- Użytkowników dodajesz w [panelu Spotify](https://developer.spotify.com/dashboard): wybierz aplikację, a potem „User Management”.
- Do gry w podróży wystarczy dodać konto DJ-a. Pozostali nie potrzebują Spotify.
- Plik do wysłania graczom powstaje poleceniem `./gradlew assembleRelease` w folderze `android`, a przed nim trzeba uruchomić `npm run table` w folderze `web`. Plik leży w `app/build/outputs/apk/release/`. Strona pobiera go z najnowszego wydania na GitHubie, w którym musi się nazywać `hipster.apk`.
- Aktualizacja musi być podpisana tym samym kluczem. Trzymaj kopię folderu `keystore` i pliku `keystore.properties` poza tym komputerem.
