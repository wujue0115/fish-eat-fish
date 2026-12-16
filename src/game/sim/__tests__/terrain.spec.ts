import { describe, expect, it } from 'vitest'
import {
  column,
  biomeAt,
  BIOME_NAMES,
  seabedY,
  setMapSeed,
  waterBiomeAt,
  type Biome,
} from '../terrain'

describe('生態域', () => {
  it('出生點附近是一整片珊瑚礁', () => {
    for (let x = -200; x <= 200; x += 20) expect(biomeAt(x)).toBe('reef')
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

describe('地圖種子', () => {
  it('每一局的地形都不一樣，但出生點附近一樣是淺淺的珊瑚礁', () => {
    const profile = () => {
      const out: string[] = []
      for (let x = -6000; x <= 6000; x += 150) out.push(biomeAt(x) + Math.round(seabedY(x)))
      return out.join(',')
    }
    try {
      setMapSeed(0)
      const a = profile()
      setMapSeed(12345)
      const b = profile()
      expect(b).not.toBe(a)
      for (let x = -200; x <= 200; x += 20) {
        expect(biomeAt(x)).toBe('reef')
        expect(seabedY(x)).toBeGreaterThan(-60)
      }
      // 同一個種子算出來永遠一樣（繼續存檔時回到同一張地圖）
      setMapSeed(0)
      setMapSeed(12345)
      expect(profile()).toBe(b)
    } finally {
      setMapSeed(0)
    }
  })
})

it('超深淵陡坡的洞道與外壁之間保留橫向岩層', () => {
  setMapSeed(0)
  for (const x of [15220, 15226, 15238]) {
    const { cave, floor, ceil } = column(x)
    expect(cave).toBe(true)
    expect(ceil).toBeLessThan(seabedY(x - 8))
    expect(ceil - floor).toBeGreaterThan(9)
  }
})
