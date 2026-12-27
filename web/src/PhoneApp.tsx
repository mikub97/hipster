import { useState } from 'preact/hooks'
import { Dialog } from './Dialog'
import { Icon } from './Icon'

/** Zawsze najnowsze wydanie. Plik w wydaniu musi się nazywać hipster.apk. */
const APK = 'https://github.com/mikub97/hipster/releases/latest/download/hipster.apk'

/** Przycisk z pobraniem apki i instrukcją, bo Android domyślnie nie instaluje plików spoza Sklepu Play. */
export function PhoneApp({ primary = false }: { primary?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button class={`phone-app ${primary ? 'primary' : ''}`} aria-label="Pobierz na telefon" title="Pobierz na telefon" onClick={() => setOpen(true)}><Icon name="phone" /> <span>Pobierz na telefon</span></button>
      {open && (
        <Dialog title="Hipster na telefon" onClose={() => setOpen(false)}>
          <p>Potrzebujesz Androida 9 lub nowszego, aplikacji Spotify i konta Premium. Wyślij też twórcy gry adres e-mail swojego konta Spotify. Dopóki Cię nie doda, apka nie połączy się ze Spotify.</p>
          <div class="actions">
            <a class="button primary big" href={APK}>Pobierz apkę</a>
            <span class="hint">Plik APK, ok. 7,5 MB. Jeśli czytasz to na komputerze, wejdź na telefonie na {location.host + location.pathname.replace(/\/$/, '')}</span>
          </div>
          <div>
            <h3>Jak pozwolić na instalację</h3>
            <ol>
              <li>Jeśli przeglądarka ostrzeże przed plikiem, potwierdź pobranie. Potem otwórz ten plik.</li>
              <li>Telefon powie, że nie instaluje aplikacji z tego źródła. Naciśnij „Ustawienia”, włącz „Zezwalaj z tego źródła” i wróć.</li>
              <li>Naciśnij „Zainstaluj”.</li>
              <li>Otwórz Hipstera, naciśnij „Graj” i zezwól na aparat. Przy pierwszej karcie zgódź się, żeby apka sterowała Spotify.</li>
            </ol>
          </div>
          <div>
            <h3>Samsung blokuje instalację?</h3>
            <p>Wejdź w Ustawienia, „Bezpieczeństwo i prywatność”, „Automatyczna blokada” i wyłącz ją na czas instalacji. Potem włącz ją z powrotem.</p>
          </div>
        </Dialog>
      )}
    </>
  )
}
