import preact from '@preact/preset-vite'
import { defineConfig, type Plugin } from 'vite'

/** Strona łączy się tylko z tymi adresami i nie wykona obcego skryptu, który mógłby odczytać klucze dostępu. */
const POLICY = [
  "default-src 'self'",
  "connect-src 'self' https://accounts.spotify.com https://api.spotify.com https://musicbrainz.org https://api.github.com",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const securityPolicy: Plugin = {
  name: 'security-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
}

export default defineConfig({
  // Na GitHub Pages strona leży w podkatalogu o nazwie repozytorium. Podaje go workflow.
  base: `${process.env.BASE_PATH ?? ''}/`,
  plugins: [preact(), securityPolicy],
  // Małe pliki też zostają plikami. Wklejone jako adresy data: blokowałaby polityka powyżej.
  build: { assetsInlineLimit: 0 },
  server: {
    // Spotify nie przyjmuje adresu "localhost", tylko 127.0.0.1.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // spotify.config.json leży w głównym katalogu repozytorium.
    fs: { allow: ['..'] },
  },
})
