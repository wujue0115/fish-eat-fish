import { it, expect } from 'vitest'
import { wrecksIn, column, wreckX } from '../terrain'
import { World } from '../world'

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
