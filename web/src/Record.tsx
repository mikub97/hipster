import { useEffect, useRef } from 'preact/hooks'
import scene from '../../branding/animacja/scena.svg?raw'
import { calm } from './Head'
import { Motion, painter } from './motion'

/** Hipster z grającą płytą, ten sam co w apce. */
export function Record({ paused }: { paused: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const still = useRef(paused)
  still.current = paused
  useEffect(() => {
    const motion = new Motion()
    const paint = painter(box.current!)
    motion.start('play', () => 1)
    if (calm.matches) {
      for (let frame = 0; frame < 180; frame++) motion.step(1 / 60)
      return paint(motion)
    }
    let last = performance.now()
    let frame = requestAnimationFrame(function draw(now) {
      if (!still.current) {
        motion.step(Math.min(0.05, Math.max(0, (now - last) / 1000)))
        paint(motion)
      }
      last = now
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div ref={box} class="record" dangerouslySetInnerHTML={{ __html: scene }} />
}
