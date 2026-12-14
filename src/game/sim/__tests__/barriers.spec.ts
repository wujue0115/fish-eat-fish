import { it, expect } from 'vitest'
import { vaultsNear } from '../expedition'
import { setMapSeed, wrecksIn, column, wreckX } from '../terrain'
import { World } from '../world'

it('石室與船體之間保有水道', () => {
  for (const seed of [0, 1, 12345]) {
    setMapSeed(seed)
    for (const v of vaultsNear(0, 80000)) expect(wrecksIn(v.x - 12, v.x + 12)).toHaveLength(0)
  }
  setMapSeed(0)
})
it('石室封門擋住小魚，足夠大的魚可以衝開', () => {
  const w = new World(5)
  const v = vaultsNear(0, 8000)[0]!
  const f = w.addPlayer('p')
  f.y = f.py = v.y
  f.px = v.x - 5
  f.x = v.x - 4.8
  w.expedition.checkDoor(f)
  expect(f.x).toBe(f.px)
  f.size = v.length * 2
  f.boosting = true
  w.expedition.checkDoor(f)
  expect(w.expedition.opened.has(v.id)).toBe(true)
})
it('高速上游不會穿過甲板跳進上一層', () => {
  const ship = wrecksIn(-80000, 80000)[0]!
  const w = new World(1, { targetPopulation: 0, targetItems: 0 })
  const f = w.addPlayer('p')
  f.x = wreckX(ship, ship.castle.len + 2)
  const c = column(f.x)
  expect(c.isle).toBe(true)
  f.y = c.isleBottom - 0.1
  f.vy = 110
  const ceiling = c.isleBottom
  w.step(1 / 60, new Map([['p', { x: 0, y: 1, boost: true }]]))
  expect(f.y).toBeLessThan(ceiling)
})
