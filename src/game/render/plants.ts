import { dome } from '../sim/mounds'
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
/** 海藻帶的綠：橄欖綠，向上透光。 */
const KELP = new THREE.Color(0x829331)
const GRASS = new THREE.Color(0x83b653)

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
  opts: { depth?: number; flat?: number; glowTips?: boolean; colony?: boolean } = {},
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
  if (opts.colony) {
    // Short lateral branches grow from a shared foot, with open gaps between fans.
    for (let i = -2; i <= 2; i++) {
      const n = Math.abs(i)
      grow(
        new THREE.Vector3(i * 0.045, 0, 0),
        i * 0.49 + (rand() - 0.5) * 0.14,
        0.47 - n * 0.058,
        0.084 - n * 0.012,
        n === 0 ? 4 : 3,
      )
    }
  } else grow(new THREE.Vector3(), (rand() - 0.5) * 0.15, 0.5, 0.1, depth)
  limbs.unshift(new THREE.SphereGeometry(0.13, 8, 5).scale(1, 0.6, 1))
  const shade: Fn = (_x, y) => 0.62 + 0.38 * Math.min(1, y / top)
  const tip: Fn = (_x, y) => Math.pow(Math.max(0, y) / top, 1.6) * (opts.colony ? 0.52 : 0.17)
  return merge([
    ...limbs.map((g) => soft(g, shade, tip)),
    ...polyps.map((g) =>
      soft(
        g,
        () => 1,
        () => (opts.colony ? 0.84 : 0.31),
        opts.glowTips ? 1 : 0.015,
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
    const edge = w * (1 + 0.105 * Math.sin(17 * t + phase))
    const dx = edge * Math.cos(tw)
    const dz = edge * Math.sin(tw)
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
  // softPlantMaterial 已雙面渲染，葉片共用單面網格。
  return [front]
}

/** 分層桌珊瑚，偏心生長的薄盤共用一根鈣質基部。 */
export function plateCoralGeometry(seed: number) {
  const rand = mulberry32(seed)
  const parts = [
    soft(
      limb(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.19, 0.08, 7),
      () => 0.58,
      () => 0,
    ),
  ]
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4 + rand() * 0.5
    const h = 0.32 + i * 0.23
    const radius = 0.54 + rand() * 0.32
    const g = new THREE.SphereGeometry(1, 14, 5)
    const pos = g.getAttribute('position')
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v),
        z = pos.getZ(v)
      const edge = x * x + z * z
      const r = radius * (1 + 0.09 * Math.sin(5 * Math.atan2(z, x) + a))
      pos.setXYZ(
        v,
        x * r + 0.35 * Math.cos(a),
        h + 0.075 * pos.getY(v) + edge * (0.09 + 0.04 * x),
        z * r + 0.35 * Math.sin(a),
      )
    }
    g.computeVertexNormals()
    parts.push(
      soft(
        g,
        (_, y) => 0.74 + 0.22 * y,
        (_, y) => Math.max(0, y - h) * 2,
      ),
    )
  }
  return merge(parts)
}

/** 巨藻的葉片和浮囊共用莖節；越接近水面，葉片越橫展。 */
export function ribbonKelpGeometry(height: number, seed: number) {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const nodes = Math.round(height * 0.65) + 3
  const phase = rand() * 6
  const stem = (t: number) =>
    new THREE.Vector3(
      height * t * (0.09 * Math.sin(t * 5 + phase) + 0.04),
      height * t,
      0.32 * Math.sin(t * 6),
    )
  const gold = new THREE.Color(0xc59c32)
  const shade: Fn = (_, y) => 0.46 + (0.54 * y) / height
  const tip: Fn = (_, y) => (0.17 * y) / height
  for (let i = 1; i <= nodes; i++) {
    const t = i / nodes,
      p = stem(t)
    parts.push(
      soft(
        limb(stem((i - 1) / nodes), p, 0.13 - 0.05 * t, 0.126 - 0.05 * t, 6),
        shade,
        tip,
        0,
        KELP,
      ),
    )
    if (i === nodes) continue
    const side = i % 2 ? 1 : -1
    const len = (1.35 + height * 0.12) * (0.7 + rand() * 0.5)
    const angle = side * (0.49 + 0.83 * t + rand() * 0.34)
    const yaw = (rand() - 0.5) * 1.1
    for (const blade of ribbon(len, 0.145 * len, 0.16 * side, 1.05, rand() * 6)) {
      blade.rotateZ(angle).rotateY(yaw).translate(p.x, p.y, p.z)
      parts.push(soft(blade, shade, tip, 0, KELP))
    }
    if (i % 3 !== 0) {
      const bulb = new THREE.SphereGeometry(0.185, 6, 4).scale(1, 1.65, 1).translate(0, 0.17, 0)
      bulb.rotateZ(angle).rotateY(yaw).translate(p.x, p.y, p.z)
      parts.push(soft(bulb, shade, tip, 0, gold))
    }
  }
  return merge(parts)
}

/** 一叢海草：許多細長的小葉帶，跟巨藻同一種質感。 */
export function ribbonGrassGeometry(seed: number, width = 1, lean = 0): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 6 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const len = 0.65 + rand() * 1.4
    for (const g of ribbon(
      len,
      (0.095 + rand() * 0.055) * width,
      lean + (i / (n - 1) - 0.5) * 1.68,
      0.6,
      rand() * 9,
    )) {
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
        (_x, y) => Math.min(1, y / 1.6) * 0.12,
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

// Rings share the profile of the playable reef. Fluting recedes behind the two
// silhouette edges, leaving the contact line untouched.
export function moundGeometry() {
  const points: THREE.Vector2[] = []
  for (let i = 0; i <= 32; i++) points.push(new THREE.Vector2(i / 32, dome(i / 32)))
  const g = new THREE.LatheGeometry(points, 48)
  const p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i)
    p.setZ(i, z * (1 + 0.05 * Math.sin(14 * Math.atan2(z, p.getX(i)) + p.getY(i) * 3)))
  }
  g.computeVertexNormals()
  return soft(
    g,
    (x, y, z) =>
      0.39 +
      0.46 * y +
      0.08 * Math.sin(14 * Math.atan2(z, x) + y * 3) +
      0.09 * Math.sin(32 * x + Math.cos(18 * y)) * Math.cos(31 * z),
    (_, y) => 0.09 * y,
  )
}
