import { describe, expect, it } from 'vitest'
import { biomeAt, BIOME_NAMES, seabedY, waterBiomeAt, type Biome } from '../terrain'

describe('生態域', () => {
  it('出生點附近是一整片珊瑚礁', () => {
    for (let x = -400; x <= 400; x += 20) expect(biomeAt(x)).toBe('reef')
  })

  it('走遠一點每個海床生態域都找得到', () => {
    const seen = new Set<Biome>()
    for (let x = -20000; x <= 20000; x += 10) seen.add(biomeAt(x))
    const floor: Biome[] = [
      'mangrove',
      'wreck',
      'coldcoral',
      'seep',
      'vents',
      'kelp',
      'ice',
      'hadal',
    ]
    for (const b of floor) expect([...seen].map((x) => BIOME_NAMES[x])).toContain(BIOME_NAMES[b])
  })

  it('深海上方的表層是外洋或馬尾藻海，深處看海床', () => {
    const seen = new Set<Biome>()
    for (let x = -20000; x <= 20000; x += 50) {
      if (-seabedY(x) < 1000 || biomeAt(x) === 'ice') continue
      seen.add(waterBiomeAt(x, 30))
      expect(waterBiomeAt(x, 900)).toBe(biomeAt(x))
    }
    expect([...seen].sort()).toEqual(['ocean', 'sargassum'])
  })

  it('紅樹林是十幾公尺深的淺灘', () => {
    const depths: number[] = []
    for (let x = -20000; x <= 20000; x += 25)
      if (biomeAt(x) === 'mangrove') depths.push(-seabedY(x))
    expect(depths.length).toBeGreaterThan(0)
    expect(Math.max(...depths)).toBeLessThan(60)
  })
})
