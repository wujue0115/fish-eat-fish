import { afterEach, expect, it } from 'vitest'
import { World } from '../world'
import { setMapSeed, waterSpan, seabedY } from '../terrain'
import { hull } from '../contact'
import { ancientIds } from '../ancientSurvey'
import { SPECIES } from '../species'
import { bodySpan } from '../terrainContact'
afterEach(() => setMapSeed(0))
const span: [number, number] = [0, 0]
it.each([0, 42, 8541])('checks saved hulls and both canyon walls in seed %i', (seed) => {
  const w = new World(3, { targetPopulation: 0 }),
    f = w.addPlayer('p')
  w.restorePassage({ seed, x: 0, y: -8 })
  let min = 0
  for (const size of [14, 24, 32]) {
    f.size = size
    for (let x = -1100; x <= 2100; x += 8) {
      f.x = f.px = x
      f.y = f.py = seabedY(x) - 200
      w.fitSavedPosition(f)
      const { points } = hull(f)
      for (let i = 0; i < points.length; i += 3) {
        for (const dir of [-1, 0, 1]) {
          const px = f.x + points[i]! + dir * points[i + 2]!
          const py = f.y + points[i + 1]! - (dir === 0 ? points[i + 2]! : 0)
          min = Math.min(min, py - waterSpan(px, py, span)[0])
        }
      }
    }
  }
  expect(min).toBeGreaterThanOrEqual(-0.01)
})
it('checks all ancient species against both canyon walls', () => {
  const w = new World(42, { targetPopulation: 0 })
  w.restorePassage({ seed: 42, x: 0, y: -8 })
  for (const id of ancientIds) {
    for (const dir of [-1, 1]) {
      const x = -800 + dir * 135,
        y = seabedY(x)
      const g = w.spawnFish(id, x, y, SPECIES[id]!.maxSize, dir)
      bodySpan(g, x, y, 1, span)
      expect(span[0]).toBeGreaterThan(y)
    }
  }
})
