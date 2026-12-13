import { describe, expect, it } from 'vitest'
import { hoardsIn } from '../hoards'
import { caveDarkness, inCave, setMapSeed, waterSpan } from '../terrain'
import { World } from '../world'

describe('洞窟深處的遠古寶藏', () => {
  it('藏在洞窟最黑的地方，給 3～6 顆珍珠', () => {
    setMapSeed(2)
    const all = hoardsIn(-80000, 80000).filter((h) => h.id < 5_000_000)
    expect(all.length).toBeGreaterThan(10)
    for (const h of all) {
      expect(caveDarkness(h.x, h.y + 1)).toBeGreaterThanOrEqual(0.95)
      expect(inCave(h.x, h.y + 1)).toBe(true)
      expect(h.pearls).toBeGreaterThanOrEqual(3)
      expect(h.pearls).toBeLessThanOrEqual(6)
    }
    setMapSeed(0)
  })

  it('洞窟系統岔出去的死路盡頭藏著一小份（2 顆珍珠），在洞底', () => {
    setMapSeed(2)
    const caches = hoardsIn(-80000, 80000).filter((h) => h.id >= 5_000_000)
    expect(caches.length).toBeGreaterThan(5)
    for (const h of caches) {
      expect(h.pearls).toBe(2)
      expect(inCave(h.x, h.y + 1)).toBe(true)
      const [lo] = waterSpan(h.x, h.y + 0.5, [0, 0])
      expect(h.y).toBeCloseTo(lo, 1)
    }
    setMapSeed(0)
  })

  it('先撞一下：魚被彈開、寶藏打開，再游過去才拿得到珍珠', () => {
    const world = new World(2, { targetPopulation: 0, targetItems: 0 })
    const h = hoardsIn(-80000, 80000).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]!
    const p = world.addPlayer('p1')
    p.size = 0.4
    p.shield = 1
    p.oxygen = 1
    p.x = p.px = h.x - 0.3
    p.y = p.py = h.y + 0.8
    const first = world.step(1 / 60)
    expect(first.some((e) => e.type === 'crack' && e.what === 'hoard')).toBe(true)
    expect(first.some((e) => e.type === 'hoard')).toBe(false)
    expect(world.hoardsTaken.has(h.id)).toBe(false)
    // 被彈開，離開寶藏
    const x0 = p.x
    for (let i = 0; i < 20; i++) world.step(1 / 60)
    expect(Math.abs(p.x - h.x)).toBeGreaterThan(Math.abs(x0 - h.x))
    // 再游回去碰：拿到珍珠
    const got: number[] = []
    for (let i = 0; i < 90; i++) {
      p.x = p.px = h.x - 0.3
      p.y = p.py = h.y + 0.8
      p.oxygen = 1
      for (const e of world.step(1 / 60)) if (e.type === 'hoard') got.push(e.pearls)
    }
    expect(got).toEqual([h.pearls])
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
