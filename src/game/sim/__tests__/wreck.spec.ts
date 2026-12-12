import { describe, expect, it } from 'vitest'
import {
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

const ALL = () => wrecksIn(-30000, 30000)

/** 離船尾 s 公尺處是不是在甲板開口或船頭斷口（沒有頂）。 */
function openAt(w: WreckDef, s: number): boolean {
  return s > w.x1 - w.x0 - w.breach || w.hatches.some((o) => Math.abs(s - o.s) < o.w)
}

describe('沉船', () => {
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
    for (const w of ALL()) {
      const len = w.x1 - w.x0
      const start = w.stern + 1.5
      for (let s = start + 0.25; s < len - 0.25; s += 0.5) {
        const c = column(wreckX(w, s))
        expect(c.cave).toBe(true)
        if (openAt(w, s)) {
          expect(hasRoof(c)).toBe(false)
          continue
        }
        expect(hasRoof(c)).toBe(true)
        // 甲板有厚度：船殼頂一定高過船艙頂
        expect(c.seabed).toBeGreaterThan(c.ceil + 0.5)
        const wall = w.bulkheads.find((b) => Math.abs(s - b.s) < 0.6)
        if (c.isle) {
          const lower = c.isleBottom - c.floor
          const upper = c.ceil - c.isleTop
          expect(lower).toBeGreaterThanOrEqual(wall ? 1.2 : 4)
          expect(upper).toBeGreaterThanOrEqual(wall ? 1.2 : 3)
        } else expect(c.ceil - c.floor).toBeGreaterThan(wall ? 1.2 : 4)
      }
      // 船尾是實心的
      expect(column(wreckX(w, w.stern * 0.5)).cave).toBe(false)
    }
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

  it('大魚被第一道艙門擋住', () => {
    for (const w of [freighter, galleon]) {
      const first = Math.max(...w.bulkheads.map((b) => b.s))
      const low = w.bulkheads.find((b) => b.s === first)!.low
      // 門的高度要至少是體長的 0.55 倍才擠得過去
      expect(swim(w, (low / 0.55) * 1.2, 40)).toBeGreaterThan(first)
    }
  })
})
