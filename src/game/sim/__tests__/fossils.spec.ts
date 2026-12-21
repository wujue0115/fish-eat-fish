import { SHAFT_X, SHAFT_DEPTH, MOUTH, TUNNEL_Y, FAULT_DEPTH, faultAt } from '../fault'
import { indices } from '../ancientSurvey'
import { regionAt, legacyOffsets, regionWidth } from '../lostSea'
import { afterEach, expect, it, vi } from 'vitest'
import { World, canEat, spawnRange } from '../world'
import { getMapSeed, setMapSeed, seabedY } from '../terrain'
import { FossilTrail } from '../fossils'
import { SPECIES } from '../species'
import { secondWave } from '../fauna/lostSea2'
import { bankFauna } from '../fauna/lostSea'

afterEach(() => {
  setMapSeed(0)
  vi.unstubAllGlobals()
})
it.each([0, 37, 456789])(
  'finds five distinct deposits and travels both ways on seed %i',
  (seed) => {
    setMapSeed(seed)
    const w = new World(42),
      f = w.addPlayer('p'),
      t = w.trail
    f.size = 7.99
    t.survey(f)
    expect(t.sites).toHaveLength(0)
    f.size = 8
    for (let i = 0; i < 214; i++) t.survey(f)
    expect(t.gate).toBeDefined()
    expect(t.canEnter(14)).toBe(false)
    for (const site of t.sites) {
      f.x = site.x
      f.y = site.y + 3
      if (t.collect(site, f)) expect(t.collect(site, f)).toBe(false)
      if (t.found.size === 5) break
    }
    expect(t.found.size).toBe(5)
    expect(t.hint(f)).toContain('6 m')
    f.size = 12
    expect(t.hint(f)).toContain('斷層')
    const gate = t.gate!
    f.x = gate.x
    f.y = gate.y
    f.size = 13.99
    expect(w.crossFault(f)).toBe(false)
    f.size = 14
    expect(w.crossFault(f)).toBe(true)
    expect(getMapSeed()).toBeLessThan(0)
    expect(w.fish).toEqual([f])
    expect(f.x).toBe(SHAFT_X)
    expect(f.y).toBe(-SHAFT_DEPTH)
    expect(w.crossFault(f)).toBe(false)
    for (let i = 0; i < 40; i++) w.step(0.016)
    expect(w.fish.length).toBeGreaterThan(1)
    f.x = SHAFT_X
    f.y = -SHAFT_DEPTH
    f.vy = 3
    expect(w.crossFault(f)).toBe(true)
    expect(getMapSeed()).toBe(seed)
    expect(f.x).toBe(gate.x)
    let data = ''
    vi.stubGlobal('localStorage', {
      setItem: (_: string, v: string) => (data = v),
      getItem: () => data,
    })
    t.save()
    const next = new FossilTrail()
    next.read()
    expect(next.found).toEqual(t.found)
    expect(next.unlocked).toBe(true)
    expect(next.canEnter(8)).toBe(false)
  },
)

it('tracks the same animal, interrupts on sprint, distance or return, and awards once per species', () => {
  const w = new World(17),
    f = w.addPlayer('p'),
    s = w.survey
  f.size = 14
  const animals = s.ids.map((id, i) => w.spawnFish(id, f.x + 10 + i, f.y))
  const first = animals[0]!
  s.update(f, animals, 1)
  animals[1]!.x = f.x + 9
  s.update(f, animals, 1)
  expect(s.target).toBe(first)
  f.boosting = true
  expect(s.update(f, animals, 1)).toBeUndefined()
  expect(s.progress).toBe(0)
  f.boosting = false
  s.update(f, animals, 2)
  first.x += 50
  expect(s.update(f, animals, 1)).toBeUndefined()
  expect(s.target).toBe(animals[1])
  s.route = 'fossil'
  expect(s.update(f, animals, 2)).toBeUndefined()
  expect(s.hint(f, 'home')).toBe('home')
  s.route = 'auto'
  first.x -= 50
  expect(s.update(f, animals, 3)?.pearls).toBe(2)
  const saved = [...s.completed]
  s.restore([...saved, ...saved, 'unknown'])
  expect(s.completed.size).toBe(1)
  expect(s.update(f, animals, 3)?.pearls).toBe(2)
  expect(s.update(f, animals, 3)?.pearls).toBe(6)
  expect(s.update(f, animals, 3)?.pearls).toBe(2)
  expect(s.update(f, animals, 3)).toBeUndefined() // fifth is still 14 units away
  f.x += 2
  expect(s.update(f, animals, 3)?.pearls).toBe(4)
  expect(s.update(f, animals, 3)?.pearls).toBe(2)
  expect(s.update(f, animals, 3)).toBeUndefined()
  f.x += 2
  expect(s.update(f, animals, 3)?.pearls).toBe(6)
  expect(s.update(f, animals, 3)).toBeUndefined()
  expect(s.hint(f, 'home')).toContain('泥盆紀')
})

it('pays through the expedition event without leaving modern items in the ancient sea', () => {
  const w = new World(42, { targetPopulation: 0 }),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 0, x: 0, y: -8 })
  f.x = 0
  f.y = -24
  f.size = 14
  const g = w.spawnFish(w.survey.ids[0]!, 10, -24)
  w.survey.update(f, [g], 2.999)
  const events = w.step(0.016)
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'expedition', playerId: 'p', pearls: 2 }),
  )
  expect(w.items).toHaveLength(0)
})

it('crosses every bank without a survey or a seed change, and exits only by ascending the shaft', () => {
  const w = new World(31),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 37, x: 0, y: -8 })
  f.size = 14
  f.shield = 100
  for (const i of [0, 3, 2, 1, 0]) {
    f.x = f.px = legacyOffsets[i]!
    f.y = f.py = -24
    for (let j = 0; j < 20; j++) w.step(0.016)
    expect(w.survey.region).toBe(i)
    expect(getMapSeed()).toBe(-38)
    expect(w.survey.completed.size).toBe(0)
    if (i !== 0) expect(w.crossFault(f)).toBe(false)
  }
  expect(w.survey.visited.size).toBe(4)
  f.x = SHAFT_X
  f.y = -SHAFT_DEPTH
  f.vy = 1
  expect(w.crossFault(f)).toBe(true)
  expect(getMapSeed()).toBe(37)
})
it('credits a moving animal to its home roster, even after crossing into another region', () => {
  const w = new World(9),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 8, x: 0, y: -8 })
  f.size = 14
  f.x = regionWidth / 2 - 1
  f.y = -30
  const g = w.spawnFish(indices[1]![1]!, f.x + 10, -30)
  w.survey.update(f, [g], 1.5)
  f.x += 2
  expect(w.survey.update(f, [g], 1.5)?.pearls).toBe(2)
  expect(w.survey.countIn(1)).toBe(1)
  f.x -= 2
  expect(w.survey.update(f, [g], 3)).toBeUndefined()
  expect(w.survey.count).toBe(0)
})
it.each([0, 37, 456789])('keeps transition beds continuous on seed %i', (seed) => {
  setMapSeed(-1 - seed)
  for (let i = -4; i < 5; i++) {
    const x = (i + 0.5) * regionWidth
    expect(regionAt(x - 0.01)).not.toBe(regionAt(x + 0.01))
    expect(Math.abs(seabedY(x - 0.01) - seabedY(x + 0.01))).toBeLessThan(0.2)
    expect(seabedY(x)).toBeLessThan(-30)
  }
  expect(seabedY(-regionWidth)).toBeLessThan(-1000)
})
it.each([2, 3])('stages a migration and a coordinated hunt in age %i', (stage) => {
  const w = new World(42),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 12, x: 0, y: -8, stage })
  f.size = 14
  f.x = f.px = legacyOffsets[stage]!
  f.y = f.py = -24
  f.shield = 0
  w.time = 15
  expect(w.step(0.016)).toContainEqual(
    expect.objectContaining({ type: 'ancientEvent', kind: 'migration' }),
  )
  expect(w.fish.filter((g) => g.species === w.survey.ids[1]).length).toBeGreaterThanOrEqual(3)
  for (const g of w.migrants!) expect(Math.abs(g.x - f.x)).toBeGreaterThan(spawnRange(f.size))
  const existing = new Set(w.fish)
  w.time = 51
  const events = Array.from({ length: 20 }, () => w.step(0.016)).flat()
  expect(events).toContainEqual(expect.objectContaining({ type: 'ancientEvent', kind: 'hunt' }))
  const predators = w.fish.filter((g) => !existing.has(g) && g.species === w.survey.ids[2])
  for (const g of predators) expect(Math.abs(g.x - f.x)).toBeGreaterThan(spawnRange(f.size))
  expect(predators.some((g) => g.x < f.x && canEat(g, f))).toBe(true)
  expect(predators.some((g) => g.x > f.x && canEat(g, f))).toBe(true)
  expect(w.fish.every((g) => g === f || w.survey.ids.includes(g.species))).toBe(true)
})

it('lets the player observe a giant from beside its body without touching it', () => {
  const w = new World(85),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 8, x: 0, y: -8, stage: 3 })
  f.size = 14
  f.x = 0
  f.y = -30
  const giant = w.spawnFish(indices[3]![2]!, 0, -50, 26)
  expect(w.survey.update(f, [giant], 3)?.pearls).toBe(2)
  expect(w.survey.completed.has('mosasaurus')).toBe(true)
})

it('keeps identity and passage through a swimming boundary crossing and pays once per region', () => {
  const w = new World(42, { targetPopulation: 0 }),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 8, x: 0, y: -8 })
  f.size = 14
  f.x = f.px = regionWidth / 2 - 2
  f.y = f.py = -24
  const inputs = new Map([['p', { x: 1, y: 0, boost: false }]])
  const events = Array.from({ length: 90 }, () => w.step(1 / 60, inputs)).flat()
  expect(f.x).toBeGreaterThan(regionWidth / 2)
  expect(w.playerFish('p')).toBe(f)
  expect(w.survey.region).toBe(1)
  expect(w.survey.visited.size).toBe(2)
  expect(events.filter((e) => e.type === 'expedition')).toHaveLength(2)
  expect(getMapSeed()).toBe(-9)
})
it('awards all twenty-eight observations once in arbitrary order', () => {
  const w = new World(88),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 13, x: 0, y: -8 })
  f.size = 14
  f.y = -30
  let pearls = 0
  for (const i of [3, 0, 2, 1]) {
    f.x = legacyOffsets[i]!
    for (const id of indices[i]!) {
      const g = w.spawnFish(id, f.x + 8, -30)
      pearls += w.survey.update(f, [g], 3)!.pearls
      expect(w.survey.update(f, [g], 3)).toBeUndefined()
    }
  }
  expect(pearls).toBe(96)
  expect(w.survey.complete).toBe(true)
  expect(w.survey.hint(f, 'home')).toBe('home')
})

it('mixes local populations and allows a mosasaur to catch an ichthyosaur across a boundary', () => {
  const w = new World(75),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 3, x: 0, y: -8 })
  const edge = regionWidth * 2.5
  f.x = edge
  f.y = -55
  f.shield = 20
  const hunter = w.spawnFish(indices[3]![2]!, edge + 6, -26, 24, -1)
  const prey = w.spawnFish(indices[2]![0]!, edge - 5, -26, 5, 1)
  hunter.restTime = prey.shield = 0
  expect(regionAt(hunter.x)).toBe(3)
  expect(regionAt(prey.x)).toBe(2)
  w.step(0.016)
  expect(prey.alive).toBe(false)
  for (let i = 0; i < 45; i++) w.step(0.016)
  for (const zone of [2, 3])
    expect(w.fish.some((g) => g !== hunter && indices[zone]!.includes(g.species))).toBe(true)
})

it('starts a Titanichthys migration with a full Devonian population', () => {
  const w = new World(18),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 5, x: 0, y: -8 })
  f.x = regionWidth
  f.y = -24
  f.shield = 20
  for (let i = 0; i < 20; i++) w.spawnFish(indices[1]![1]!, f.x + i + 30, -16)
  w.time = 16
  expect(w.step(0.016)).toContainEqual(
    expect.objectContaining({ type: 'ancientEvent', kind: 'migration', species: indices[1]![1] }),
  )
})

it('preserves twenty observations and pays only for new discoveries', () => {
  const w = new World(3),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 7, x: 0, y: -8 })
  expect(SPECIES[837]!.key).toBe('enchodus')
  w.survey.restore(indices.flatMap((ids) => ids.slice(0, 5).map((id) => SPECIES[id]!.key)))
  expect(w.survey.journal).toContain('20/28')
  for (const ids of indices) {
    const animals = ids.map((id) => w.spawnFish(id, f.x + 8, f.y))
    expect(w.survey.update(f, animals, 3)?.pearls).toBe(2)
    expect(w.survey.update(f, animals, 3)?.pearls).toBe(6)
    expect(w.survey.update(f, animals, 3)).toBeUndefined()
  }
  expect(w.survey.complete).toBe(true)
})
it('keeps original catalogue IDs and pays only outstanding rewards on a twelve-species save', () => {
  const w = new World(3),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 7, x: 0, y: -8 })
  const s = w.survey
  expect(SPECIES[829]!.key).toBe('mosasaurus')
  s.restore(indices.flatMap((ids) => ids.slice(0, 3).map((id) => SPECIES[id]!.key)))
  expect(s.completed.size).toBe(12)
  expect(s.journal).toContain('12/28')
  for (const ids of indices) {
    const animals = ids.map((id) => w.spawnFish(id, f.x + 8, f.y))
    expect(s.update(f, animals, 3)?.pearls).toBe(2)
    expect(s.update(f, animals, 3)?.pearls).toBe(4)
    expect(s.update(f, animals, 3)?.pearls).toBe(2)
    expect(s.update(f, animals, 3)?.pearls).toBe(6)
  }
  expect(s.complete).toBe(true)
})
it.each([0, 1, 2, 3])('seeds local prey schools in bank %i within population limits', (region) => {
  const w = new World(19),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 38, x: 0, y: -8 })
  f.size = 14
  f.x = f.px = legacyOffsets[region]!
  f.y = f.py = -24
  f.shield = 100
  const keys = [...bankFauna[region]!, ...secondWave[region]!].map((d) => d.key)
  const seen = new Set<string>()
  let school = false
  for (let i = 0; i < 240; i++) {
    w.step(1 / 60)
    const locals = w.fish.filter((g) => g !== f)
    expect(locals.length).toBeLessThanOrEqual(region >= 2 ? 12 : 20)
    for (const key of ['archelon', 'xiphactinus', 'leedsichthys']) {
      expect(locals.filter((g) => SPECIES[g.species]!.key === key).length).toBeLessThanOrEqual(1)
    }
    for (const g of locals) {
      const sp = SPECIES[g.species]!
      if (!keys.includes(sp.key)) continue
      expect(sp.spawnWeight).toBe(0)
      seen.add(sp.key)
      if (
        sp.school &&
        locals.some(
          (h) =>
            g !== h && h.species === g.species && Math.hypot(h.x - g.x, h.y - g.y) < 4 + 5 * g.size,
        )
      )
        school = true
    }
  }
  expect(seen).toEqual(new Set(keys))
  expect(school).toBe(true)
})

it.each([0, 1, 2, 3])(
  'keeps Lost Sea schools and replacements outside radar in bank %i',
  (area) => {
    for (const size of [14, 24]) {
      const w = new World(19),
        f = w.addPlayer('p')
      w.restorePassage({ seed: 38, x: 0, y: -8 })
      f.x = f.px = legacyOffsets[area]!
      f.y = f.py = -24
      f.size = size
      f.shield = 100
      const [inner, outer, despawn] = w.populationRadii(size)
      const nearby = w.spawnFish(indices[area]![0]!, f.x + 110, f.y)
      const far = w.spawnFish(indices[area]![0]!, f.x + despawn + 20, f.y)
      let spawned = 0
      for (let i = 0; i < 120; i++) {
        if (i === 60) for (const g of w.fish) if (g !== f && g !== nearby) g.alive = false
        const before = new Set(w.fish)
        w.step(1 / 60)
        for (const g of w.fish)
          if (!before.has(g)) {
            const d = Math.hypot(g.x - f.x, g.y - f.y)
            expect(d).toBeGreaterThan(inner)
            expect(d).toBeLessThanOrEqual(outer)
            spawned++
          }
        if (i === 0) {
          expect(nearby.alive).toBe(true)
          expect(far.alive).toBe(false)
        }
        if (i === 59) {
          expect(spawned).toBeGreaterThan(0)
          spawned = 0
        }
      }
      expect(spawned).toBeGreaterThan(0)
    }
  },
)
it('populates a deep canyon from above when both sides are blocked', () => {
  const w = new World(19),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 38, x: 0, y: -8 })
  f.x = f.px = -800
  f.y = f.py = -800
  f.size = 14
  w.step(0.016)
  expect(w.fish.length).toBeGreaterThan(1)
  for (const g of w.fish) if (g !== f) expect(g.y - f.y).toBeGreaterThan(spawnRange(f.size))
})

it.each([0, 42, 8541])(
  'swims through the fault without boosting or losing momentum on seed %i',
  (seed) => {
    setMapSeed(seed)
    const w = new World(seed, { targetPopulation: 0 }),
      f = w.addPlayer('p')
    const x = faultAt(300) + 8
    f.size = 14
    f.shield = 200
    f.x = f.px = x
    f.y = f.py = -FAULT_DEPTH + 125
    w.trail.found = new Set([0, 1, 2, 3])
    const input = { x: 0, y: -1, boost: false }
    const inputs = new Map([['p', input]])
    for (let i = 0; i < 400; i++) {
      w.step(1 / 60, inputs)
      expect(w.crossFault(f)).toBe(false)
    }
    expect(f.y).toBeGreaterThan(-FAULT_DEPTH)
    w.trail.found.add(4)
    for (const dir of [-1, 1]) {
      input.y = dir
      let crossed = false
      for (let i = 0; i < 700; i++) {
        w.step(1 / 60, inputs)
        const before = { x: f.x, y: f.y, vy: f.vy, dy: f.y - f.py }
        if (!w.crossFault(f)) continue
        expect(f.x - before.x).toBeCloseTo(dir * (faultAt(300) - SHAFT_X))
        expect(f.y - before.y).toBeCloseTo(-dir * (FAULT_DEPTH - SHAFT_DEPTH))
        expect(f.vy).toBe(before.vy)
        expect(f.y - f.py).toBeCloseTo(before.dy)
        crossed = true
        break
      }
      expect(crossed).toBe(true)
    }
  },
)

it.each([
  [-1, 14],
  [1, 14],
  [-1, 34],
  [1, 34],
])('swims out under the rock lip and back through mouth %i at size %i', (side, size) => {
  const w = new World(77, { targetPopulation: 0 }),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 42, x: faultAt(0), y: -FAULT_DEPTH })
  f.size = size
  f.shield = 500
  f.x = f.px = SHAFT_X
  f.y = f.py = -405
  const input = { x: 0, y: 0, boost: false },
    inputs = new Map([['p', input]])
  for (const [dx, y] of [
    [0, TUNNEL_Y],
    [MOUTH, TUNNEL_Y],
    [MOUTH, -85],
    [MOUTH, TUNNEL_Y],
    [0, TUNNEL_Y],
    [0, -390],
  ] as const) {
    for (let i = 0; i < 5000; i++) {
      const vx = SHAFT_X + dx * side - f.x,
        vy = y - f.y,
        d = Math.hypot(vx, vy)
      if (d < 6) break
      input.x = vx / d
      input.y = vy / d
      w.step(1 / 60, inputs)
      if (w.crossFault(f)) break
    }
    if (!w.trail.passage) break
    expect(
      Math.hypot(f.x - SHAFT_X - dx * side, f.y - y),
      JSON.stringify([dx, y, f.x, f.y]),
    ).toBeLessThan(6)
  }
  expect(w.trail.passage).toBeUndefined()
})

it('routes a legacy visitor back to the nearest modern fault', () => {
  const w = new World(42, { targetPopulation: 0 }),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 12, x: -6500, y: -115, stage: 3 })
  f.size = 14
  f.x = 0
  f.y = -24
  w.trail.survey(f)
  expect(w.trail.gate?.x).toBe(SHAFT_X)
  expect(w.trail.hint(f)).toContain('返程水道')
  f.x = SHAFT_X + 6
  f.y = -SHAFT_DEPTH + 1
  f.vy = 2
  expect(w.crossFault(f)).toBe(true)
  expect(f.x).toBe(-12000 + 6)
  expect(f.y).toBe(-FAULT_DEPTH + 1)
  expect(getMapSeed()).toBe(12)
})
