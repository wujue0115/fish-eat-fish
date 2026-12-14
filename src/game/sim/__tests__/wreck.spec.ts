import { describe, expect, it } from 'vitest'
import {
  backdropFloorY,
  caveThemeAt,
  column,
  hasRoof,
  seabedY,
  setMapSeed,
  wreckAt,
  wrecksIn,
  wreckS,
  wreckX,
  type WreckDef,
} from '../terrain'
import { World } from '../world'
import { SPECIES } from '../species'
import { inCave, wreckChest } from '../terrain'

const ALL = () => wrecksIn(-80000, 80000)

/** 離船尾 s 公尺處是不是在甲板開口或船頭斷口（沒有頂）。 */
function openAt(w: WreckDef, s: number): boolean {
  return s > w.x1 - w.x0 - w.breach || w.hatches.some((o) => Math.abs(s - o.s) < o.w)
}

describe('沉船', () => {
  it('每艘船都有下通貨艙的入口，海床不會升到甲板或與底板重疊', () => {
    for (const seed of [0, 1, 2, 42, 12345, 987654]) {
      setMapSeed(seed)
      for (const w of ALL()) {
        expect(w.hatches.length).toBeGreaterThanOrEqual(w.kind === 'freighter' ? 2 : 1)
        for (const hatch of w.hatches) {
          for (const offset of [-0.95, 0, 0.95]) {
            const x = wreckX(w, hatch.s + offset * hatch.w)
            const c = column(x)
            expect(hasRoof(c) || c.isle).toBe(false)
            expect(backdropFloorY(x, -6)).toBeLessThan(c.floor - 0.1)
          }
        }
        const x = wreckX(w, w.stern + 1)
        expect(backdropFloorY(x, -10)).toBeLessThan(seabedY(x))
      }
    }
    setMapSeed(0)
  })

  it('只在 60 公尺以深的海底，貨輪和古帆船都找得到', () => {
    const kinds = new Set<string>()
    for (const seed of [0, 1, 2]) {
      setMapSeed(seed)
      const ws = ALL()
      expect(ws.length).toBeGreaterThan(5)
      for (const w of ws) {
        kinds.add(w.kind)
        expect(-Math.max(w.k0, w.k1) - 1).toBeGreaterThanOrEqual(60)
      }
    }
    setMapSeed(0)
    expect([...kinds].sort()).toEqual(['freighter', 'galleon'])
  })

  it('不和洞窟重疊，船底下的海床整平成一條斜線', () => {
    for (const w of ALL()) {
      const len = w.x1 - w.x0
      for (let x = w.x0 - 30; x <= w.x1 + 30; x += 2) expect(caveThemeAt(x)).toBeNull()
      for (let x = w.x0; x <= w.x1; x += 5) {
        const line = w.k0 + ((w.k1 - w.k0) * (x - w.x0)) / len + 1
        expect(seabedY(x)).toBeCloseTo(line, 5)
      }
    }
  })

  it('船艙分上下兩層，艙壁只留貼地的門，甲板開口和船頭斷口沒有頂', () => {
    /** 不符合的地方，寫成「船的位置 / 離船尾幾公尺：哪裡不對」。 */
    const bad: string[] = []
    for (const w of ALL()) {
      const len = w.x1 - w.x0
      const start = w.stern + 1.5
      const at = (s: number, what: string) => bad.push(`${Math.round(w.x0)} / ${s}: ${what}`)
      for (let s = start + 0.25; s < len - 0.25; s += 0.5) {
        const c = column(wreckX(w, s))
        if (!c.cave) at(s, '不是船艙')
        if (openAt(w, s)) {
          if (hasRoof(c)) at(s, '開口有頂')
          continue
        }
        if (!hasRoof(c)) at(s, '沒有甲板')
        // 甲板有厚度：船殼頂一定高過船艙頂
        if (c.seabed <= c.ceil + 0.5) at(s, '甲板太薄')
        const wall = w.bulkheads.some((b) => Math.abs(s - b.s) < 0.6)
        const lower = c.isle ? c.isleBottom - c.floor : c.ceil - c.floor
        const upper = c.isle ? c.ceil - c.isleTop : Infinity
        if (lower < (wall ? 1.2 : 4)) at(s, `下層只有 ${lower.toFixed(1)} m`)
        if (upper < (wall ? 1.2 : 3)) at(s, `上層只有 ${upper.toFixed(1)} m`)
      }
      // 船尾是實心的
      if (column(wreckX(w, w.stern * 0.5)).cave) at(w.stern * 0.5, '船尾是空的')
    }
    expect(bad).toEqual([])
  })
})

describe('游進沉船', () => {
  /** 從船頭斷口貼著下層地板往船尾游，回傳最後游到離船尾多遠。 */
  function swim(w: WreckDef, size: number, seconds: number): number {
    const world = new World(3, { targetPopulation: 0, targetItems: 0 })
    const p = world.addPlayer('p1')
    p.shield = 0
    p.size = size
    const len = w.x1 - w.x0
    p.x = p.px = wreckX(w, len - w.breach * 0.5)
    p.y = p.py = column(p.x).floor + size
    const dir = w.bowRight ? -1 : 1
    for (let i = 0; i < seconds * 60; i++)
      world.step(1 / 60, new Map([['p1', { x: dir, y: -0.25, boost: false }]]))
    expect(wreckAt(p.x)?.x0).toBe(w.x0)
    return wreckS(w, p.x)
  }

  const ws = ALL()
  const freighter = ws.find((w) => w.kind === 'freighter')!
  const galleon = ws.find((w) => w.kind === 'galleon')!

  it('小魚穿過一道道艙門，一路游到船尾樓裡', () => {
    for (const w of [freighter, galleon]) expect(swim(w, 0.4, 150)).toBeLessThan(w.castle.len - 1)
  })

  it('長到快兩公尺的魚也鑽得進船尾樓拿寶箱', () => {
    for (const w of [freighter, galleon]) expect(swim(w, 3.6, 200)).toBeLessThan(w.castle.len - 1)
  })

  it('大魚被第一道艙門擋住', () => {
    for (const w of [freighter, galleon]) {
      const first = Math.max(...w.bulkheads.map((b) => b.s))
      const low = w.bulkheads.find((b) => b.s === first)!.low
      // 門的高度要至少是體長的 0.55 倍才擠得過去
      expect(swim(w, (low / 0.55) * 1.2, 40)).toBeGreaterThan(first)
    }
  })
})

describe('沉船艙的生物', () => {
  it.each([0, 1, 2, 3])('船艙裡會生成魚，而且都是住得了沉船艙的物種（第 %i 艘）', (n) => {
    const w = wrecksIn(-80000, 80000).sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[n]!
    const world = new World(5, { targetPopulation: 60, targetItems: 0 })
    const p = world.addPlayer('p1')
    p.size = 0.6
    // 玩家停在下層船艙裡（船尾樓前面的第一間），周圍的生成帶一直蓋到船艙
    const x = wreckX(w, w.castle.len + 6)
    const y = column(x).floor + 1.5
    const hold: string[] = []
    for (let i = 0; i < 60 * 60; i++) {
      p.x = p.px = x
      p.y = p.py = y
      p.shield = 1
      world.step(1 / 60)
      if (i % 60) continue
      for (const f of world.fish) {
        if (f.playerId !== null || !inCave(f.x, f.y) || !wreckAt(f.x)) continue
        hold.push(SPECIES[f.species]!.key)
      }
    }
    expect(hold.length).toBeGreaterThan(0)
    const stray = [...new Set(hold)].filter((k) => {
      const sp = SPECIES.find((s) => s.key === k)!
      return sp.biomes !== undefined && !sp.biomes.includes('wreckhold')
    })
    expect(stray).toEqual([])
  })
})

describe('沉船寶箱', () => {
  it('寶箱在船艙裡面，游到旁邊就打開，只開得了一次', () => {
    const w = wrecksIn(-80000, 80000).sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[0]!
    const c = wreckChest(w)
    expect(inCave(c.x, c.y)).toBe(true)
    expect(hasRoof(column(c.x))).toBe(true)
    const world = new World(5, { targetPopulation: 0, targetItems: 0 })
    const p = world.addPlayer('p1')
    p.size = 0.4
    const opened: number[] = []
    for (let i = 0; i < 120; i++) {
      p.x = p.px = c.x
      p.y = p.py = c.y + 0.5
      p.shield = 1
      for (const ev of world.step(1 / 60)) if (ev.type === 'chest') opened.push(ev.id)
    }
    expect(opened).toEqual([w.seed])
    expect(world.chestsTaken.has(w.seed)).toBe(true)
  })
})
