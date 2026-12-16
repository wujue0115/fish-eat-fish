import { afterEach, expect, it } from 'vitest'
import { clamsIn } from '../clams'
import { patches, shelterAt } from '../habitats'
import { dome, moundIn, MOUND_CELL } from '../mounds'
import { fitsWater } from '../placement'
import { getMapSeed, rawWaterSpan, setMapSeed, waterSpan } from '../terrain'
import { World } from '../world'

const seed = getMapSeed()
afterEach(() => setMapSeed(seed))

it('實體礁丘沿輪廓阻擋生成、移動，保留海面淨空', () => {
  const span: [number, number] = [0, 0]
  let count = 0
  for (const key of [0, 773]) {
    setMapSeed(key)
    for (let i = -300; i < 300; i++) {
      const m = moundIn(i)
      if (!m) continue
      count++
      const top = m.base + m.height
      expect(top).toBeLessThanOrEqual(-6)
      expect(fitsWater(m.x, top - 0.1, 0.12, 0.06)).toBe(false)
      expect(fitsWater(m.x, top + 0.2, 0.12, 0.06)).toBe(true)
      for (let j = -8; j <= 8; j++) {
        const x = m.x + (m.radius * j) / 8
        const bed = rawWaterSpan(x, -0.1, span)[0]
        expect(waterSpan(x, -0.1, span)[0]).toBeCloseTo(
          Math.max(bed, m.base + m.height * dome(j / 8)),
        )
      }
    }
  }
  expect(count).toBeGreaterThan(0)
})

it('群落依地圖更新、避開巨蚌，遮蔽受位置與體型限制', () => {
  const kinds = new Set<string>()
  for (const key of [0, 773]) {
    setMapSeed(key)
    for (let i = -400; i < 400; i++) {
      for (const p of patches(i)) {
        kinds.add(p.kind)
        expect(Math.floor(p.x / MOUND_CELL)).toBe(i)
        const y = p.y + (p.kind === 'sargassum' ? -0.3 : 0.25)
        expect(shelterAt(p.x, y, 0.2)).toBeTruthy()
        expect(shelterAt(p.x, y, 5)).toBe('')
        expect(clamsIn(p.x - 3, p.x + 3).some((c) => Math.abs(c.y - p.y) < 3)).toBe(false)
      }
    }
  }
  expect(kinds.size).toBeGreaterThanOrEqual(5)
})
it('玩家下潛時在實體礁丘頂部停住', () => {
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  const f = w.addPlayer('p')
  for (let i = -300; i < 300; i++) {
    const m = moundIn(i)
    if (!m) continue
    f.x = m.x
    f.y = m.base + m.height + 0.1
    f.vy = -4
    w.step(1 / 30)
    expect(f.y).toBeGreaterThanOrEqual(m.base + m.height + f.size * 0.24)
    return
  }
  throw Error('No reef mound')
})
