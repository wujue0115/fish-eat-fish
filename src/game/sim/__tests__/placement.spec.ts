import { it, expect, afterEach } from 'vitest'
import { clamsIn } from '../clams'
import { hoardsIn } from '../hoards'
import { vitalsIn } from '../vitals'
import { relicsIn } from '../relics'
import { springsIn } from '../oxygen'
import { waterSpan, setMapSeed } from '../terrain'
import { fitsWater, whaleLanding } from '../placement'
import { World } from '../world'
import { SPECIES } from '../species'

afterEach(() => setMapSeed(0))

it('切換地圖後，巨蚌、寶藏、永久道具、石碑和湧流口都在當前水層底部', () => {
  for (const seed of [0, 3, 2, 0]) {
    setMapSeed(seed)
    const range = [-20000, 20000] as const
    const clams = clamsIn(...range),
      hoards = hoardsIn(...range)
    const groups = [
      [clams, 0],
      [hoards, 0],
      [vitalsIn(...range), 0.9],
      [relicsIn(...range), 1.2],
      [springsIn(...range), 0.6],
    ] as const
    for (const [sites, offset] of groups) {
      for (const site of sites) {
        const floor = site.y - offset
        const [lo, hi] = waterSpan(site.x, floor + 0.5, [0, 0])
        expect(Math.abs(floor - lo)).toBeLessThan(0.16)
        expect(hi).toBeGreaterThan(floor + 0.5)
      }
    }
    for (const obj of [...clams, ...hoards]) {
      const r = 'pearls' in obj ? 1.3 : 1
      for (const dx of [-r, 0, r]) {
        const y = obj.y + obj.lift + dx * obj.slope
        const [lo, hi] = waterSpan(obj.x + dx, y + 0.5, [0, 0])
        expect(y).toBeGreaterThanOrEqual(lo - 0.02)
        expect(y + 1.5).toBeLessThan(hi)
      }
    }
  }
})
it('出生時若魚身橫跨坡面或沉入岩層就跳過', () => {
  setMapSeed(0)
  const w = new World(1, { targetPopulation: 0, targetItems: 0 })
  const i = SPECIES.findIndex((s) => s.key === 'sardine')
  const lo = waterSpan(0, -1, [0, 0])[0]
  expect(w['spawnWild'](i, 0, lo - 1, 0.3)).toBeNull()
  expect(w['spawnWild'](i, 0, -5, 0.3)).not.toBeNull()
  expect(fitsWater(8590, waterSpan(8590, 0, [0, 0])[0] + 1, 5, 0.3)).toBe(false)
})
it('不在淺灘生成鯨落', () => {
  setMapSeed(0)
  expect(whaleLanding(0)).toBeNull()
})
