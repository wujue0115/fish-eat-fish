import { describe, it, expect } from 'vitest'
import { bedRelief, caveDepth } from '../relief'
import { bareSeabedY, setMapSeed, waterSpan } from '../terrain'
import { World } from '../world'

describe('生態域地形', () => {
  it('礁脊與斷層比泥沙地起伏大，冰犁溝兩側有堆積脊', () => {
    for (const kind of ['reef', 'rocky', 'kelp'] as const)
      expect(bedRelief(kind, 0.8, 0) - bedRelief(kind, -0.8, 0)).toBeGreaterThan(2)
    for (const kind of ['sand', 'meadow', 'plain', 'whalefall'] as const)
      expect(Math.abs(bedRelief(kind, 0.8, 0) - bedRelief(kind, -0.8, 0))).toBeLessThan(2)
    expect(bedRelief('ice', 0, 0)).toBeLessThan(bedRelief('ice', 0.4, 0))
    expect(bedRelief('ice', 0.4, 0)).toBeGreaterThan(bedRelief('ice', 1, 0))
  })
  it('洞室加深不壓縮可游空間', () => {
    for (const kind of ['lava', 'ice', 'limestone', 'sea', 'glow'] as const)
      for (let i = -10; i <= 10; i++) expect(caveDepth(kind, i / 10)).toBeGreaterThanOrEqual(0)
  })
  it('各種子海溝交界連續，快取重建後同一點高度相同', () => {
    try {
      setMapSeed(0)
      const original = bareSeabedY(515)
      for (const seed of [3, 12, 911]) {
        setMapSeed(seed)
        for (let i = -45; i <= 45; i++) {
          const x = i * 2600
          expect(Math.abs(bareSeabedY(x - 0.001) - bareSeabedY(x + 0.001))).toBeLessThan(0.1)
        }
      }
      setMapSeed(0)
      expect(bareSeabedY(515)).toBe(original)
    } finally {
      setMapSeed(0)
    }
  })
  it('讀檔時將埋入新海床的玩家移回水中，正常位置保持不變', () => {
    const world = new World()
    world.addPlayer('local')
    const f = world.playerFish('local')!
    f.x = 0
    f.size = 1
    const floor = waterSpan(0, -1, [0, 0])[0]
    f.y = floor - 1
    world.fitSavedPosition(f)
    expect(f.y).toBeGreaterThan(floor)
    expect(f.py).toBe(f.y)
    f.y = -2
    world.fitSavedPosition(f)
    expect(f.y).toBe(-2)
  })
})
