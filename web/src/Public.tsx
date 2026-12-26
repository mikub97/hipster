import { useEffect, useState } from 'preact/hooks'
import { CardFace } from './CardFace'
import { Chart } from './Chart'
import type { Card } from './deck'
import { Icon } from './Icon'
import { Logo } from './Logo'
import { PhoneApp } from './PhoneApp'
import { Print } from './Print'
import { loadPublicGame, loadPublicGames, type PublicGame as Entry } from './publish'
import { publicLink } from './Share'
import { cardCount, message } from './text'
import { YearsSwitch } from './YearsSwitch'

const PAGE = 120

/** Pobiera dane raz i pozwala spróbować ponownie po błędzie. */
function useDownload<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error?: string }>({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setState({})
    load().then((data) => current && setState({ data }), (error) => current && setState({ error: message(error) }))
    return () => { current = false }
  }, [attempt])
  return { ...state, retry: () => setAttempt(attempt + 1) }
}

/** Spis gier, które udostępnił twórca. */
export function PublicGames({ empty }: { empty: string }) {
  const { data, error, retry } = useDownload(loadPublicGames)
  if (error) return <p class="lead" role="alert">{error} <button class="link" onClick={retry}>Spróbuj ponownie</button></p>
  if (!data) return <p class="lead" role="status">Wczytuję gry…</p>
  if (!data.length) return <p class="lead">{empty}</p>
  return (
    <ul class="public-games">
      {data.map(({ id, name, count }: Entry) => <li><a href={publicLink(id)}><strong>{name}</strong><span>{cardCount(count)}</span><Icon name="next" /></a></li>)}
    </ul>
  )
}

/** Cudza gra: można ją obejrzeć, wydrukować i skopiować, ale nie zmienić. */
export function PublicGame({ id, printing, copy }: { id: string; printing: boolean; copy: (name: string, cards: Card[]) => void }) {
  const { data, error, retry } = useDownload(() => loadPublicGame(id))
  // Tak samo jak we własnej grze: tytuły i lata są schowane po każdym wejściu.
  const [listed, setListed] = useState(false)
  const [showYears, setShowYears] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const print = printing && !!data

  return (
    <div class={`scene ${print ? 'ink' : 'paper'}`}>
      <header class="top">
        <a class="home" href="#/gry" aria-label="Hipster, strona główna"><Logo onDark={print} /></a>
        <div class="side">
          <PhoneApp />
          <a class="button round" href={print ? publicLink(id) : '#/gry'} aria-label={print ? 'Wróć do gry' : 'Zamknij grę'} title={print ? 'Wróć do gry' : 'Zamknij'}><Icon name="close" /></a>
        </div>
      </header>
      {error ? (
        <main class="blank"><h1>Nie udało się wczytać gry</h1><p class="lead" role="alert">{error}</p><div class="actions"><button class="primary big" onClick={retry}>Spróbuj ponownie</button><a href="#/gry">Strona główna</a></div></main>
      ) : !data ? (
        <main class="blank"><h1>Wczytuję grę…</h1><progress aria-label="Wczytywanie gry" /></main>
      ) : print ? (
        <Print name={data.name} cards={data.cards} />
      ) : (
        <main class="deck">
          <div class="size-main">
            <div><h2>{data.name}</h2><h1>{cardCount(data.cards.length)}</h1></div>
            <div class="actions">
              <button class="big" onClick={() => copy(data.name, data.cards)}>Zrób własną kopię</button>
              <a class="button primary big to-print" href={publicLink(id, 'druk')}>Do druku <Icon name="next" /></a>
            </div>
          </div>
          <p>W kopii możesz zmienić wszystko: usunąć karty, dodać swoje utwory i nadać nazwę. Zapisze się tylko w tej przeglądarce.</p>
          <Chart cards={data.cards} />
          <details class="list" open={listed} onToggle={(event) => setListed(event.currentTarget.open)}>
            <summary>{listed ? 'Schowaj karty' : 'Pokaż karty z tytułami'}</summary>
            {listed && (
              <>
                <YearsSwitch show={showYears} setShow={setShowYears} />
                <ul class="cards">{data.cards.slice(0, limit).map((card) => <li key={card.id}><CardFace card={card} showYear={showYears} /></li>)}</ul>
                {data.cards.length > limit && <button class="show-more" onClick={() => setLimit(limit + PAGE)}>Pokaż kolejne ({data.cards.length - limit})</button>}
              </>
            )}
          </details>
        </main>
      )}
    </div>
  )
}
