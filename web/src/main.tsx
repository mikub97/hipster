import { render } from 'preact'
import { App } from './App'
import { DECK_KEY } from './storage'
import './style.css'

// Spotify nie przyjmuje adresu powrotnego z „localhost”. Talia zapisana pod tym adresem
// nie byłaby widoczna pod 127.0.0.1, więc wtedy zostaję na miejscu.
if (location.hostname === 'localhost' && !localStorage.getItem(DECK_KEY)) location.replace(location.href.replace('localhost', '127.0.0.1'))
else render(<App />, document.getElementById('app')!)
