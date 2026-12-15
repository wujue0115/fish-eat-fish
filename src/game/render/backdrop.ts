import * as THREE from 'three'
import { fbm2, hash2, lerp, valueNoise2 } from '../sim/math'
import { biomeAt, seabedY } from '../sim/terrain'
import { clipUnderwater, silhouetteMaterial, type StyleUniforms } from './style'

/**
 * 遠景剪影：三層純色的山丘、礁岩與海草林，越遠越接近水色。
 * 不受光、不受霧，顏色每幀依深度計算，所以很省效能。深海時頂緣會亮起發光輪廓。
 */
interface LayerDef {
  z: number
  /** 起伏高度。 */
  amp: number
  /** 起伏頻率。 */
  freq: number
  /** 與水色混合的程度：越大越暗、越近。 */
  shade: number
  seed: number
  /** 海草剪影的大小倍率。 */
  kelpScale: number
}

const LAYERS: LayerDef[] = [
  { z: -40, amp: 22, freq: 0.012, shade: 0.72, seed: 1, kelpScale: 1 },
  { z: -90, amp: 55, freq: 0.006, shade: 0.55, seed: 2, kelpScale: 1.6 },
  { z: -165, amp: 110, freq: 0.0032, shade: 0.38, seed: 3, kelpScale: 2.6 },
]

const STEP = 4
/** 剪影帶子的半寬；鏡頭離中心超過 REBUILD 就以新位置重建。 */
const HALF_SPAN = 1000
const REBUILD = 400
const KELP_CAP = 500
const KELP_RANGE = 320
const KELP_CELL = 6

export function layerProfile(x: number, L: LayerDef): number {
  const hills = (fbm2(x * L.freq, L.seed * 3.1, 4, 70 + L.seed) * 0.5 + 0.5) * L.amp
  // 偶爾突起的礁岩尖塔
  const spire =
    Math.max(0, valueNoise2(x * L.freq * 3, L.seed * 5.3, 90 + L.seed) - 0.55) * L.amp * 1.8
  // 起伏依當地水深縮放，而且最高只到水深的一半，淺海的遠山才不會頂到海面
  const f = seabedY(x)
  const scale = Math.min(1, Math.max(0.2, -f / 350))
  const ridge = valueNoise2(x * 0.065, L.seed * 3.4, 128)
  const relief = (ridge * 0.5 + 0.5) * Math.min(12, -f * 0.4)
  return Math.min(f * 0.2, f + (hills + spire) * scale * 0.7 + relief)
}

interface Layer {
  def: LayerDef
  body: THREE.Mesh
  rim: THREE.Mesh
  kelp: THREE.InstancedMesh
  bodyMat: THREE.MeshBasicMaterial
  rimMat: THREE.MeshBasicMaterial
  kelpMat: THREE.MeshBasicMaterial
}

function fillStrip(
  g: THREE.BufferGeometry,
  center: number,
  top: (x: number) => number,
  bottom: (x: number, topY: number) => number,
): void {
  const n = Math.ceil((HALF_SPAN * 2) / STEP)
  let attr = g.getAttribute('position') as THREE.BufferAttribute | undefined
  if (!attr) {
    attr = new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 2 * 3), 3)
    g.setAttribute('position', attr)
    const idx: number[] = []
    for (let i = 0; i < n; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    g.setIndex(idx)
  }
  const pos = attr.array as Float32Array
  for (let i = 0; i <= n; i++) {
    const x = center - HALF_SPAN + i * STEP
    const t = top(x)
    pos.set([x, t, 0, x, bottom(x, t), 0], i * 6)
  }
  attr.needsUpdate = true
}

/**
 * 剪影海藻（單位寬 1、高 1，放上去時再拉長）：細細的、輕輕扭動的莖，
 * 兩側交錯長著往上斜的長葉。
 */
function bladeGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const stemX = (y: number) => Math.sin(y * 4.2) * 0.12 * y + y * y * 0.25
  // 莖：一條往上收細的帶子
  const N = 16
  for (let i = 0; i < N; i++) {
    const y0 = i / N
    const y1 = (i + 1) / N
    const w0 = 0.023 * (1 - y0 * 0.7)
    const w1 = 0.023 * (1 - y1 * 0.7)
    const x0 = stemX(y0)
    const x1 = stemX(y1)
    pos.push(x0 - w0, y0, 0, x0 + w0, y0, 0, x1 + w1, y1, 0)
    pos.push(x0 - w0, y0, 0, x1 + w1, y1, 0, x1 - w1, y1, 0)
  }
  // 葉子：從莖上往外上方斜長的細長菱形（拉長之後約 30 度）
  let side = 1
  let k = 0
  for (let y = 0.12; y < 0.95; k++) {
    // 間距、長短不規則，看起來才像長出來的
    const r = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1
    const x = stemX(y)
    const len = (0.22 + Math.sin(Math.PI * y) * 0.22) * (0.7 + r * 0.6)
    const tx = x + side * len
    const ty = y + 0.06 + len * 0.3
    const mx = x + side * len * 0.45
    const my = y + 0.03 + len * 0.15
    const t = 0.018 + len * 0.045
    pos.push(x, y, 0, mx, my + t, 0, tx, ty, 0)
    pos.push(x, y, 0, tx, ty, 0, mx, my - t, 0)
    side = -side
    y += 0.07 + r * 0.08
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return g
}

export class Backdrop {
  private readonly layers: Layer[] = []
  private readonly col = new THREE.Color()
  private readonly tintShallow = new THREE.Color(0x062844)
  private readonly tintDeep = new THREE.Color(0x01020a)
  private readonly rimShallow = new THREE.Color(0x9fe8ff)
  private readonly rimDeep = new THREE.Color(0x3ff0ff)
  private lastCell = Number.NaN
  private center = Number.NaN

  // 在所有不透明物件後方畫水色漸層。使用裁切空間，縮放鏡頭不會露出邊界。
  private readonly water = new THREE.Color()
  constructor(scene: THREE.Scene, u: StyleUniforms) {
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { water: { value: this.water } },
        vertexShader: `varying float elevation;
        void main(){ elevation=uv.y; gl_Position=vec4(position.xy,1.0,1.0); }`,
        fragmentShader: `varying float elevation;
        uniform vec3 water;
        void main(){
          vec3 tint=mix(vec3(0.19,0.37,0.48),vec3(1.36,1.22,1.11),smoothstep(0.12,1.15,elevation));
          gl_FragColor=vec4(water*tint,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
        depthTest: false,
        depthWrite: false,
      }),
    )
    haze.frustumCulled = false
    haze.renderOrder = -1000
    scene.add(haze)
    const blade = bladeGeometry()
    for (const def of LAYERS) {
      const bodyMat = silhouetteMaterial(u)
      const body = new THREE.Mesh(new THREE.BufferGeometry(), bodyMat)
      const rimMat = new THREE.MeshBasicMaterial({
        fog: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const rim = new THREE.Mesh(new THREE.BufferGeometry(), rimMat)
      const kelpMat = silhouetteMaterial(u, 0.04)
      const kelp = new THREE.InstancedMesh(blade, kelpMat, KELP_CAP)
      kelp.frustumCulled = false
      kelp.count = 0
      for (const m of [body, rim]) {
        m.position.z = def.z
        m.frustumCulled = false
        // 遠的先畫，近的蓋上去
        m.renderOrder = -10 - Math.round(-def.z / 10)
      }
      rim.position.z = def.z + 0.1
      clipUnderwater(rimMat)
      scene.add(body, rim, kelp)
      this.layers.push({ def, body, rim, kelp, bodyMat, rimMat, kelpMat })
    }
  }

  /** 換了地圖：下次更新時重建剪影。 */
  reset(): void {
    this.center = Number.NaN
    this.lastCell = Number.NaN
  }

  /** 鏡頭走遠了就以新的中心重建剪影帶子。 */
  private refreshStrips(focusX: number): void {
    if (Math.abs(focusX - this.center) < REBUILD) return
    this.center = Math.round(focusX / 100) * 100
    for (const L of this.layers) {
      const thick = 0.3 + (L.def.z / -165) * 0.8
      fillStrip(
        L.body.geometry,
        this.center,
        (x) => layerProfile(x, L.def),
        (_x, y) => y - 1450,
      )
      fillStrip(
        L.rim.geometry,
        this.center,
        (x) => layerProfile(x, L.def) + thick * 0.3,
        (_x, t) => t - thick,
      )
    }
  }

  private refreshKelp(focusX: number): void {
    const cell = Math.floor(focusX / 40)
    if (cell === this.lastCell) return
    this.lastCell = cell
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    for (const L of this.layers) {
      const span = Math.ceil(KELP_RANGE / KELP_CELL)
      const base = Math.floor(focusX / (KELP_CELL * L.def.kelpScale))
      let n = 0
      for (let cx = base - span; cx <= base + span && n < KELP_CAP; cx++) {
        const x = (cx + hash2(cx, L.def.seed, 400)) * KELP_CELL * L.def.kelpScale
        const y = layerProfile(x, L.def)
        if (y < -150) continue
        const biome = biomeAt(x)
        const forest = biome === 'kelp'
        const density = forest
          ? 0.89
          : biome === 'meadow'
            ? 0.66
            : biome === 'rocky' || biome === 'reef'
              ? 0.18
              : 0
        if (hash2(cx, L.def.seed, 401) >= density) continue
        const h = Math.min(
          lerp(forest ? 8 : 1, forest ? 21 : 4, hash2(cx, L.def.seed, 402)) * L.def.kelpScale,
          -y - 2,
        )
        if (h < 2) continue
        const w = (forest ? 2.75 : 0.6) * (1.6 + hash2(cx, L.def.seed, 403) * 1.2) * L.def.kelpScale
        const flip = hash2(cx, L.def.seed, 404) < 0.5 ? -1 : 1
        m.compose(p.set(x, y - 0.5, L.def.z + 0.2), q, s.set(w * flip, h, 1))
        L.kelp.setMatrixAt(n++, m)
      }
      L.kelp.count = n
      L.kelp.instanceMatrix.needsUpdate = true
    }
  }

  update(waterColor: THREE.Color, deep: number, focusX: number): void {
    this.water.copy(waterColor)
    const tint = this.col.copy(this.tintShallow).lerp(this.tintDeep, deep)
    for (const L of this.layers) {
      L.bodyMat.color.copy(waterColor).lerp(tint, L.def.shade)
      L.kelpMat.color.copy(L.bodyMat.color).lerp(waterColor, 0.23)
      // 淺海是淡淡的受光邊，深海變成發光輪廓
      L.rimMat.color
        .copy(this.rimShallow)
        .lerp(this.rimDeep, deep)
        .multiplyScalar(lerp(0, 0.2, deep) * (0.3 + L.def.shade))
    }
    this.refreshStrips(focusX)
    this.refreshKelp(focusX)
  }
}
