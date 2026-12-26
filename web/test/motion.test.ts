import { expect, test } from 'vitest'
import { Motion } from '../src/motion'

/** Puszcza ruch klatka po klatce aż do spoczynku. */
function run(act: 'drink' | 'play', random: number, each: (motion: Motion) => void = () => {}) {
  const motion = new Motion()
  motion.start(act, () => random)
  let seconds = 0
  while (!motion.still && seconds < 60) {
    motion.step(1 / 60)
    seconds += 1 / 60
    each(motion)
  }
  return seconds
}

test('w spoczynku nic się nie rusza', () => {
  expect(new Motion().still).toBe(true)
})

test('picie i granie kończą się spoczynkiem', () => {
  expect(run('drink', 0)).toBeLessThan(9)
  expect(run('drink', 0.9)).toBeGreaterThan(11)
  expect(run('drink', 0.9)).toBeLessThan(15)
  expect(run('play', 0)).toBeGreaterThan(7)
  expect(run('play', 0.99)).toBeLessThan(16)
})

test('przy herbacie nie ma płyty, a przy płycie filiżanki', () => {
  let cup = 0
  let disc = 0
  run('drink', 0.9, (motion) => { cup = Math.max(cup, motion.cup.x); disc = Math.max(disc, motion.disc.x) })
  expect(cup).toBeGreaterThan(0.95)
  expect(disc).toBeLessThan(0.01)
  cup = disc = 0
  run('play', 0.5, (motion) => { cup = Math.max(cup, motion.cup.x); disc = Math.max(disc, motion.disc.x) })
  expect(disc).toBeGreaterThan(0.95)
  expect(cup).toBeLessThan(0.01)
})
