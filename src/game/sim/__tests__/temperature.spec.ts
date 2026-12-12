import { describe, expect, it } from 'vitest'
import { SPECIES } from '../species'
import { TEMPS } from '../fauna/temps'
import {
  biomeAt,
  isIcy,
  setMapSeed,
  surfaceTemp,
  TROPICAL_TEMP,
  waterTemp,
  waterBiomeAt,
} from '../terrain'
import { World } from '../world'

describe('水溫', () => {
  it('temps.ts 裡的每個物種都存在', () => {
    const keys = new Set(SPECIES.map((s) => s.key))
    expect(Object.keys(TEMPS).filter((k) => !keys.has(k))).toEqual([])
  })

  it('出生的熱帶最暖、冰海最冷，越深越冷', () => {
    setMapSeed(0)
    expect(surfaceTemp(0)).toBeGreaterThan(26)
    let icy = 0
    for (let x = 3500; x < 60000 && !icy; x += 50) if (isIcy(x)) icy = x
    expect(icy).toBeGreaterThan(0)
    expect(surfaceTemp(icy)).toBeLessThan(5)
    expect(waterTemp(0, -1000)).toBeLessThan(waterTemp(0, -5))
    expect(waterTemp(0, -3000)).toBeLessThan(6)
  })

  it('珊瑚礁、紅樹林、馬尾藻只在熱帶；海藻林只在冷水', () => {
    for (const seed of [0, 1, 2]) {
      setMapSeed(seed)
      const bad: string[] = []
      for (let x = -40000; x < 40000; x += 37) {
        const t = surfaceTemp(x)
        const b = biomeAt(x)
        if ((b === 'reef' || b === 'mangrove' || b === 'wreck') && t < TROPICAL_TEMP - 0.01)
          bad.push(`${b}@${x}`)
        if (b === 'kelp' && t >= TROPICAL_TEMP) bad.push(`kelp@${x}`)
        if (waterBiomeAt(x, 5) === 'sargassum' && t < TROPICAL_TEMP - 2) bad.push(`sargassum@${x}`)
      }
      expect(bad).toEqual([])
    }
    setMapSeed(0)
  })

  it('生成的生物都住得慣那裡的水溫：熱帶沒有海豹，冷水裡沒有熱帶魚', () => {
    setMapSeed(0)
    const spots = [0, 2600, -2600, 6000, -9000]
    let icy = 0
    for (let x = 3500; x < 60000 && !icy; x += 50) if (isIcy(x)) icy = x + 200
    spots.push(icy)
    const bad: string[] = []
    for (const x of spots) {
      const w = new World(3, { targetPopulation: 23, targetItems: 0 })
      const p = w.addPlayer('p', { x, y: -10 })
      p.size = 0.8
      for (let i = 0; i < 600; i++) {
        p.x = p.px = x
        p.y = p.py = -10
        p.shield = 1
        w.step(1 / 60)
      }
      for (const f of w.fish) {
        const sp = SPECIES[f.species]!
        if (f.playerId !== null || !sp.temp) continue
        const t = surfaceTemp(f.x)
        // 邊界附近游一下會超出一點點，給 1 度的寬容
        if (t < sp.temp[0] - 1 || t > sp.temp[1] + 1) bad.push(`${sp.name}@${Math.round(t)}°C`)
      }
    }
    expect(bad).toEqual([])
  })
})
