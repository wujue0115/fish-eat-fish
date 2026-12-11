import * as THREE from 'three'
import { fbm2, hash2, lerp, valueNoise2 } from '../sim/math'
import { floorY, WORLD_HALF } from '../sim/terrain'
import { silhouetteMaterial, type StyleUniforms } from './style'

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
const KELP_CAP = 500
const KELP_RANGE = 320
const KELP_CELL = 6

export function layerProfile(x: number, L: LayerDef): number {
  const hills = (fbm2(x * L.freq, L.seed * 3.1, 4, 70 + L.seed) * 0.5 + 0.5) * L.amp
  // 偶爾突起的礁岩尖塔
  const spire =
    Math.max(0, valueNoise2(x * L.freq * 3, L.seed * 5.3, 90 + L.seed) - 0.55) * L.amp * 1.8
  // 起伏依當地水深縮放，而且最高只到水深的一半，淺海的遠山才不會頂到海面
  const f = floorY(x)
  const scale = Math.min(1, Math.max(0.2, -f / 350))
  return Math.min(f * 0.5, f + (hills + spire) * scale)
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

function stripGeometry(
  top: (x: number) => number,
  bottom: (x: number, topY: number) => number,
): THREE.BufferGeometry {
  const n = Math.ceil((WORLD_HALF * 2 + 200) / STEP)
  const pos = new Float32Array((n + 1) * 2 * 3)
  const idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const x = -WORLD_HALF - 100 + i * STEP
    const t = top(x)
    pos.set([x, t, 0, x, bottom(x, t), 0], i * 6)
    if (i < n) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

/** 剪影海草：細長、尖端收窄、帶一點彎度的葉片。 */
function bladeGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    pos.setX(i, pos.getX(i) * (1 - y * 0.85) + Math.sin(y * 2.5) * 0.6)
  }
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

  constructor(scene: THREE.Scene, u: StyleUniforms) {
    const blade = bladeGeometry()
    for (const def of LAYERS) {
      const bodyMat = silhouetteMaterial(u)
      const body = new THREE.Mesh(
        stripGeometry(
          (x) => layerProfile(x, def),
          () => -1400,
        ),
        bodyMat,
      )
      const rimMat = new THREE.MeshBasicMaterial({
        fog: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const thick = 0.3 + (def.z / -165) * 0.8
      const rim = new THREE.Mesh(
        stripGeometry(
          (x) => layerProfile(x, def) + thick * 0.3,
          (_x, t) => t - thick,
        ),
        rimMat,
      )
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
      scene.add(body, rim, kelp)
      this.layers.push({ def, body, rim, kelp, bodyMat, rimMat, kelpMat })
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
      const span = Math.ceil((KELP_RANGE * L.def.kelpScale) / KELP_CELL)
      const base = Math.floor(focusX / KELP_CELL)
      let n = 0
      for (let cx = base - span; cx <= base + span && n < KELP_CAP; cx++) {
        const x = (cx + hash2(cx, L.def.seed, 400)) * KELP_CELL * L.def.kelpScale
        const y = layerProfile(x, L.def)
        if (y < -150 || hash2(cx, L.def.seed, 401) > 0.55) continue
        const h = Math.min(lerp(5, 16, hash2(cx, L.def.seed, 402)) * L.def.kelpScale, -y - 2)
        if (h < 2) continue
        const w = (0.9 + hash2(cx, L.def.seed, 403) * 0.8) * L.def.kelpScale
        const flip = hash2(cx, L.def.seed, 404) < 0.5 ? -1 : 1
        m.compose(p.set(x, y - 0.5, L.def.z + 0.2), q, s.set(w * flip, h, 1))
        L.kelp.setMatrixAt(n++, m)
      }
      L.kelp.count = n
      L.kelp.instanceMatrix.needsUpdate = true
    }
  }

  update(waterColor: THREE.Color, deep: number, focusX: number): void {
    const tint = this.col.copy(this.tintShallow).lerp(this.tintDeep, deep)
    for (const L of this.layers) {
      L.bodyMat.color.copy(waterColor).lerp(tint, L.def.shade)
      L.kelpMat.color.copy(L.bodyMat.color)
      // 淺海是淡淡的受光邊，深海變成發光輪廓
      L.rimMat.color
        .copy(this.rimShallow)
        .lerp(this.rimDeep, deep)
        .multiplyScalar(lerp(0, 0.2, deep) * (0.3 + L.def.shade))
    }
    this.refreshKelp(focusX)
  }
}
