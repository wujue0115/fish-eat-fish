import { describe, expect, it } from 'vitest'
import { girth } from '../threat'
import { SPECIES } from '../species'
import { World, wouldEat } from '../world'

const key = (k: string) => SPECIES.findIndex((s) => s.key === k)

describe('吃不吃得下看身長，胖的魚要再長一點點', () => {
  it('又高又胖的魚吞起來大一點點，細長的魚不會因此變好吞', () => {
    expect(girth(SPECIES[key('sunfish')]!)).toBeCloseTo(1.15)
    expect(girth(SPECIES[key('batfish')]!)).toBeGreaterThan(1.1)
    expect(girth(SPECIES[key('moray')]!)).toBe(1)
    for (const sp of SPECIES) {
      expect(girth(sp)).toBeGreaterThanOrEqual(1)
      expect(girth(sp)).toBeLessThanOrEqual(1.15)
    }
  })

  it('同樣的身長，掠食者吞得下細長的鰻，吞不下高身的蝙蝠魚', () => {
    const w = new World(42, { targetPopulation: 0, targetItems: 0 })
    const hunter = w.spawnFish(key('barracuda'), 0, -50, 1, 1)
    const eel = w.spawnFish(key('moray'), 5, -50, 0.75, 1)
    const bat = w.spawnFish(key('batfish'), 10, -50, 0.75, 1)
    expect(wouldEat(hunter, eel)).toBe(true)
    expect(wouldEat(hunter, bat)).toBe(false)
  })

  it('不管哪一種魚，玩家都吃不下比自己長的', () => {
    const w = new World(42, { targetPopulation: 0, targetItems: 0 })
    const p = w.addPlayer('p', { x: 0, y: -50 })
    p.size = 1
    p.mods = { ...p.mods!, mouth: 1.02 }
    SPECIES.forEach((sp, i) => {
      if (sp.legend) return
      const o = w.spawnFish(i, 3, -50, 1.03, 1)
      expect(wouldEat(p, o), sp.name).toBe(false)
    })
  })
})
