import * as THREE from 'three'
import { fbm2, smoothstep } from '../sim/math'
import {
  backdropFloorY,
  CAVE_BACK_Z,
  CAVE_ROOF_BACK_Z,
  CAVE_ROOF_FRONT_Z,
  column,
  hasRoof,
  type Column,
} from '../sim/terrain'
import { toonGradient, type StyleUniforms } from './style'

/**
 * 海床與洞頂岩層。世界沒有邊界，所以海床切成一段段（chunk），只保留鏡頭附近的幾段，
 * 走遠了就丟掉、前面再即時生成。地形由 x 決定，回頭時重建出來的樣子完全一樣。
 */
const CHUNK = 320
const STEP = 2.5
/** 鏡頭左右各保留這麼遠的海床。 */
const RANGE = 760
/**
 * 海床的 z 取樣（後方 → 鏡頭）：遊玩平面附近很密，洞窟背壁（-9.5～-7）才畫得出來；越遠越稀。
 */
const ZS = [
  -60, -45, -34, -26, -20, -15, -12, -10.5, -9.5, -8.5, -7.5, -7, -6, -4.5, -3, -1.5, 0, 1.5, 3, 5,
  8, 12, 18, 26, 38, 55, 80, 115, 160, 220, 300, 420,
]

const SAND = new THREE.Color(0xf0d9a0)
const MUD = new THREE.Color(0x6f8a96)
const DEEP = new THREE.Color(0x1c2240)
const ROCK = new THREE.Color(0x7d7468)
const DEEP_ROCK = new THREE.Color(0x2c2a3a)
const CAVE_ROCK = new THREE.Color(0x4a4250)
const STRATA_A = new THREE.Color(0x6d5e52)
const STRATA_B = new THREE.Color(0x544841)
const CAVE_CEIL = new THREE.Color(0x3b3438)

function groundColor(depth: number, out: THREE.Color): THREE.Color {
  if (depth < 250) return out.lerpColors(SAND, MUD, smoothstep(70, 250, depth))
  return out.lerpColors(MUD, DEEP, smoothstep(250, 550, depth))
}

function rockColor(depth: number, out: THREE.Color): THREE.Color {
  return out.lerpColors(ROCK, DEEP_ROCK, smoothstep(80, 450, depth))
}

/**
 * 海床材質：卡通明暗＋淺海的水波光紋（caustics）。光紋只出現在朝上、沒有岩頂遮住的地面，
 * 越深越淡。
 */
function floorMaterial(u: StyleUniforms): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aLit;
        varying float vLit;
        varying vec3 vWPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLit = aLit;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying float vLit;
        varying vec3 vWPos;
        float caustic(vec2 p) {
          float t = uTime * 0.55;
          vec2 q = p * 0.42;
          float v = 0.0;
          for (int i = 0; i < 3; i++) {
            q += vec2(sin(q.y * 1.3 + t), cos(q.x * 1.1 - t * 0.8)) * 0.75;
            v += sin(q.x * 1.7) * sin(q.y * 1.9);
          }
          return pow(clamp(1.0 - abs(v) * 0.9, 0.0, 1.0), 6.0);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float cFade = vLit * (1.0 - smoothstep(6.0, 110.0, -vWPos.y));
        if (cFade > 0.01) totalEmissiveRadiance += vec3(0.55, 0.85, 1.0) * caustic(vWPos.xz) * cFade * 0.38;`,
      )
  }
  mat.customProgramCacheKey = () => 'seabed'
  return mat
}

function buildFloor(x0: number): THREE.BufferGeometry {
  const nx = Math.round(CHUNK / STEP)
  const nz = ZS.length
  const count = (nx + 1) * nz
  const pos = new Float32Array(count * 3)
  const caveFlag = new Uint8Array(count)
  const col: Column = { seabed: 0, cave: false, ceil: 0, floor: 0 }
  for (let i = 0; i <= nx; i++) {
    const x = x0 + i * STEP
    column(x, col)
    const roof = hasRoof(col)
    for (let j = 0; j < nz; j++) {
      const z = ZS[j]!
      const k = i * nz + j
      pos[k * 3] = x
      pos[k * 3 + 1] = backdropFloorY(x, z)
      pos[k * 3 + 2] = z
      // 1：洞窟地板（或入口凹地），2：上面還有岩頂
      // 洞窟前方往鏡頭下斜的地面也算洞窟地板（同樣沒有陽光）
      if (col.cave && z > CAVE_BACK_Z - 2.5) caveFlag[k] = roof && z > CAVE_ROOF_BACK_Z ? 2 : 1
    }
  }
  const idx: number[] = []
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz - 1; j++) {
      const a = i * nz + j
      const b = a + nz
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()

  const nor = g.getAttribute('normal')
  const colors = new Float32Array(count * 3)
  const lit = new Float32Array(count)
  const c = new THREE.Color()
  const r = new THREE.Color()
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3]!
    const y = pos[k * 3 + 1]!
    const z = pos[k * 3 + 2]!
    const ny = nor.getY(k)
    const d = -y
    groundColor(d, c)
    // 沙紋：卡通風的條紋明暗
    c.multiplyScalar(0.94 + Math.sin(x * 0.6 + fbm2(x * 0.05, z * 0.05, 2, 91) * 6) * 0.04)
    // 陡坡露出岩石
    c.lerp(rockColor(d, r), smoothstep(0.8, 0.45, ny))
    if (caveFlag[k]) c.lerp(CAVE_ROCK, 0.55)
    if (caveFlag[k] === 2) c.multiplyScalar(0.7)
    colors.set([c.r, c.g, c.b], k * 3)
    lit[k] = caveFlag[k] === 2 ? 0 : smoothstep(0.5, 0.95, ny)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 1))
  return g
}

/**
 * 洞頂岩層：面向鏡頭的切面（岩層紋理）、洞頂的底面，以及上面接著外側海床的頂面。
 * 這一段沒有洞窟就回傳 null。
 */
function buildRoof(x0: number): THREE.BufferGeometry | null {
  const nx = Math.round(CHUNK / STEP)
  const col: Column = { seabed: 0, cave: false, ceil: 0, floor: 0 }
  const top: number[] = []
  const ceil: number[] = []
  const roof: boolean[] = []
  let any = false
  for (let i = 0; i <= nx; i++) {
    column(x0 + i * STEP, col)
    const has = hasRoof(col)
    any ||= has
    roof.push(has)
    top.push(col.seabed)
    ceil.push(has ? col.ceil : col.seabed)
  }
  if (!any) return null

  const pos: number[] = []
  const colors: number[] = []
  const idx: number[] = []
  const c = new THREE.Color()
  const F = CAVE_ROOF_FRONT_Z
  const B = CAVE_ROOF_BACK_Z
  /** 每個面一組頂點（每欄兩個），法線才會分開，稜角清楚。 */
  const face = (
    vert: (i: number) => [number, number, number, number, number, number],
    color: (i: number, upper: boolean) => THREE.Color,
    flip: boolean,
  ) => {
    const base = pos.length / 3
    for (let i = 0; i <= nx; i++) {
      const v = vert(i)
      pos.push(...v)
      const c0 = color(i, true)
      colors.push(c0.r, c0.g, c0.b)
      const c1 = color(i, false)
      colors.push(c1.r, c1.g, c1.b)
    }
    for (let i = 0; i < nx; i++) {
      if (!roof[i] && !roof[i + 1]) continue
      const a = base + i * 2
      const b = a + 2
      // a：第一個頂點，a + 1：第二個頂點
      if (flip) idx.push(a, b, a + 1, a + 1, b, b + 1)
      else idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const x = (i: number) => x0 + i * STEP
  // 切面：上緣（海床）在前，下緣（洞頂）在後
  face(
    (i) => [x(i), ceil[i]!, F, x(i), top[i]!, F],
    (i, upper) => {
      const y = upper ? ceil[i]! : top[i]!
      const band = Math.sin(y * 0.9 + fbm2(x(i) * 0.02, 3.1, 2, 77) * 3) > 0
      return c.copy(band ? STRATA_A : STRATA_B).lerp(DEEP_ROCK, smoothstep(80, 450, -y) * 0.6)
    },
    true,
  )
  // 頂面：接外側海床，從前緣延伸到背壁後方
  face(
    (i) => [x(i), top[i]! + 0.05, F, x(i), top[i]! + 0.05, B],
    (i) => groundColor(-top[i]!, c),
    true,
  )
  // 洞頂底面
  face(
    (i) => [x(i), ceil[i]!, F, x(i), ceil[i]!, B],
    () => c.copy(CAVE_CEIL),
    false,
  )

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

interface Chunk {
  floor: THREE.Mesh
  roof: THREE.Mesh | null
}

export class Seabed {
  private readonly chunks = new Map<number, Chunk>()
  private readonly floorMat: THREE.MeshToonMaterial
  private readonly roofMat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: toonGradient(),
  })

  constructor(
    private readonly scene: THREE.Scene,
    u: StyleUniforms,
  ) {
    this.floorMat = floorMaterial(u)
  }

  /** 生成鏡頭附近缺少的海床段、丟掉太遠的。每幀最多生成一段，避免卡頓；腳下那段一定立刻生成。 */
  update(focusX: number): void {
    const lo = Math.floor((focusX - RANGE) / CHUNK)
    const hi = Math.floor((focusX + RANGE) / CHUNK)
    for (const [k, ch] of this.chunks) {
      if (k >= lo - 1 && k <= hi + 1) continue
      this.dispose(ch)
      this.chunks.delete(k)
    }
    const here = Math.floor(focusX / CHUNK)
    if (!this.chunks.has(here)) this.build(here)
    // 由近到遠補齊
    for (let d = 1; d <= hi - lo; d++) {
      for (const k of [here - d, here + d]) {
        if (k < lo || k > hi || this.chunks.has(k)) continue
        this.build(k)
        return
      }
    }
  }

  private build(k: number): void {
    const x0 = k * CHUNK
    const floor = new THREE.Mesh(buildFloor(x0), this.floorMat)
    floor.frustumCulled = false
    this.scene.add(floor)
    const roofGeo = buildRoof(x0)
    let roof: THREE.Mesh | null = null
    if (roofGeo) {
      roof = new THREE.Mesh(roofGeo, this.roofMat)
      roof.frustumCulled = false
      this.scene.add(roof)
    }
    this.chunks.set(k, { floor, roof })
  }

  private dispose(ch: Chunk): void {
    this.scene.remove(ch.floor)
    ch.floor.geometry.dispose()
    if (ch.roof) {
      this.scene.remove(ch.roof)
      ch.roof.geometry.dispose()
    }
  }
}
