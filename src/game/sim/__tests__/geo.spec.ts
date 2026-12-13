import { describe, expect, it } from 'vitest'
import {
  geoOutcropsIn,
  outcropInCell,
  outcropSdf,
  rockSdf,
  systemInCell,
  type CaveSystem,
} from '../geo'
import { biomeAt, seabedY, setMapSeed } from '../terrain'

/** 前幾個有洞窟系統的格子。 */
function systems(n: number): CaveSystem[] {
  const out: CaveSystem[] = []
  for (let c = 1; out.length < n && c < 200; c++)
    for (const k of [c, -c]) {
      const s = systemInCell(k)
      if (s && out.length < n) out.push(s)
    }
  return out
}

/**
 * 從 (sx, sy) 出發，1 m 一格往四周的水裡擴散（只在系統範圍內、海床上方 15 m 以下），
 * 回傳到得了的格子。
 */
function flood(sys: CaveSystem, sx: number, sy: number): Set<number> {
  const key = (i: number, j: number) => i * 100000 + j
  const doors = sys.nodes.filter((n) => n.kind === 'entrance')
  const water = new Map<number, boolean>()
  const isWater = (i: number, j: number): boolean => {
    const k = key(i, j)
    let w = water.get(k)
    if (w === undefined) {
      const x = i + 0.5
      const y = j + 0.5
      w =
        x > sys.x0 - 60 &&
        x < sys.x1 + 60 &&
        y > sys.y0 - 5 &&
        // 海床附近，或洞口附近（天窗可能開在很高的尖塔頂上）
        y < -0.5 &&
        (y < seabedY(x) + 15 || doors.some((d) => Math.hypot(d.x - x, d.y - y) < 60)) &&
        rockSdf(x, y) > 0
      water.set(k, w)
    }
    return w
  }
  const seen = new Set<number>()
  const q: [number, number][] = [[Math.floor(sx), Math.floor(sy)]]
  seen.add(key(q[0]![0], q[0]![1]))
  while (q.length) {
    const [i, j] = q.pop()!
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ni = i + di
      const nj = j + dj
      const k = key(ni, nj)
      if (seen.has(k) || !isWater(ni, nj)) continue
      seen.add(k)
      q.push([ni, nj])
    }
  }
  return seen
}

describe('地質：凸起的岩體', () => {
  it('同一張地圖一定長一樣；頂端離海面至少 3 m；出生點附近沒有', () => {
    setMapSeed(4)
    let n = 0
    for (let c = -400; c < 400; c++) {
      const o = outcropInCell(c)
      if (!o) continue
      n++
      expect(outcropInCell(c)).toBe(o)
      expect(o.top).toBeLessThanOrEqual(-3)
      expect(o.top).toBeGreaterThan(o.base)
      expect(Math.abs(o.x)).toBeGreaterThan(140)
    }
    expect(n).toBeGreaterThan(100)
    setMapSeed(0)
  })

  it('岩體真的凸出海床：上方有一段是岩石', () => {
    setMapSeed(0)
    let checked = 0
    for (let c = 2; c < 200 && checked < 20; c++) {
      const o = outcropInCell(c)
      if (!o || biomeAt(o.x) === 'bluehole') continue
      // 壓在沉船或舊式洞窟上的岩體不用（那裡照舊的地形）
      if (!geoOutcropsIn(o.x, o.x).includes(o)) continue
      checked++
      let rock = false
      for (let y = o.base + 1; y < o.top && !rock; y += 0.5)
        for (let x = o.x0; x < o.x1 && !rock; x += 0.5)
          if (y > seabedY(x) + 1 && rockSdf(x, y) < 0) rock = true
      expect(rock, `outcrop ${o.id} ${o.kind}`).toBe(true)
    }
    expect(checked).toBeGreaterThan(10)
  })
})

describe('地質：洞窟網路', () => {
  it('每個系統有 2 個以上的洞口；洞窟埋在地下，上面有岩頂', () => {
    for (const seed of [0, 1, 2]) {
      setMapSeed(seed)
      for (const s of systems(4)) {
        expect(s.nodes.filter((n) => n.kind === 'entrance').length).toBeGreaterThanOrEqual(2)
        for (const n of s.nodes) {
          if (!n.room) continue
          for (let x = n.x - n.room.rx; x <= n.x + n.room.rx; x += 4)
            expect(n.y + n.room.ry, `room ${n.id}`).toBeLessThan(seabedY(x) - 4)
        }
      }
    }
    setMapSeed(0)
  })

  it('從洞口游得到每一間洞窟、每一條死路和其他洞口（通道沒被擠斷）', { timeout: 120000 }, () => {
    for (const seed of [0, 1, 2]) {
      setMapSeed(seed)
      for (const s of systems(1)) {
        const doors = s.nodes.filter((n) => n.kind === 'entrance')
        const reach = flood(s, doors[0]!.x, doors[0]!.y)
        const reached = (x: number, y: number, r: number) => {
          for (let dx = -r; dx <= r; dx++)
            for (let dy = -r; dy <= r; dy++)
              if (reach.has(Math.floor(x + dx) * 100000 + Math.floor(y + dy))) return true
          return false
        }
        for (const n of s.nodes)
          expect(reached(n.x, n.y, 2), `seed ${seed} system ${s.id} node ${n.id} ${n.kind}`).toBe(
            true,
          )
      }
    }
    setMapSeed(0)
  })

  it('洞裡有很多岔路：通道半路分岔、洞窟之間有迴圈、出口不只一兩個', () => {
    setMapSeed(0)
    const all = systems(10)
    let forks = 0
    for (const s of all) {
      const rooms = s.nodes.filter((n) => n.kind === 'room').length
      const between = s.edges.filter(
        (e) => s.nodes[e.a]!.kind === 'room' && s.nodes[e.b]!.kind === 'room',
      ).length
      // 洞窟之間的通道比串起來所需的多：至少有一個迴圈
      expect(between, `system ${s.id}`).toBeGreaterThanOrEqual(rooms)
      expect(s.nodes.filter((n) => n.kind === 'entrance').length).toBeGreaterThanOrEqual(3)
      forks += s.nodes.filter((n) => n.kind === 'junction').length
    }
    expect(forks / all.length).toBeGreaterThan(2)
  })

  it('洞口通到外面的海水', () => {
    setMapSeed(0)
    const doors = systems(4).flatMap((s) => s.nodes.filter((n) => n.kind === 'entrance'))
    expect(doors.length).toBeGreaterThan(0)
    expect(doors.filter((n) => rockSdf(n.x, n.y) <= 0)).toEqual([])
  })

  it('岩體整個在外框裡：不會被外框切成平頂、直邊的方塊', () => {
    setMapSeed(3)
    let n = 0
    const inside: string[] = []
    for (let c = -300; c < 300; c++) {
      const o = outcropInCell(c)
      if (!o) continue
      n++
      for (let t = 0; t <= 1; t += 0.02) {
        const x = o.x0 + (o.x1 - o.x0) * t
        const y = o.y0 + (o.y1 - o.y0) * t
        // 地面以下看不到、也被海床擋住，只看地面以上那段外框
        if (outcropSdf(o, x, o.y1) <= 0) inside.push(`${o.id} top`)
        if (y > seabedY(o.x0) && outcropSdf(o, o.x0, y) <= 0) inside.push(`${o.id} left`)
        if (y > seabedY(o.x1) && outcropSdf(o, o.x1, y) <= 0) inside.push(`${o.id} right`)
      }
    }
    expect(inside).toEqual([])
    expect(n).toBeGreaterThan(50)
    setMapSeed(0)
  })
})
