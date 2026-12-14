import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GeoRock } from '../../render/geoRock'
import { geoOutcropsIn, rockSdf, systemAt, systemsIn, type CaveSystem } from '../geo'
import { hoardsIn } from '../hoards'
import { mulberry32 } from '../math'
import { springsIn } from '../oxygen'
import { relicsIn } from '../relics'
import { caveBiomeAt, caveDarkness, inCave, setMapSeed, waterSpan } from '../terrain'
import { SPECIES } from '../species'
import { World, type PlayerInput, type WorldEvent } from '../world'

/** 離出生點最近的洞窟系統。 */
function firstSystem(): CaveSystem {
  return systemsIn(-40000, 40000).sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[0]!
}

/** 不在任何洞窟裡、只在通道裡的幾個點。 */
function tunnelSpots(sys: CaveSystem, n: number): { x: number; y: number }[] {
  const rooms = sys.nodes.filter((r) => r.room)
  const out: { x: number; y: number }[] = []
  for (let i = 0; i < sys.segs.length && out.length < n; i += 17) {
    const s = sys.segs[i]!
    const far = rooms.every(
      (r) => ((s.ax - r.x) / (r.room!.rx + 30)) ** 2 + ((s.ay - r.y) / (r.room!.ry + 30)) ** 2 > 1,
    )
    // 洞口的豎井本來就通到海面，不算
    const door = sys.nodes.some((e) => e.kind === 'entrance' && Math.hypot(s.ax - e.x, s.ay - e.y) < 70)
    if (far && !door && rockSdf(s.ax, s.ay) > 1.5) out.push({ x: s.ax, y: s.ay })
  }
  return out
}

describe('新洞窟可以游', () => {
  it('通道裡的水域上下緣貼著岩壁，算是在洞窟裡', () => {
    setMapSeed(0)
    const sys = firstSystem()
    const spots = tunnelSpots(sys, 12)
    expect(spots.length).toBeGreaterThan(5)
    const span: [number, number] = [0, 0]
    for (const { x, y } of spots) {
      const [lo, hi] = waterSpan(x, y, span)
      expect(lo).toBeLessThan(y)
      expect(hi).toBeGreaterThan(y)
      // 通道不會通到海面：有岩頂
      expect(hi).toBeLessThan(0)
      // 上下緣外面一點就是岩石、裡面一點是水
      expect(rockSdf(x, lo - 0.15)).toBeLessThan(0.05)
      expect(rockSdf(x, hi + 0.15)).toBeLessThan(0.05)
      expect(rockSdf(x, lo + 0.15)).toBeGreaterThan(-0.05)
      expect(inCave(x, y)).toBe(true)
      expect(caveBiomeAt(x, y)).toBeTruthy()
    }
  })

  it('凸起的岩體擋住魚：岩體上方的水從岩體頂上開始', () => {
    setMapSeed(0)
    const o = geoOutcropsIn(300, 20000).find((o) => o.kind === 'bommie' || o.kind === 'knoll')!
    const span: [number, number] = [0, 0]
    const [lo] = waterSpan(o.x, o.top + 2, span)
    expect(lo).toBeGreaterThan(o.base + (o.top - o.base) * 0.4)
  })

  it('魚在通道裡亂游一陣子，不會穿進岩石', () => {
    setMapSeed(0)
    const world = new World(0, { targetPopulation: 0, targetItems: 0 })
    const sys = firstSystem()
    const start = tunnelSpots(sys, 1)[0]!
    const p = world.addPlayer('p1')
    p.x = p.px = start.x
    p.y = p.py = start.y
    p.shield = 9999
    const rng = mulberry32(7)
    const input: PlayerInput = { x: 1, y: 0, boost: false }
    const inputs = new Map([['p1', input]])
    let worst = Infinity
    for (let i = 0; i < 60 * 40; i++) {
      if (i % 45 === 0) {
        const a = rng() * Math.PI * 2
        input.x = Math.cos(a)
        input.y = Math.sin(a)
        input.boost = rng() < 0.3
      }
      p.oxygen = 1
      world.step(1 / 60, inputs)
      worst = Math.min(worst, rockSdf(p.x, p.y))
    }
    // 魚的中心最多貼著岩壁（距離場的雜訊讓邊界有幾公分的誤差）
    expect(worst).toBeGreaterThan(-0.2)
    expect(Math.hypot(p.x - start.x, p.y - start.y)).toBeGreaterThan(3)
  })

  it('系統裡有湧流口可以補氧氣，最深處藏著寶藏', () => {
    setMapSeed(0)
    let hoards = 0
    for (const sys of systemsIn(-40000, 40000)) {
      const springs = springsIn(sys.x0, sys.x1).filter((s) => s.id >= 1_000_000)
      // 系統又深又長：湧流口夠多，而且都在黑暗的洞底
      expect(springs.length).toBeGreaterThan(10)
      for (const s of springs.slice(0, 20)) {
        expect(inCave(s.x, s.y)).toBe(true)
        expect(caveDarkness(s.x, s.y)).toBeGreaterThanOrEqual(0.4)
        const [lo] = waterSpan(s.x, s.y, [0, 0])
        expect(s.y - lo).toBeLessThan(1)
      }
      hoards += hoardsIn(sys.x0, sys.x1).filter((h) => h.id >= 1_000_000).length
    }
    expect(hoards).toBeGreaterThan(0)
  })

  it('很深的大洞室裡，洞淵之主會先有預兆，再從黑暗裡游出來', () => {
    setMapSeed(0)
    const hall = systemsIn(-40000, 40000)
      .flatMap((s) => s.nodes)
      .find(
        (n) =>
          n.room &&
          n.y < -500 &&
          ['undersea', 'cavern'].includes(caveBiomeAt(n.x, n.y) ?? '') &&
          n.room.ry > 90,
      )!
    expect(hall).toBeDefined()
    const world = new World(4, { targetPopulation: 0, targetItems: 0 })
    const p = world.addPlayer('p1')
    const input = new Map([['p1', { x: 0, y: 0, boost: false }]])
    const ev: WorldEvent[] = []
    for (let i = 0; i < 60 * 900 && !ev.some((e) => e.type === 'legend'); i++) {
      p.x = p.px = hall.x
      p.y = p.py = hall.y
      p.size = 3.2
      p.shield = 999
      p.oxygen = 1
      ev.push(...world.step(1 / 60, input))
    }
    const legend = ev.find((e) => e.type === 'legend')
    expect(ev.some((e) => e.type === 'omen' && e.legend !== undefined)).toBe(true)
    expect(legend && legend.type === 'legend' && SPECIES[legend.species]?.key).toBe(
      'legend-cave-wyrm',
    )
  })

  it('洞窟系統半路上的洞窟裡立著石碑，在洞底', () => {
    setMapSeed(0)
    const relics = relicsIn(-40000, 40000).filter((r) => r.id >= 3_000_000)
    expect(relics.length).toBeGreaterThan(3)
    for (const r of relics) {
      expect(r.site).toBe('caves')
      const [lo, hi] = waterSpan(r.x, r.y, [0, 0])
      expect(r.y - lo).toBeCloseTo(1.2, 1)
      expect(hi).toBeLessThan(0)
    }
  })

  it('畫成整片實心岩石的那幾塊，裡面真的沒有水（不會蓋住通道和魚）', () => {
    setMapSeed(0)
    const sys = firstSystem()
    const rock = new GeoRock(new THREE.Scene()) as unknown as {
      buildGeometry(x0: number, y0: number): THREE.BufferGeometry | null
    }
    let slabs = 0
    for (let i = 0; i < 400; i++) {
      const x0 = Math.floor((sys.x0 + ((i * 97) % (sys.x1 - sys.x0))) / 48) * 48
      const y0 = Math.floor((sys.y0 + ((i * 53) % (sys.y1 - sys.y0))) / 48) * 48
      const g = rock.buildGeometry(x0, y0)
      if (!g || g.getAttribute('position').count !== 6) continue
      slabs++
      for (let x = x0; x <= x0 + 48; x += 2)
        for (let y = y0; y <= y0 + 48; y += 2) expect(rockSdf(x, y)).toBeLessThan(0)
    }
    expect(slabs).toBeGreaterThan(10)
  })
})

describe('卡住的玩家會被救出來', () => {
  it('存檔的位置落進岩體裡：一兩秒後搬到最近的水裡，而且游得動', () => {
    setMapSeed(0)
    const o = geoOutcropsIn(-20000, 20000).find((o) => o.top - o.base > 6 && !systemAt(o.x))!
    const y = (o.base + o.top) / 2
    expect(rockSdf(o.x, y)).toBeLessThan(0)
    const w = new World(1, { targetPopulation: 0, targetItems: 0 })
    const p = w.addPlayer('p', { x: o.x, y })
    p.x = p.px = o.x
    p.y = p.py = y
    p.size = 1.2
    p.shield = 99
    for (let i = 0; i < 150; i++) w.step(1 / 60)
    expect(rockSdf(p.x, p.y)).toBeGreaterThan(0)
    expect(Math.hypot(p.x - o.x, p.y - y)).toBeLessThan(40)
  })

  it('只是頂著岩壁游不會被搬走', () => {
    setMapSeed(0)
    const o = geoOutcropsIn(-20000, 20000).find((o) => o.top - o.base > 6 && !systemAt(o.x))!
    const w = new World(1, { targetPopulation: 0, targetItems: 0 })
    const x = o.x0 - 5
    const p = w.addPlayer('p', { x, y: -5 })
    p.x = p.px = x
    p.y = p.py = waterSpan(x, -5, [0, 0])[0] + 1
    p.shield = 99
    const input = new Map([['p', { x: 1, y: 0, boost: false }]])
    let jumps = 0
    for (let i = 0; i < 300; i++) {
      const bx = p.x
      w.step(1 / 60, input)
      if (Math.abs(p.x - bx) > 2) jumps++
    }
    expect(jumps).toBe(0)
  })

  it('夾在岩石和海面之間：亂推方向會扭動，自己游出來（不是傳送）', () => {
    setMapSeed(0)
    const w = new World(3, { targetPopulation: 0, targetItems: 0 })
    const p = w.addPlayer('p', { x: 0, y: -8 })
    p.shield = 99
    // 找一處岩頂離海面很近的地方，放一條大到塞不進那條縫的魚
    let spot: { x: number; y: number; size: number } | null = null
    for (const o of geoOutcropsIn(-40000, 40000)) {
      if (o.top < -16 || systemAt(o.x)) continue
      for (let size = 3; size <= 40 && !spot; size += 1) {
        // 貼著岩頂（離岩頂的距離和碰撞時一樣，不會一開始就被推開）
        const y = waterSpan(o.x, o.top + 0.5, [0, 0])[0] + size * 0.25
        if (w['fits'](size, o.x, y) === 0 && w['fits'](size * 0.5, o.x, y) !== 0)
          spot = { x: o.x, y, size }
      }
      if (spot) break
    }
    expect(spot).not.toBeNull()
    p.x = p.px = spot!.x
    p.y = p.py = spot!.y
    p.size = spot!.size
    const dirs = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ]
    let free = false
    let jump = 0
    for (let i = 0; i < 1800 && !free; i++) {
      const bx = p.x
      const by = p.y
      w.step(1 / 60, new Map([['p', { ...dirs[Math.floor(i / 8) % 4]!, boost: false }]]))
      jump = Math.max(jump, Math.hypot(p.x - bx, p.y - by))
      free = w['fits'](p.size, p.x, p.y) !== 0 && !w['trapped'](p.size, p.x, p.y)
    }
    expect(free).toBe(true)
    expect(jump).toBeLessThan(1.5)
  })

  it('只往一個方向頂著牆不算卡住，不會扭過牆', () => {
    setMapSeed(0)
    const w = new World(3, { targetPopulation: 0, targetItems: 0 })
    const p = w.addPlayer('p', { x: 0, y: -8 })
    p.x = p.px = 0
    p.y = p.py = -8
    p.size = 1
    p.shield = 99
    const integrate = w['integrate'].bind(w)
    w['integrate'] = (f: typeof p, dt: number, ev: WorldEvent[]) => {
      if (f !== p) integrate(f, dt, ev)
      else f.vx = f.vy = 0
    }
    for (let i = 0; i < 600; i++) w.step(1 / 60, new Map([['p', { x: 1, y: 0, boost: false }]]))
    expect(p.squeeze ?? 0).toBe(0)
    expect(Math.hypot(p.x, p.y + 8)).toBeLessThan(0.1)
  })
})
