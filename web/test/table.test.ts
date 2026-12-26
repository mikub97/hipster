import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').replace(/\/\*.*?\*\/|url\([^)]*\)/gs, '')
const names = (css: string) => new Set([...css.matchAll(/\.([a-z][\w-]*)/gi)].map(([, name]) => name))

/** Plansza ma też style strony. Te nazwy znaczą w obu miejscach to samo, a table.css tylko je dopasowuje. */
const SHARED = ['alert', 'bar', 'big', 'button', 'face', 'field', 'head', 'hint', 'icon', 'link', 'logo', 'page-alert', 'record', 'round', 'scene', 'stack', 'top']

test('plansza nie dostaje przypadkiem wyglądu czegoś innego ze strony', () => {
  const page = names(read('style.css'))
  expect([...names(read('table/table.css'))].filter((name) => page.has(name)).sort()).toEqual(SHARED)
})
