import { afterEach, expect, it, vi } from 'vitest'
import { World } from '../world'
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
