import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

/** Plansza do gry w podróży. Apka ma ją w sobie i podaje ją przeglądarkom graczy, więc ze zwykłą stroną nic jej nie łączy. */
export default defineConfig({
  root: 'src/table',
  base: './',
  publicDir: false,
  plugins: [preact()],
  build: {
    outDir: '../../../android/app/src/main/assets/table',
    emptyOutDir: true,
    // Druga strona to instrukcja gry na kartkach. Otwiera ją sama apka.
    rollupOptions: { input: ['index.html', 'jak-grac.html'].map((page) => `${import.meta.dirname}/src/table/${page}`) },
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // Goście mają różne telefony, także starsze iPhone'y, które nie znają light-dark().
    target: ['safari16', 'chrome110'],
    cssTarget: ['safari16', 'chrome110'],
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    fs: { allow: ['../../..'] },
    // Stół uruchomiony na komputerze: TablePreview.kt w testach apki.
    proxy: { '/stan': 'http://127.0.0.1:8080', '/ruch': 'http://127.0.0.1:8080' },
  },
})
