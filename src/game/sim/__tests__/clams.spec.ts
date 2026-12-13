import { describe, expect, it } from 'vitest'
import { clamCenter, clamsIn } from '../clams'
import { column, hasRoof, seabedY, setMapSeed } from '../terrain'
import { World } from '../world'

describe('巨蚌', () => {
  it('同一張地圖一定在同樣的地方，都躺在洞窟外的海底，出生點附近沒有', () => {
    setMapSeed(3)
    const a = clamsIn(-20000, 20000)
    expect(a.length).toBeGreaterThan(20)
    expect(clamsIn(-20000, 20000)).toEqual(a)
    for (const c of a) {
      expect(c.y).toBeCloseTo(seabedY(c.x))
      expect(hasRoof(column(c.x))).toBe(false)
      expect(Math.abs(c.x)).toBeGreaterThan(300)
    }
    setMapSeed(0)
  })

  it('慢慢碰不會開，衝刺撞上去才打開，而且只開得了一次', () => {
    const world = new World(5, { targetPopulation: 0, targetItems: 0 })
    const clam = clamsIn(-20000, 20000).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]!
    const c = clamCenter(clam)
    const p = world.addPlayer('p1')
    p.size = 0.4
    const run = (boost: boolean) => {
      const opened: number[] = []
      for (let i = 0; i < 60; i++) {
        p.x = p.px = c.x - 0.3
        p.y = p.py = c.y
        p.shield = 1
        p.stamina = 1
        const input = new Map([['p1', { x: 1, y: 0, boost }]])
        for (const ev of world.step(1 / 60, input)) if (ev.type === 'clam') opened.push(ev.id)
      }
      return opened
    }
    expect(run(false)).toEqual([])
    expect(run(true)).toEqual([clam.id])
    expect(run(true)).toEqual([])
    expect(world.clamsTaken.has(clam.id)).toBe(true)
  })
})
