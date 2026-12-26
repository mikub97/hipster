import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { Icon } from './Icon'

export function Dialog({ title, onClose, children, class: name = '' }: { title: string; onClose: () => void; children: ComponentChildren; class?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current!.showModal(), [])
  return (
    <dialog ref={ref} class={name} aria-label={title} onClose={onClose} onClick={(event) => event.target === ref.current && ref.current!.close()}>
      <div class="window">
        <div class="window-head">
          <h2>{title}</h2>
          <button class="round" aria-label="Zamknij" onClick={() => ref.current!.close()}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
