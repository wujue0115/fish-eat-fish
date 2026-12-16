import { devonianGate } from '../ancientSurvey'
import { afterEach, expect, it, vi } from 'vitest'
import { World, canEat } from '../world'
import { getMapSeed, setMapSeed } from '../terrain'
import { FossilTrail } from '../fossils'
import { SPECIES } from '../species'
import { CAMBRIAN } from '../fauna/cambrian'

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
    expect(t.hint(f)).toContain('裂谷')
    const gate = t.gate!
    f.x = gate.x
    f.y = gate.y
    f.size = 13.99
    expect(w.crossRift(f, true)).toBe(false)
    f.size = 14
    expect(w.crossRift(f, true)).toBe(true)
    expect(getMapSeed()).toBeLessThan(0)
    expect(w.crossRift(f, true)).toBe(false)
    for (let i = 0; i < 40; i++) w.step(0.016)
    expect(w.fish.length).toBeGreaterThan(1)
    for (const g of w.fish)
      if (g !== f) expect(CAMBRIAN.some((d) => d.key === SPECIES[g.species]!.key)).toBe(true)
    w.crossRift(f, false)
    expect(w.crossRift(f, true)).toBe(true)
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

it('requires a complete Cambrian survey, separates eras and remembers the original return point', () => {
  const w = new World(31),
    f = w.addPlayer('p')
  const home = { seed: 37, x: 0, y: -8 }
  w.restorePassage(home)
  f.size = 14
  f.x = devonianGate.x
  f.y = devonianGate.y
  w.trail.survey(f)
  w.crossRift(f, false)
  expect(w.crossRift(f, true)).toBe(false)
  w.survey.restore(CAMBRIAN.map((d) => d.key))
  expect(w.crossRift(f, true)).toBe(true)
  expect(w.survey.era).toBe('泥盆紀')
  expect(w.survey.count).toBe(0)
  expect(w.crossRift(f, true)).toBe(false)
  for (let i = 0; i < 90; i++) w.step(0.016)
  const fauna = w.fish.filter((g) => g !== f)
  expect(fauna.length).toBeGreaterThan(0)
  for (const g of fauna) expect(w.survey.ids).toContain(g.species)
  w.survey.completed.add('dunkleosteus')
  const saved = JSON.parse(JSON.stringify(w.trail.passage))
  const next = new World(32),
    me = next.addPlayer('p')
  next.survey.restore([...w.survey.completed])
  next.restorePassage(saved)
  expect(next.survey.count).toBe(1)
  expect(next.survey.era).toBe('泥盆紀')
  const subjects = next.survey.ids.map((id) => next.spawnFish(id, me.x + 10, me.y))
  expect(next.survey.update(me, subjects, 3)?.pearls).toBe(2)
  expect(next.survey.update(me, subjects, 3)?.pearls).toBe(6)
  expect(next.survey.update(me, subjects, 3)).toBeUndefined()
  me.size = 14
  me.x = 0
  me.y = -24
  next.trail.survey(me)
  next.crossRift(me, false)
  expect(next.crossRift(me, true)).toBe(true)
  expect(getMapSeed()).toBe(home.seed)
  expect(next.trail.passage).toBeUndefined()
  expect(next.survey.onward).toBe(true)
})

it('gates each age, restores legacy saves and keeps the original exit through four eras', () => {
  const w = new World(42),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 32, x: 0, y: -8, devonian: true })
  f.size = 14
  expect(w.survey.stage).toBe(1)
  for (const stage of [1, 2, 3]) {
    f.x = devonianGate.x
    f.y = devonianGate.y
    w.trail.survey(f)
    w.crossRift(f, false)
    expect(w.crossRift(f, true)).toBe(false)
    const ids = w.survey.ids
    const fish = ids.map((id) => w.spawnFish(id, f.x + 10, f.y))
    expect([1, 2, 3].map(() => w.survey.update(f, fish, 3)?.pearls)).toEqual([2, 2, 6])
    expect(w.survey.onward).toBe(stage < 3)
    expect(w.crossRift(f, true)).toBe(stage < 3)
    if (stage < 3) {
      expect(w.survey.stage).toBe(stage + 1)
      expect(w.survey.count).toBe(0)
      expect(w.crossRift(f, true)).toBe(false)
    }
  }
  f.x = 0
  f.y = -24
  expect(w.crossRift(f, true)).toBe(true)
  expect(getMapSeed()).toBe(32)
})
it.each([2, 3])('stages a migration and a coordinated hunt in age %i', (stage) => {
  const w = new World(42),
    f = w.addPlayer('p')
  w.restorePassage({ seed: 12, x: 0, y: -8, stage })
  f.size = 14
  f.x = f.px = 0
  f.y = f.py = -24
  f.shield = 0
  w.time = 15
  expect(w.step(0.016)).toContainEqual(
    expect.objectContaining({ type: 'ancientEvent', kind: 'migration' }),
  )
  expect(w.fish.filter((g) => g.species === w.survey.ids[1]).length).toBeGreaterThanOrEqual(3)
  w.time = 51
  const events = Array.from({ length: 20 }, () => w.step(0.016)).flat()
  expect(events).toContainEqual(expect.objectContaining({ type: 'ancientEvent', kind: 'hunt' }))
  const predators = w.fish.filter((g) => g.species === w.survey.ids[2])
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
  const giant = w.spawnFish(w.survey.ids[2]!, 0, -50, 26)
  expect(w.survey.update(f, [giant], 3)?.pearls).toBe(2)
  expect(w.survey.completed.has('mosasaurus')).toBe(true)
})
