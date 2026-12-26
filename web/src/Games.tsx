import { useState } from 'preact/hooks'
import { Icon } from './Icon'
import { gameName, type Game } from './storage'
import { cardCount } from './text'

export const gameLink = (id: string, step?: string) => `#/${id}${step ? `/${step}` : ''}`

const MOUSTACHE = 'M0 24.1C18 -5.9 58 -7.9 88 18.1C108 36.1 130 32.1 134 4.1C156 32.1 142 82.1 96 86.1C56 89.1 22 76.1 0 52.1C-22 76.1 -56 89.1 -96 86.1C-142 82.1 -156 32.1 -134 4.1C-130 32.1 -108 36.1 -88 18.1C-58 -7.9 -18 -5.9 0 24.1Z'

export function Games({ games, create }: { games: Game[]; create: (name: string) => void }) {
  const [naming, setNaming] = useState(false)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget as HTMLFormElement).get('name')).trim()
    if (name) create(name)
  }

  return (
    <main class="games">
      <h1>Twoje gry</h1>
      <ul class="shelf">
        {games.map((game, index) => {
          const chosen = game.cards.filter((card) => card.selected).length
          return (
            <li>
              <a class={`box box-${index % 4}`} href={gameLink(game.id)}>
                <span class="box-name">{gameName(game)}</span>
                <svg aria-hidden="true" viewBox="-150 -8 300 104"><path d={MOUSTACHE} /></svg>
                <span class="box-count">{game.cards.length ? <>{cardCount(chosen)} z {game.cards.length} zebranych</> : 'Czeka na utwory'}</span>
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
