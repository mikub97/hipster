import { useState } from 'preact/hooks'
import { Icon } from './Icon'
import { MOUSTACHE } from './layout'
import { gameName, type Game } from './storage'
import { cardCount } from './text'

export const gameLink = (id: string, step?: string) => `#/${id}${step ? `/${step}` : ''}`

export function Games({ games, create }: { games: Game[]; create: (name: string) => void }) {
  const [naming, setNaming] = useState(false)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget as HTMLFormElement).get('name')).trim()
    if (name) create(name)
  }

  return (
    <main class="games">
      <div class="games-top"><h1>Twoje gry</h1><a class="button" href="#/jak-grac"><Icon name="play" /> Jak grać</a></div>
      <ul class="shelf">
        {games.map((game, index) => {
          const chosen = game.cards.filter((card) => card.selected).length
          return (
            <li>
              <a class={`box box-${index % 4}`} href={gameLink(game.id)}>
                <span class="box-name">{gameName(game)}</span>
                <svg aria-hidden="true" viewBox="-150 -8 300 104"><path d={MOUSTACHE} /></svg>
                <span class="box-count">{game.cards.length ? cardCount(chosen) : 'Czeka na utwory'}</span>
              </a>
            </li>
          )
        })}
        <li>
          {naming ? (
            <form class="box box-new" onSubmit={submit}>
              <label class="field">
                Nazwa gry
                <input name="name" autofocus required maxLength={60} placeholder="np. Hipster Hip Hop" ref={(input) => input?.focus()} />
              </label>
              <button class="primary">Utwórz</button>
              <button type="button" class="link" onClick={() => setNaming(false)}>Anuluj</button>
            </form>
          ) : (
            <button class="box box-new" onClick={() => setNaming(true)}><Icon name="plus" /> Nowa gra</button>
          )}
        </li>
      </ul>
    </main>
  )
}
