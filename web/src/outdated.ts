/**
 * Po wdrożeniu nowej wersji stare pliki znikają, a przeglądarka pamięta stronę przez 10 minut (tyle każe GitHub Pages).
 * Strona otwarta wcześniej albo wzięta z pamięci nie pobierze więc reszty kodu.
 * Jeśli na serwerze jest inna wersja, odświeża stronę. Gry i ostatnie zmiany są w pamięci przeglądarki, więc zostają.
 * Bez internetu i przy tej samej wersji zwraca false i niczego nie rusza, dlatego odświeżanie nie może się zapętlić.
 */
export async function reloadIfOutdated(): Promise<boolean> {
  const current = document.querySelector('script[type="module"][src]')?.getAttribute('src')
  const page = await fetch(location.pathname, { cache: 'no-cache' }).then((response) => (response.ok ? response.text() : ''), () => '')
  if (!current || !page || page.includes(current)) return false
  location.reload()
  return true
}
