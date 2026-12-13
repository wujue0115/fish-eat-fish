import * as THREE from 'three'
import { geoCaveBiome, geoOutcropsIn, rockField, systemsIn } from '../sim/geo'
import { smoothstep, valueNoise2 } from '../sim/math'
import { bareSeabedY, CAVE_ROOF_FRONT_Z, GEO_BACK_Z, isIcy, type CaveBiome } from '../sim/terrain'
import { softGradient } from './style'

/**
 * 新一代地形（凸起的岩體、洞窟網路）的岩石剖面。
 *
 * 地形是一個 2D 的距離場，所以畫法是「剖面」：遊玩平面前方一點（FRONT）是一片面向鏡頭的岩面，
 * 只蓋住岩石的部分；岩石的輪廓往後擠出成岩壁，一路到 BACK；洞窟裡的水後面是 BACK 上的背壁。
 * 鏡頭在地面上時，海床的網格擋在剖面前面，只有洞口的地方凹下去露出來；鏡頭跟著魚鑽到地底下時，
 * 海床的網格從底下看是背面（不畫），看到的就是剖面。
 *
 * 剖面切成一塊塊 TILE × TILE 公尺，用 marching squares 從距離場取出輪廓。
 * 只生成畫面附近的幾塊，每幀最多生成 BUDGET 塊，手機才不會卡。
 */
const TILE = 48
/** 取樣間距（公尺）。通道半徑最小約 4 m，1 m 一格就夠細。 */
const CELL = 1
const N = TILE / CELL
const FRONT = CAVE_ROOF_FRONT_Z
const BACK = GEO_BACK_Z
/** 剖面上緣比海床低這麼多，藏在海床的網格底下。 */
const LOWER = 0.6
/** 中心離岩壁超過這麼遠（公尺），整塊就一定全是岩石或全是水（半對角線約 34 m，再留一點雜訊的餘裕）。 */
const SURE = 42
/** 整排合併最多幾格：太長的話岩石顏色的雜訊會被拉成一條條橫紋。 */
const RUN = 4
/** 每幀最多生成幾塊（腳下那塊不算）。 */
const BUDGET = 1
/** 最多留著幾塊（離得遠的先丟）。 */
const KEEP = 90

const ROCKS: Readonly<Record<string, readonly [THREE.Color, THREE.Color]>> = {
  cave: [new THREE.Color(0x2e2a2c), new THREE.Color(0x5a5250)],
  cavern: [new THREE.Color(0x2a2628), new THREE.Color(0x4e4644)],
  crystal: [new THREE.Color(0x2a2236), new THREE.Color(0x5a4a78)],
  undersea: [new THREE.Color(0x1c2a32), new THREE.Color(0x3c5260)],
  icecave: [new THREE.Color(0x4f8fb4), new THREE.Color(0xc8ecff)],
  outcrop: [new THREE.Color(0x6a6258), new THREE.Color(0x968a7a)],
}
const DEEP_ROCK = new THREE.Color(0x24222e)

interface Tile {
  mesh: THREE.Mesh | null
  /** 上次在畫面附近的時間（幀數），丟掉太舊的。 */
  seen: number
}

type Kind = 'empty' | 'mixed'

export class GeoRock {
  private readonly tiles = new Map<string, Tile>()
  private readonly mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
  })
  private frame = 0
  // 取樣用的暫存
  private readonly rock = new Float32Array((N + 1) * (N + 1))
  private readonly base = new Float32Array((N + 1) * (N + 1))

  constructor(private readonly scene: THREE.Scene) {}

  /** 丟掉所有已生成的塊（換了地圖）。 */
  reset(): void {
    for (const t of this.tiles.values()) this.dispose(t)
    this.tiles.clear()
  }

  /** 生成畫面附近缺少的塊、丟掉太舊的。 */
  update(
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    focusX: number,
    focusY: number,
  ): void {
    this.frame++
    const mx = halfW * 1.4 + 8
    const my = halfH * 1.4 + 8
    const i0 = Math.floor((cx - mx) / TILE)
    const i1 = Math.floor((cx + mx) / TILE)
    const j0 = Math.floor((cy - my) / TILE)
    const j1 = Math.floor(Math.min(0, cy + my) / TILE)
    const want: [number, number, number][] = []
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = `${i},${j}`
        const t = this.tiles.get(key)
        if (t) {
          t.seen = this.frame
          continue
        }
        const d = Math.hypot((i + 0.5) * TILE - focusX, (j + 0.5) * TILE - focusY)
        want.push([i, j, d])
      }
    }
    want.sort((a, b) => a[2] - b[2])
    let built = 0
    for (const [i, j, d] of want) {
      // 腳下那塊一定立刻生成；其他每幀最多 BUDGET 塊
      if (built >= BUDGET && d > TILE) break
      this.build(i, j)
      built++
    }
    if (this.tiles.size > KEEP) {
      const old = [...this.tiles].sort((a, b) => a[1].seen - b[1].seen)
      for (const [k, t] of old.slice(0, this.tiles.size - KEEP)) {
        if (t.seen === this.frame) break
        this.dispose(t)
        this.tiles.delete(k)
      }
    }
  }

  private dispose(t: Tile): void {
    if (!t.mesh) return
    this.scene.remove(t.mesh)
    t.mesh.geometry.dispose()
  }

  private build(i: number, j: number): void {
    const geo = this.buildGeometry(i * TILE, j * TILE)
    let mesh: THREE.Mesh | null = null
    if (geo) {
      mesh = new THREE.Mesh(geo, this.mat)
      mesh.frustumCulled = false
      this.scene.add(mesh)
    }
    this.tiles.set(`${i},${j}`, { mesh, seen: this.frame })
  }

  /** 這一塊有沒有新地形：在洞窟系統的範圍裡，或碰到凸起的岩體。 */
  private relevant(x0: number, y0: number): Kind {
    const x1 = x0 + TILE
    const y1 = y0 + TILE
    for (const s of systemsIn(x0, x1)) {
      if (s.x1 < x0 || s.x0 > x1) continue
      // 系統範圍裡：地面以下全部要畫（整片岩石也要畫出剖面）
      return 'mixed'
    }
    for (const o of geoOutcropsIn(x0 - 2, x1 + 2)) {
      if (o.x1 < x0 - 2 || o.x0 > x1 + 2 || o.y1 < y0 - 2 || o.y0 > y1 + 2) continue
      return 'mixed'
    }
    return 'empty'
  }

  /** 整塊一片平的長方形（實心岩石的正面，或洞窟裡整片水後面的背壁）。 */
  private slab(x0: number, y0: number, z: number, shade: number): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    const c = new THREE.Color()
    const [dark, light] = ROCKS.cave!
    for (const [x, y] of [
      [0, 0],
      [TILE, 0],
      [TILE, TILE],
      [0, 0],
      [TILE, TILE],
      [0, TILE],
    ] as const) {
      const px = x0 + x
      const py = y0 + y
      pos.push(px, py, z)
      c.lerpColors(dark, light, 0.5 + valueNoise2(px * 0.15, py * 0.2, 941) * 0.5)
      c.lerp(DEEP_ROCK, smoothstep(40, 600, bareSeabedY(px) - py) * 0.5).multiplyScalar(shade)
      col.push(c.r, c.g, c.b)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        Array.from({ length: 18 }, (_, i) => (i % 3 === 2 ? 1 : 0)),
        3,
      ),
    )
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return g
  }

  private buildGeometry(x0: number, y0: number): THREE.BufferGeometry | null {
    if (this.relevant(x0, y0) === 'empty') return null
    // 整塊都在地面以上很高的地方：沒有東西
    let ground = -Infinity
    for (let k = 0; k <= 4; k++) ground = Math.max(ground, bareSeabedY(x0 + (k * TILE) / 4))
    const outs = geoOutcropsIn(x0 - 2, x0 + TILE + 2)
    let top = ground
    for (const o of outs) top = Math.max(top, o.y1)
    if (y0 > top + 4) return null

    // 離中心最遠的角大約 34 m：中心離岩壁比這還遠，整塊不是實心的岩石就是整片水，不用逐點取樣
    const mid = rockField(x0 + TILE / 2, y0 + TILE / 2, LOWER)
    if (mid.rock < -SURE) return this.slab(x0, y0, FRONT, 1)
    if (mid.rock > SURE) return mid.base < -SURE ? this.slab(x0, y0, BACK, 0.45) : null

    const W = N + 1
    const rock = this.rock
    const base = this.base
    let anyRock = false
    let anyWater = false
    for (let b = 0; b <= N; b++) {
      for (let a = 0; a <= N; a++) {
        const f = rockField(x0 + a * CELL, y0 + b * CELL, LOWER)
        rock[b * W + a] = f.rock
        base[b * W + a] = f.base
        if (f.rock < 0) anyRock = true
        else anyWater = true
      }
    }
    if (!anyRock && !anyWater) return null

    const pos: number[] = []
    const nor: number[] = []
    const col: number[] = []
    const c = new THREE.Color()
    const themeOf = (x: number, y: number): readonly [THREE.Color, THREE.Color] => {
      if (outs.some((o) => x >= o.x0 && x <= o.x1 && y >= o.y0 - 4)) return ROCKS.outcrop!
      const biome: CaveBiome = geoCaveBiome(x, y)
      return ROCKS[biome] ?? (isIcy(x) ? ROCKS.icecave! : ROCKS.cave!)
    }
    const tint = (x: number, y: number, z: number, shade: number): THREE.Color => {
      const [dark, light] = themeOf(x, y)
      const n =
        valueNoise2(x * 0.15 + z * 0.1, y * 0.2, 941) * 0.5 +
        valueNoise2(x * 0.6, y * 0.7 + z * 0.3, 942) * 0.25
      c.lerpColors(dark, light, 0.5 + n)
      // 地底越深越暗（冰洞例外）
      if (dark !== ROCKS.icecave![0])
        c.lerp(DEEP_ROCK, smoothstep(40, 600, bareSeabedY(x) - y) * 0.5)
      return c.multiplyScalar(shade)
    }
    const vert = (
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
      s: number,
    ) => {
      pos.push(x, y, z)
      nor.push(nx, ny, nz)
      tint(x, y, z, s)
      col.push(c.r, c.g, c.b)
    }
    /** 一個三角形，繞向讓它朝向 (nx, ny, nz)。 */
    const tri = (
      p: readonly [number, number, number][],
      nx: number,
      ny: number,
      nz: number,
      s: number,
    ) => {
      const [a, b, d] = p as [
        [number, number, number],
        [number, number, number],
        [number, number, number],
      ]
      const ux = b[0] - a[0]
      const uy = b[1] - a[1]
      const uz = b[2] - a[2]
      const vx = d[0] - a[0]
      const vy = d[1] - a[1]
      const vz = d[2] - a[2]
      const cx = uy * vz - uz * vy
      const cy = uz * vx - ux * vz
      const cz = ux * vy - uy * vx
      const order = cx * nx + cy * ny + cz * nz >= 0 ? [a, b, d] : [a, d, b]
      for (const q of order) vert(q[0], q[1], q[2], nx, ny, nz, s)
    }

    const X = (a: number) => x0 + a * CELL
    const Y = (b: number) => y0 + b * CELL
    /** 邊上的交點：v0、v1 一正一負，線性內插到 0。 */
    const cut = (p0: number, p1: number, v0: number, v1: number) =>
      p0 + ((p1 - p0) * v0) / (v0 - v1)

    /**
     * 一格裡距離場為負的那塊多邊形（沿著格子四邊走，負的角和邊上的交點依序排起來），
     * 畫在 z 上、面向鏡頭；回傳輪廓和格子邊的交點（兩兩一組是一段輪廓）。
     */
    const fill = (
      x: number,
      y: number,
      v00: number,
      v10: number,
      v01: number,
      v11: number,
      z: number,
      shade: number,
    ): [number, number][] => {
      const corners: [number, number, number][] = [
        [x, y, v00],
        [x + CELL, y, v10],
        [x + CELL, y + CELL, v11],
        [x, y + CELL, v01],
      ]
      const poly: [number, number][] = []
      const cuts: [number, number][] = []
      for (let k = 0; k < 4; k++) {
        const p = corners[k]!
        const q = corners[(k + 1) % 4]!
        if (p[2] < 0) poly.push([p[0], p[1]])
        if (p[2] < 0 !== q[2] < 0) {
          const e: [number, number] = [cut(p[0], q[0], p[2], q[2]), cut(p[1], q[1], p[2], q[2])]
          poly.push(e)
          cuts.push(e)
        }
      }
      for (let k = 1; k + 1 < poly.length; k++) {
        const p0 = poly[0]!
        const p1 = poly[k]!
        const p2 = poly[k + 1]!
        tri(
          [
            [p0[0], p0[1], z],
            [p1[0], p1[1], z],
            [p2[0], p2[1], z],
          ],
          0,
          0,
          1,
          shade,
        )
      }
      return cuts
    }

    for (let b = 0; b < N; b++) {
      // 整排都是岩石的格子合併成一個長方形，面數少很多
      let run = -1
      const flush = (end: number) => {
        if (run < 0) return
        const ax = X(run)
        const bx = X(end)
        const ya = Y(b)
        const yb = Y(b + 1)
        tri(
          [
            [ax, ya, FRONT],
            [bx, ya, FRONT],
            [bx, yb, FRONT],
          ],
          0,
          0,
          1,
          1,
        )
        tri(
          [
            [ax, ya, FRONT],
            [bx, yb, FRONT],
            [ax, yb, FRONT],
          ],
          0,
          0,
          1,
          1,
        )
        run = -1
      }
      // 背壁也一樣整排合併
      let back = -1
      const flushBack = (end: number) => {
        if (back < 0) return
        const ax = X(back)
        const bx = X(end)
        const ya = Y(b)
        const yb = Y(b + 1)
        tri(
          [
            [ax, ya, BACK],
            [bx, ya, BACK],
            [bx, yb, BACK],
          ],
          0,
          0,
          1,
          0.45,
        )
        tri(
          [
            [ax, ya, BACK],
            [bx, yb, BACK],
            [ax, yb, BACK],
          ],
          0,
          0,
          1,
          0.45,
        )
        back = -1
      }
      for (let a = 0; a < N; a++) {
        const v00 = rock[b * W + a]!
        const v10 = rock[b * W + a + 1]!
        const v01 = rock[(b + 1) * W + a]!
        const v11 = rock[(b + 1) * W + a + 1]!
        const solid = v00 < 0 && v10 < 0 && v01 < 0 && v11 < 0
        if (solid) {
          flushBack(a)
          if (run >= 0 && a - run >= RUN) flush(a)
          if (run < 0) run = a
          continue
        }
        flush(a)
        const x = X(a)
        const y = Y(b)
        // 洞窟裡的水：後面是背壁（還沒挖洞窟以前是岩石的地方）。整格都在地面以下的合併成一排，
        // 地表輪廓上的那格照輪廓切，背壁的上緣才會順著地面，不會一階一階的
        const b00 = base[b * W + a]!
        const b10 = base[b * W + a + 1]!
        const b01 = base[(b + 1) * W + a]!
        const b11 = base[(b + 1) * W + a + 1]!
        if (b00 < 0 && b10 < 0 && b01 < 0 && b11 < 0) {
          if (back >= 0 && a - back >= RUN) flushBack(a)
          if (back < 0) back = a
        } else {
          flushBack(a)
          if (b00 < 0 || b10 < 0 || b01 < 0 || b11 < 0) fill(x, y, b00, b10, b01, b11, BACK, 0.45)
        }
        if (v00 >= 0 && v10 >= 0 && v01 >= 0 && v11 >= 0) continue
        const cuts = fill(x, y, v00, v10, v01, v11, FRONT, 1)
        // 輪廓往後擠出成岩壁：法向量是距離場的梯度（朝水那一側）
        let gx = (v10 - v00 + v11 - v01) / 2
        let gy = (v01 - v00 + v11 - v10) / 2
        const gl = Math.hypot(gx, gy) || 1
        gx /= gl
        gy /= gl
        for (let k = 0; k + 1 < cuts.length; k += 2) {
          const p = cuts[k]!
          const q = cuts[k + 1]!
          // 朝上的地板亮一點、朝下的洞頂暗一點
          const s = 0.7 + gy * 0.2
          tri(
            [
              [p[0], p[1], FRONT],
              [q[0], q[1], FRONT],
              [q[0], q[1], BACK],
            ],
            gx,
            gy,
            0,
            s,
          )
          tri(
            [
              [p[0], p[1], FRONT],
              [q[0], q[1], BACK],
              [p[0], p[1], BACK],
            ],
            gx,
            gy,
            0,
            s,
          )
        }
      }
      flush(N)
      flushBack(N)
    }
    if (!pos.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return g
  }
}
