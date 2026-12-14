import { expect, it, beforeEach } from 'vitest'
import { vaultsNear } from '../expedition'
import { SPECIES } from '../species'
import { biomeAt, setMapSeed, waterSpan } from '../terrain'
import { World } from '../world'

beforeEach(() => {
  setMapSeed(0)
})
function setup() {
  const w = new World(3, { targetPopulation: 0, targetItems: 0 })
  const f = w.addPlayer('p')
  f.size = 6
  f.shield = 100
  return { w, f, e: w.expedition }
}
const species = (key: string) => SPECIES.findIndex((s) => s.key === key)
it('石室需要足夠體長並衝刺撞開，只能領一次', () => {
  const { w, f, e } = setup()
  const s = vaultsNear(0, 10000).find((s) => s.length === 3)!
  f.x = s.x
  f.y = s.y
  f.size = 4
  f.boosting = true
  e.update(w, f, 0.25)
  expect(e.seen.has(s.id)).toBe(true)
  expect(e.opened.size).toBe(0)
  f.size = 6
  f.boosting = false
  e.update(w, f, 0.25)
  expect(e.opened.size).toBe(0)
  f.boosting = true
  e.update(w, f, 0.25)
  expect(e.opened.has(s.id)).toBe(true)
  e.update(w, f, 0.25)
  e.update(w, f, 0.25)
  expect(e.taken.has(s.id)).toBe(true)
  expect(w.players.get('p')?.score).toBe(750)
})
it('熱泉的線索不能在原地重複取得', () => {
  const { w, f, e } = setup()
  let x = 3000
  while (x < 200000 && (biomeAt(x) !== 'vents' || waterSpan(x, 0, [0, 0])[0] > -800)) x += 25
  f.x = x
  f.y = -710
  e.route = 'legend'
  for (const d of [0, 1, 0, 4]) {
    f.y = -710 - d
    e.update(w, f, 0.25)
  }
  expect(e.clues.get('legend-vent-serpent')).toHaveLength(1)
  for (const d of [26, 52]) {
    f.y = -710 - d
    e.update(w, f, 0.25)
  }
  expect(e.text).toContain('3/3')
  e.route = 'off'
  expect(e.text).toBe('')
})
it('伴游滿八秒，同物種只獎勵一次', () => {
  const { w, f, e } = setup()
  w.spawnFish(species('blue-whale'), f.x + 8, f.y, 32)
  for (let i = 0; i < 31; i++) e.update(w, f, 0.25)
  expect(e.studied.size).toBe(0)
  for (let i = 0; i < 40; i++) e.update(w, f, 0.25)
  expect(e.studied.has('blue-whale')).toBe(true)
  expect(w.players.get('p')?.score).toBe(500)
})
it('選擇巨獸並從後面衝刺三次才完成狩獵', () => {
  const { w, f, e } = setup()
  const g = w.spawnFish(species('great-white'), 5, -8, 9, 1)
  const strike = () => {
    f.x = 0
    f.y = -8
    f.vx = 5
    f.vy = 0
    g.x = 5
    g.y = -8
    g.vx = 2
    g.vy = 0
    g.shield = 0
    w.time += 3
    return w.step(1 / 60, new Map([['p', { x: 1, y: 0, boost: true }]]))
  }
  strike()
  expect(e.hunt).toBeUndefined()
  e.route = 'giant'
  strike()
  expect(e.hunt?.count).toBe(1)
  strike()
  expect(g.alive).toBe(true)
  expect(strike().some((ev) => ev.type === 'expedition')).toBe(true)
  expect(g.alive).toBe(false)
})
it('鯨體下沉至海床後才釋放食物', () => {
  const { w, f, e } = setup()
  e.fall = { x: f.x, y: f.y + 1, bottom: f.y, until: Infinity }
  w.step(1 / 60)
  expect(e.fall.y).toBeGreaterThan(f.y)
  expect(w.items.length).toBe(0)
  for (let i = 0; i < 18; i++) w.step(1 / 60)
  expect(e.fall.y).toBe(e.fall.bottom)
  expect(w.items.length).toBeGreaterThan(0)
})
