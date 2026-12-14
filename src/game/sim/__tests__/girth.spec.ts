import { describe, expect, it } from 'vitest'
import { girth } from '../threat'
import { SPECIES } from '../species'
import { World, wouldEat } from '../world'

const key = (k: string) => SPECIES.findIndex((s) => s.key === k)

describe('吃不吃得下看身形，不只看身長', () => {
  it('又高又胖的魚吞起來大一點，細長的鰻好吞一點，但主要還是看身長', () => {
    expect(girth(SPECIES[key('sunfish')]!)).toBeGreaterThan(1.15)
    expect(girth(SPECIES[key('batfish')]!)).toBeGreaterThan(1.15)
    expect(girth(SPECIES[key('moray')]!)).toBeLessThan(0.92)
    for (const sp of SPECIES) {
      expect(girth(sp)).toBeGreaterThanOrEqual(0.85)
      expect(girth(sp)).toBeLessThanOrEqual(1.3)
    }
    expect(girth(SPECIES[key('great-white')]!)).toBeCloseTo(1, 1)
  })

  it('同樣的身長，掠食者吞得下細長的鰻，吞不下高身的蝙蝠魚', () => {
    const w = new World(42, { targetPopulation: 0, targetItems: 0 })
    const hunter = w.spawnFish(key('barracuda'), 0, -50, 1, 1)
    const eel = w.spawnFish(key('moray'), 5, -50, 0.75, 1)
    const bat = w.spawnFish(key('batfish'), 10, -50, 0.75, 1)
    expect(wouldEat(hunter, eel)).toBe(true)
    expect(wouldEat(hunter, bat)).toBe(false)
  })
})
