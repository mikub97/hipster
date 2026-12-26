import { useEffect, useRef } from 'preact/hooks'
import scene from '../../branding/animacja/scena.svg?raw'
import { Motion, painter } from './motion'

export const calm = matchMedia('(prefers-reduced-motion: reduce)')
const seconds = (from: number, to: number) => 1000 * (from + (to - from) * Math.random())

/** Duża głowa hipstera. Co jakiś czas pije herbatę albo puszcza płytę, a między tym strona niczego nie przerysowuje. */
export function Head() {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = box.current!
    const motion = new Motion()
    const paint = painter(root)
    let timer = 0
    let frame = 0
    let last = 0

    const visible = () => {
      const { width, top, bottom } = root.getBoundingClientRect()
      return width > 0 && bottom > 0 && top < innerHeight
    }
    const wait = (delay: number) => {
      timer = window.setTimeout(() => {
        if (calm.matches || document.hidden || !visible()) return wait(seconds(2, 4))
        motion.start(Math.random() < 0.5 ? 'drink' : 'play')
        last = performance.now()
        frame = requestAnimationFrame(draw)
      }, delay)
    }
    const draw = (now: number) => {
      motion.step(Math.min(0.05, Math.max(0, (now - last) / 1000)))
      last = now
      paint(motion)
      if (motion.still) wait(seconds(5, 12))
      else frame = requestAnimationFrame(draw)
    }

    wait(1500)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [])

  return <div class="head" ref={box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: scene }} />
}
