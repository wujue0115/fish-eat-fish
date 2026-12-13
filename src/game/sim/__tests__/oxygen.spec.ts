import { describe, expect, it } from 'vitest'
import { HYPOXIA_KILLER, oxygenRate, springsIn } from '../oxygen'
import { caveDarkness, column, hasRoof, inCave, setMapSeed, wreckAt } from '../terrain'
import { World } from '../world'

/** 找一個洞窟深處、沒有湧流口在旁邊的點。 */
function deepCaveSpot(): { x: number; y: number } {
  for (let x = 2000; x < 200000; x += 7) {
    if (caveDarkness(x) < 0.99 || wreckAt(x)) continue
    const c = column(x)
    if (!c.cave || !hasRoof(c) || c.isle || c.ceil - c.floor < 4) continue
    const y = (c.ceil + c.floor) / 2
    if (!inCave(x, y) || springsIn(x - 20, x + 20).length) continue
    return { x, y }
  }
  throw new Error('找不到洞窟深處')
}

describe('洞窟深處的氧氣', () => {
  it('洞外會補氧，洞窟深處會用掉', () => {
    setMapSeed(5)
    const { x, y } = deepCaveSpot()
    expect(oxygenRate(x, y)).toBeLessThan(0)
    expect(oxygenRate(0, -5)).toBeGreaterThan(0)
  })

  it('湧流口都在洞窟黑暗的那一段、洞底附近', () => {
    setMapSeed(5)
    const all = springsIn(-60000, 60000)
    expect(all.length).toBeGreaterThan(10)
    for (const s of all) {
      expect(caveDarkness(s.x, s.y)).toBeGreaterThanOrEqual(0.4)
      expect(inCave(s.x, s.y + 0.5)).toBe(true)
    }
  })

  it('氧氣用完開始扣血，扣光就是缺氧而死；碰到湧流口補滿', () => {
    const world = new World(5, { targetPopulation: 0, targetItems: 0 })
    const { x, y } = deepCaveSpot()
    const p = world.addPlayer('p1')
    const died: number[] = []
    for (let i = 0; i < 60 * 200 && !died.length; i++) {
      p.x = p.px = x
      p.y = p.py = y
      p.shield = 0
      for (const ev of world.step(1 / 60)) if (ev.type === 'playerDied') died.push(ev.killerSpecies)
    }
    expect(died).toEqual([HYPOXIA_KILLER])

    const w2 = new World(5, { targetPopulation: 0, targetItems: 0 })
    const s = springsIn(-60000, 60000)[0]!
    const q = w2.addPlayer('p1')
    q.oxygen = 0.1
    q.x = q.px = s.x
    q.y = q.py = s.y + 1
    w2.step(1 / 60)
    expect(q.oxygen).toBe(1)
  })
})
