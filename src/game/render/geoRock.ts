import { STONE_LAYERS } from './caveStone'
import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import {
  cavesTouch,
  geoCaveBiome,
  geoOutcropsIn,
  rockField,
  systemAt,
  systemsIn,
  type Outcrop,
} from '../sim/geo'
import { smoothstep } from '../sim/math'
import { bareSeabedY, CAVE_ROOF_FRONT_Z, GEO_BACK_Z, isIcy } from '../sim/terrain'
import { clipUnderwater, softGradient } from './style'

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
/** 整排合併最多幾格（紋理在 shader 裡算，合併多長都不會拉出橫紋）。 */
const RUN = N
/** 單獨的岩體往鏡頭、往後鼓起多少（公尺）。往鏡頭的少一點，才不會擋到貼著岩體游的魚。 */
const PILLOW_FRONT = 4
const PILLOW_BACK = 9

function clampI(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** 把海床壓到這麼深：等於不算海床，只剩岩體。 */
const NO_GROUND = 1e5
/** 每幀最多生成幾塊（腳下那塊不算）。 */
const BUDGET = 1
/** 最多留著幾塊（離得遠的先丟）。 */
const KEEP = 90

const ROCKS: Readonly<Record<string, readonly [THREE.Color, THREE.Color]>> = {
  cave: [new THREE.Color(0x243141), new THREE.Color(0x81766b)],
  cavern: [new THREE.Color(0x192639), new THREE.Color(0x5d6975)],
  crystal: [new THREE.Color(0x302248), new THREE.Color(0x79639b)],
  undersea: [new THREE.Color(0x1c2a32), new THREE.Color(0x3c5260)],
  icecave: [new THREE.Color(0x4f8fb4), new THREE.Color(0xc8ecff)],
  outcrop: [new THREE.Color(0x6a6258), new THREE.Color(0x968a7a)],
}
const DEEP_ROCK = new THREE.Color(0x24222e)

/**
 * 頂點上的底色：哪一種岩石、多深（越深越暗）、這一面的明暗。只放平滑變化的東西，
 * 斑駁的紋理在 shader 裡依世界座標算（見 rockMaterial），網格怎麼切（整塊、整排合併、
 * 一格格的三角形）都看不出來，不會出現方格或橫紋。
 */
function rockBase(
  x: number,
  y: number,
  outs: readonly Outcrop[],
  shade: number,
  out: THREE.Color,
): THREE.Color {
  const [dark, light] = outs.some((o) => x >= o.x0 && x <= o.x1 && y >= o.y0 - 4)
    ? ROCKS.outcrop!
    : (ROCKS[geoCaveBiome(x, y)] ?? (isIcy(x) ? ROCKS.icecave! : ROCKS.cave!))
  out.lerpColors(dark, light, 0.5)
  // 地底越深越暗（冰洞例外）
  if (dark !== ROCKS.icecave![0]) out.lerp(DEEP_ROCK, smoothstep(40, 600, bareSeabedY(x) - y) * 0.5)
  return out.multiplyScalar(shade)
}

/** 岩石材質：底色乘上依世界座標算的斑駁紋理（兩層柔和的雜訊）。 */
function rockMaterial(): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: softGradient() })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRockPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockPos;
        ${STONE_LAYERS}
        // 不用 sin 的雜訊：世界座標到深處、遠處有好幾千，手機 GPU 算大數的 sin 精度不夠，
        // 會亂跳成一顆顆彩色的點（燈光照到的地方特別明顯）；格子座標也先折回小範圍
        float rockHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float rockCell(vec2 i) {
          return rockHash(mod(i, 256.0));
        }
        float rockNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rockCell(i), rockCell(i + vec2(1.0, 0.0)), u.x),
            mix(rockCell(i + vec2(0.0, 1.0)), rockCell(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 岩石的斑駁：大塊的深淺加上細一點的紋理；往後延伸的岩壁也跟著 z 變化
        vec3 rp = vRockPos;
        float rn = rockNoise(vec2(rp.x * 0.15 + rp.z * 0.1, rp.y * 0.2)) * 0.65
          + rockNoise(vec2(rp.x * 0.6, rp.y * 0.7 + rp.z * 0.3)) * 0.35;
        float shelf = smoothstep(0.3,0.74,rn);
        float shallow = 1.0 - smoothstep(55.,155.,-rp.y);
        vec3 reef = mix(vec3(0.38,0.62,0.78),vec3(1.04,1.24,1.18),shelf);
        diffuseColor.rgb *= mix(vec3(0.62 + rn * 0.76),reef,shallow);
        float recess = smoothstep(0.0,10.0,-rp.z);
        diffuseColor.rgb *= stoneLayers(rp, recess);
        `,
      )
  }
  mat.customProgramCacheKey = () => 'geo-rock'
  clipUnderwater(mat)
  return mat
}

interface Tile {
  mesh: THREE.Mesh | null
  /** 上次在畫面附近的時間（幀數），丟掉太舊的。 */
  seen: number
}

type Kind = 'empty' | 'mixed'

export class GeoRock {
  private readonly tiles = new Map<string, Tile>()
  private readonly mat = rockMaterial()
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
      mesh.layers.enable(SOLID_LAYER)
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
    const outs = geoOutcropsIn(x0 - 2, x0 + TILE + 2)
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
      rockBase(px, py, outs, shade, c)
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

  /**
   * 單獨立在海床上的岩體畫成枕頭形的立體石頭：輪廓在遊玩平面（z = 0），越往岩體內部
   * 越往鏡頭（最多 PILLOW_FRONT）和後方（最多 PILLOW_BACK）鼓起，斷面是四分之一圓。
   * 前後都是圓弧，不會有剖面那種平平的頂面和筆直的後緣。
   */
  private pillow(x0: number, y0: number, outs: readonly Outcrop[]): THREE.BufferGeometry | null {
    const W = N + 1
    const rock = this.rock
    const at = (a: number, b: number) => rock[clampI(b, 0, N) * W + clampI(a, 0, N)]!
    // 每個格點的梯度（朝水那一側），輪廓上的點用兩端格點內插
    const grad = (a: number, b: number): [number, number] => {
      const gx = (at(a + 1, b) - at(a - 1, b)) / ((Math.min(a + 1, N) - Math.max(a - 1, 0)) * CELL)
      const gy = (at(a, b + 1) - at(a, b - 1)) / ((Math.min(b + 1, N) - Math.max(b - 1, 0)) * CELL)
      const l = Math.hypot(gx, gy) || 1
      return [gx / l, gy / l]
    }
    const pos: number[] = []
    const nor: number[] = []
    const col: number[] = []
    const c = new THREE.Color()
    /** 一個點（在岩石裡 din 公尺深、往水那側的方向 g）在前面（side = 1）或後面（-1）的位置和法向量。 */
    const point = (x: number, y: number, din: number, g: [number, number], side: 1 | -1) => {
      const R = side > 0 ? PILLOW_FRONT : PILLOW_BACK
      const t = Math.min(1, Math.max(0, din) / R)
      // 四分之一圓：圓心在輪廓往內 R、z = 0 的地方
      const z = side * R * Math.sqrt(1 - (1 - t) * (1 - t))
      const k = 1 - t
      const nz = Math.sqrt(Math.max(0, 1 - k * k)) * side
      return { x, y, z, nx: g[0] * k, ny: g[1] * k, nz }
    }
    type P = ReturnType<typeof point>
    const emit = (ps: P[], side: 1 | -1) => {
      for (let k = 1; k + 1 < ps.length; k++) {
        let tri = [ps[0]!, ps[k]!, ps[k + 1]!]
        // 繞向：前面朝鏡頭（+z）、後面朝後
        const [a, b, d] = tri as [P, P, P]
        const cz = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x)
        if (cz * side < 0) tri = [a, d, b]
        for (const q of tri) {
          pos.push(q.x, q.y, q.z)
          nor.push(q.nx, q.ny, q.nz)
          rockBase(q.x, q.y, outs, 1, c)
          col.push(c.r, c.g, c.b)
        }
      }
    }
    const cut = (p0: number, p1: number, v0: number, v1: number) =>
      p0 + ((p1 - p0) * v0) / (v0 - v1)
    for (let b = 0; b < N; b++) {
      for (let a = 0; a < N; a++) {
        const corners: [number, number][] = [
          [a, b],
          [a + 1, b],
          [a + 1, b + 1],
          [a, b + 1],
        ]
        if (corners.every(([i, j]) => at(i, j) >= 0)) continue
        for (const side of [1, -1] as const) {
          const ps: P[] = []
          for (let k = 0; k < 4; k++) {
            const [ia, ib] = corners[k]!
            const [ja, jb] = corners[(k + 1) % 4]!
            const v0 = at(ia, ib)
            const v1 = at(ja, jb)
            if (v0 < 0) ps.push(point(x0 + ia * CELL, y0 + ib * CELL, -v0, grad(ia, ib), side))
            if (v0 < 0 !== v1 < 0) {
              const g0 = grad(ia, ib)
              const g1 = grad(ja, jb)
              const w = v0 / (v0 - v1)
              const gx = g0[0] + (g1[0] - g0[0]) * w
              const gy = g0[1] + (g1[1] - g0[1]) * w
              const gl = Math.hypot(gx, gy) || 1
              ps.push(
                point(
                  cut(x0 + ia * CELL, x0 + ja * CELL, v0, v1),
                  cut(y0 + ib * CELL, y0 + jb * CELL, v0, v1),
                  0,
                  [gx / gl, gy / gl],
                  side,
                ),
              )
            }
          }
          emit(ps, side)
        }
      }
    }
    if (!pos.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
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

    // 整塊都在地面以下、沒有岩體、也沒有任何洞窟碰到：一定是實心的岩石，不用逐點取樣。
    // （距離場不能拿來推整塊：沒有洞窟的格子回傳的是固定值，陡壁上的高度差也不是真正的距離）
    let low = Infinity
    for (let x = x0 - 2; x <= x0 + TILE + 2; x += 2) low = Math.min(low, bareSeabedY(x))
    if (y0 + TILE < low - LOWER - 2 && !outs.length && !cavesTouch(x0, y0, x0 + TILE, y0 + TILE))
      return this.slab(x0, y0, FRONT, 1)

    const W = N + 1
    const rock = this.rock
    const base = this.base
    let anyRock = false
    for (let b = 0; b <= N; b++) {
      for (let a = 0; a <= N; a++) {
        // 洞窟系統以外只畫凸起的岩體：那裡的海床照舊由海床的網格畫，剖面不畫海床
        // （網格後方有起伏，比剖面低的地方會露出一片平平的剖面頂面）
        const x = x0 + a * CELL
        const f = rockField(x, y0 + b * CELL, systemAt(x) ? LOWER : NO_GROUND)
        rock[b * W + a] = f.rock
        base[b * W + a] = f.base
        if (f.rock < 0) anyRock = true
      }
    }
    // 洞窟系統以外只有凸起的岩體：畫成立體的石頭，不用剖面
    // （系統裡整塊都是水的塊還是要畫：洞窟裡的水後面有背壁）
    if (!systemsIn(x0, x0 + TILE).length) return anyRock ? this.pillow(x0, y0, outs) : null

    const pos: number[] = []
    const nor: number[] = []
    const col: number[] = []
    const c = new THREE.Color()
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
      rockBase(x, y, outs, s, c)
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
