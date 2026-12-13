import { describe, expect, it } from 'vitest'
import { hoardsIn } from '../hoards'
import { caveDarkness, inCave, setMapSeed } from '../terrain'
import { World } from '../world'

describe('洞窟深處的遠古寶藏', () => {
  it('藏在洞窟最黑的地方，給 3～6 顆珍珠', () => {
    setMapSeed(2)
    const all = hoardsIn(-80000, 80000)
    expect(all.length).toBeGreaterThan(10)
    for (const h of all) {
      expect(caveDarkness(h.x, h.y + 1)).toBeGreaterThanOrEqual(0.95)
      expect(inCave(h.x, h.y + 1)).toBe(true)
      expect(h.pearls).toBeGreaterThanOrEqual(3)
      expect(h.pearls).toBeLessThanOrEqual(6)
    }
    setMapSeed(0)
  })

  it('游到旁邊就打開，只開得了一次', () => {
    const world = new World(2, { targetPopulation: 0, targetItems: 0 })
    const h = hoardsIn(-80000, 80000).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]!
    const p = world.addPlayer('p1')
    p.size = 0.4
    const opened: number[] = []
    for (let i = 0; i < 120; i++) {
      p.x = p.px = h.x
      p.y = p.py = h.y + 0.8
      p.shield = 1
      p.oxygen = 1
      for (const ev of world.step(1 / 60)) if (ev.type === 'hoard') opened.push(ev.pearls)
    }
    expect(opened).toEqual([h.pearls])
    expect(world.hoardsTaken.has(h.id)).toBe(true)
  })
})
