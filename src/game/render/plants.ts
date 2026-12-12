import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../sim/math'

/**
 * 柔和風格的植物與珊瑚（單位：公尺，底部在 y = 0）。
 * 每個模型都有 position / normal / color / aGlow / aTip：
 * color 是灰階明暗（根部暗、末梢亮），實際顏色由 instanceColor 染上；
 * aTip（0..1）標出末梢，材質會把末梢往白色淡化，做出根部飽和、末梢粉嫩的漸層。
 * 分叉處都補上圓球，整株是連續的一體，沒有斷面。
 */

const Y = new THREE.Vector3(0, 1, 0)
const WHITE = new THREE.Color(1, 1, 1)
/** 海藻帶的綠：偏藍的翠綠，末梢淡成薄荷色。 */
const KELP = new THREE.Color(0x2f9c7e)
const GRASS = new THREE.Color(0x45a86a)

type Fn = (x: number, y: number, z: number) => number

/** 設定頂點屬性：shade 是明暗（乘在 instanceColor 上），tip 是末梢淡化程度。 */
function soft(
  g: THREE.BufferGeometry,
  shade: Fn,
  tip: Fn,
  glow = 0,
  tint = WHITE,
): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  ng.deleteAttribute('uv')
  if (!ng.getAttribute('normal')) ng.computeVertexNormals()
  const pos = ng.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  const tips = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const s = Math.max(0, Math.min(1, shade(x, y, z)))
    col.set([tint.r * s, tint.g * s, tint.b * s], i * 3)
    tips[i] = Math.max(0, Math.min(1, tip(x, y, z)))
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  ng.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1))
  ng.setAttribute(
    'aGlow',
    new THREE.Float32BufferAttribute(new Float32Array(pos.count).fill(glow), 1),
  )
  return ng
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!g) throw new Error('無法合併植物模型')
  return g
}

/** 一段漸細的枝：開口圓柱，兩端的半徑剛好接上關節的圓球。 */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, radial: number) {
  const d = b.clone().sub(a)
  const len = d.length()
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true).translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  return g.translate(a.x, a.y, a.z)
}

const joint = (r: number, p: THREE.Vector3, w = 6, h = 4) =>
  new THREE.SphereGeometry(r, w, h).translate(p.x, p.y, p.z)

/**
 * 細緻的分枝珊瑚：一根主幹往上一路二分叉，枝條越分越細，
 * 每個末梢頂著一顆小珊瑚蟲。flat 越小越像一面扇子（側視時最好看）。
 */
export function softCoralGeometry(
  seed: number,
  opts: { depth?: number; flat?: number; glowTips?: boolean } = {},
): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const depth = opts.depth ?? 6
  const flat = opts.flat ?? 0.35
  const limbs: THREE.BufferGeometry[] = []
  const polyps: THREE.BufferGeometry[] = []
  let top = 0
  const grow = (a: THREE.Vector3, ang: number, len: number, r: number, d: number) => {
    const b = a
      .clone()
      .add(new THREE.Vector3(Math.sin(ang) * len, Math.cos(ang) * len, (rand() - 0.5) * len * flat))
    top = Math.max(top, b.y)
    const thick = r > 0.035
    limbs.push(limb(a, b, r, r * 0.78, thick ? 6 : 4))
    if (thick) limbs.push(joint(r * 0.78, b, 6, 4))
    if (d === 0) {
      polyps.push(joint(Math.max(0.035, r * 1.4), b, 5, 4))
      return
    }
    const sp = 0.3 + rand() * 0.25
    const lean = (rand() - 0.5) * 0.15
    grow(b, ang - sp + lean, len * (0.78 + rand() * 0.1), r * 0.76, d - 1)
    grow(b, ang + sp + lean, len * (0.78 + rand() * 0.1), r * 0.76, d - 1)
  }
  grow(new THREE.Vector3(), (rand() - 0.5) * 0.15, 0.5, 0.1, depth)
  limbs.unshift(new THREE.SphereGeometry(0.13, 8, 5).scale(1, 0.6, 1))
  const shade: Fn = (_x, y) => 0.62 + 0.38 * Math.min(1, y / top)
  const tip: Fn = (_x, y) => Math.pow(Math.max(0, y) / top, 1.6) * 0.55
  return merge([
    ...limbs.map((g) => soft(g, shade, tip)),
    ...polyps.map((g) =>
      soft(
        g,
        () => 1,
        () => 0.75,
        opts.glowTips ? 1 : 0.15,
      ),
    ),
  ])
}

/** 一團由許多小圓球擠成的珊瑚（像花椰菜）：越靠頂端、外側越亮越淡。 */
export function puffCoralGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 48; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * 0.9
    const h = Math.cos((r / 0.9) * 1.35) * 0.6 + rand() * 0.1
    const s = 0.13 + rand() * 0.1
    parts.push(
      soft(
        new THREE.SphereGeometry(s, 8, 6).translate(Math.cos(a) * r, h, Math.sin(a) * r * 0.8),
        (_x, y) => 0.6 + 0.4 * Math.min(1, (y + 0.1) / 0.8),
        (x, y, z) => Math.min(1, (y + Math.hypot(x, z) * 0.3) / 0.9) * 0.6,
      ),
    )
  }
  return merge(parts)
}

/** 指狀珊瑚：一叢往上、偶爾分岔的粗短手指，頂端圓潤。 */
export function fingerCoralGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, d: number) => {
    const b = a.clone().addScaledVector(dir, len)
    parts.push(limb(a, b, r, r * 0.85, 8), joint(r * 0.85, b, 8, 5))
    if (d === 0) return
    const n = rand() < 0.5 ? 1 : 2
    for (let i = 0; i < n; i++) {
      const nd = dir
        .clone()
        .add(new THREE.Vector3((rand() - 0.5) * 1.1, 0.5, (rand() - 0.5) * 0.8))
        .normalize()
      grow(b, nd, len * 0.8, r * 0.8, d - 1)
    }
  }
  const n = 5 + Math.floor(rand() * 3)
  for (let k = 0; k < n; k++) {
    const a = new THREE.Vector3((rand() - 0.5) * 0.8, 0, (rand() - 0.5) * 0.6)
    const dir = new THREE.Vector3((rand() - 0.5) * 0.7, 1, (rand() - 0.5) * 0.4).normalize()
    grow(a, dir, 0.4 + rand() * 0.2, 0.09 + rand() * 0.03, 2)
  }
  return merge(
    parts.map((g) =>
      soft(
        g,
        (_x, y) => 0.6 + 0.4 * Math.min(1, y / 1.4),
        (_x, y) => Math.pow(Math.min(1, Math.max(0, y) / 1.4), 1.5) * 0.55,
      ),
    ),
  )
}

/** 海葵：圓頂的底座，一大把細細的觸手往外彎，觸手末端淡成粉白。 */
export function softAnemoneGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.35, 12, 8).scale(1, 0.6, 1)]
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2
    const r0 = Math.sqrt(rand()) * 0.28
    let p = new THREE.Vector3(Math.cos(a) * r0, 0.14, Math.sin(a) * r0)
    const out = 0.3 + rand() * 0.6
    const dir = new THREE.Vector3(Math.cos(a) * out, 1, Math.sin(a) * out).normalize()
    const step = 0.13 + rand() * 0.05
    for (let k = 0; k < 3; k++) {
      const q = p.clone().addScaledVector(dir, step)
      const r = 0.035 - k * 0.007
      parts.push(limb(p, q, r, r - 0.006, 5), joint(r - 0.006, q, 5, 3))
      p = q
      dir.add(new THREE.Vector3(Math.cos(a) * 0.35, -0.1, Math.sin(a) * 0.35)).normalize()
    }
  }
  return merge(
    parts.map((g) =>
      soft(
        g,
        (_x, y) => 0.65 + 0.35 * Math.min(1, y / 0.5),
        (_x, y) => Math.pow(Math.max(0, y - 0.15) / 0.4, 1.3) * 0.7,
      ),
    ),
  )
}

/**
 * 一條飄動的海藻帶：葉基窄、中段寬、葉尖收圓，沿途微微扭轉和彎曲。
 * 兩面都有，從背面看也是完整的葉子。
 */
function ribbon(len: number, width: number, bend: number, twist: number, phase: number) {
  const seg = Math.max(8, Math.round(len * 3))
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= seg; i++) {
    const t = i / seg
    const cx = Math.sin(t * 3 + phase) * 0.12 * len * t + bend * t * t * len
    const w = width * Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * t)), 0.6) * (1 - t * 0.25)
    const tw = Math.sin(t * 4 + phase) * twist
    const dx = w * Math.cos(tw)
    const dz = w * Math.sin(tw)
    pos.push(cx - dx, t * len, -dz, cx + dx, t * len, dz)
    if (i < seg) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const front = new THREE.BufferGeometry()
  front.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  front.setIndex(idx)
  front.computeVertexNormals()
  const back = front.clone()
  const bi = back.getIndex()!
  for (let i = 0; i < bi.count; i += 3) {
    const t = bi.getX(i + 1)
    bi.setX(i + 1, bi.getX(i + 2))
    bi.setX(i + 2, t)
  }
  const bn = back.getAttribute('normal')
  for (let i = 0; i < bn.count; i++) bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i))
  return [front, back]
}

/** 巨藻：一束高高的寬葉帶從同一處長出，往上漸淡，像水裡透光的綠絲帶。 */
export function ribbonKelpGeometry(height: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const lean = rand() < 0.5 ? -1 : 1
  const n = 4 + Math.floor(rand() * 2)
  for (let i = 0; i < n; i++) {
    const len = height * (0.6 + rand() * 0.4)
    const w = 0.12 + height * 0.006 + rand() * 0.05
    for (const g of ribbon(len, w, lean * (0.05 + rand() * 0.12), 1.4, rand() * 9)) {
      g.rotateY((rand() - 0.5) * 0.8)
      g.translate((rand() - 0.5) * 0.6, 0, (rand() - 0.5) * 0.4)
      parts.push(g)
    }
  }
  parts.push(new THREE.SphereGeometry(0.22, 8, 5).scale(1, 0.5, 1))
  return merge(
    parts.map((g) =>
      soft(
        g,
        (_x, y) => 0.55 + 0.45 * Math.min(1, y / height),
        (_x, y) => Math.pow(Math.min(1, Math.max(0, y) / height), 1.2) * 0.5,
        0,
        KELP,
      ),
    ),
  )
}

/** 一叢海草：許多細長的小葉帶，跟巨藻同一種質感。 */
export function ribbonGrassGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 8 + Math.floor(rand() * 5)
  for (let i = 0; i < n; i++) {
    const len = 0.6 + rand() * 1.0
    for (const g of ribbon(len, 0.05 + rand() * 0.03, (rand() - 0.5) * 0.4, 0.6, rand() * 9)) {
      g.rotateY((rand() - 0.5) * 1.4)
      g.translate((rand() - 0.5) * 0.5, 0, (rand() - 0.5) * 0.5)
      parts.push(g)
    }
  }
  return merge(
    parts.map((g) =>
      soft(
        g,
        (_x, y) => 0.6 + 0.4 * Math.min(1, y / 1.4),
        (_x, y) => Math.min(1, y / 1.6) * 0.45,
        0,
        GRASS,
      ),
    ),
  )
}

/**
 * 讓舊的造景模型也能用柔和材質：補上 aTip，越高越往白色淡化（k 是頂端的淡化程度）。
 * 已經有 aTip 的模型原樣傳回。
 */
export function withTip(g: THREE.BufferGeometry, k = 0.2): THREE.BufferGeometry {
  if (g.getAttribute('aTip')) return g
  const pos = g.getAttribute('position')
  g.computeBoundingBox()
  const lo = g.boundingBox!.min.y
  const span = Math.max(1e-3, g.boundingBox!.max.y - lo)
  const tips = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) tips[i] = Math.pow((pos.getY(i) - lo) / span, 1.5) * k
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1))
  return g
}
