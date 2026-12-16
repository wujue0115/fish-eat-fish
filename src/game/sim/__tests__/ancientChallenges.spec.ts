import { afterEach, expect, it } from 'vitest'
import { World } from '../world'
import { seabedY, setMapSeed } from '../terrain'
import { legacyOffsets } from '../lostSea'
import { SPECIES } from '../species'
import { indices } from '../ancientSurvey'

afterEach(() => setMapSeed(0))
function start(area: number, population = 0) {
  const w = new World(42, { targetPopulation: population }),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 12, x: 0, y: -8 })
  w.survey.route = 'giant'
  f.x = f.px = legacyOffsets[area]!
  f.y = f.py = -24
  f.shield = 100
  f.size = 14
  w.survey.visited.add(area)
  return { w, f, c: w.survey.challenges }
}
it('restarts the seabed transect after leaving the floor or changing routes', () => {
  const { w, f, c } = start(0)
  const step = (x: number, above = 7) => {
    f.x = f.px = x
    f.y = f.py = seabedY(x) + above
    return w.step(0.016)
  }
  step(0)
  step(22, 30)
  step(41)
  w.survey.route = 'auto'
  step(45)
  w.survey.route = 'giant'
  step(85)
  expect(c.cleared.size).toBe(0)
  expect(step(127)).toContainEqual(expect.objectContaining({ type: 'expedition', pearls: 4 }))
  expect(f.size).toBeCloseTo(14.02)
  step(180)
  expect(f.size).toBeCloseTo(14.02)
  expect(w.survey.completed.size).toBe(0)
})
it('requires the descent and ascent in one canyon visit and persists only completed rewards', () => {
  const { w, f, c } = start(3)
  const move = (y: number) => {
    f.y = f.py = y
    return w.step(0.016)
  }
  move(-510)
  f.x = f.px = 0
  move(-40)
  f.x = f.px = -800
  move(-60)
  expect(c.cleared.size).toBe(0)
  move(-505)
  expect(w.survey.hint(f, '')).toContain('返回')
  expect(move(-70)).toContainEqual(expect.objectContaining({ type: 'expedition', pearls: 4 }))
  const saved = [...c.cleared]
  c.restore([...saved, 3, 4, -1, 0.5])
  expect([...c.cleared]).toEqual([3])
  move(-520)
  move(-60)
  expect(f.size).toBeCloseTo(14.02)
})
it.each([1, 2])('requires uninterrupted company during an active event in bank %i', (area) => {
  const { w, f, c } = start(area, 20)
  w.step(0.016)
  w.time = 6
  const events = Array.from({ length: 18 }, () => w.step(0.016)).flat()
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'ancientEvent', kind: area === 1 ? 'migration' : 'passage' }),
  )
  const g = c.subject!
  expect(g.alive).toBe(true)
  const follow = () => {
    f.x = f.px = g.x
    f.y = f.py = g.y + 12
    return w.step(0.016)
  }
  for (let i = 0; i < 120; i++) follow()
  expect(w.survey.progress).toBeGreaterThan(0)
  f.y = f.py = -82
  w.step(0.016)
  expect(w.survey.progress).toBe(0)
  for (let i = 0; i < (area === 1 ? 249 : 374); i++) follow()
  expect(c.cleared.size).toBe(0)
  expect(follow()).toContainEqual(expect.objectContaining({ type: 'expedition', pearls: 4 }))
  expect(c.cleared.has(area)).toBe(true)
})
it('can stage a single Leedsichthys when all resident slots are filled', () => {
  const { w, f } = start(2, 12)
  for (let i = 0; i < 12; i++) w.spawnFish(indices[2]![0]!, f.x + 40 + i, -20)
  w.time = 16
  expect(w.step(0.016)).toContainEqual(
    expect.objectContaining({ type: 'ancientEvent', kind: 'passage' }),
  )
  expect(w.fish.filter((g) => SPECIES[g.species]!.key === 'leedsichthys')).toHaveLength(1)
})
