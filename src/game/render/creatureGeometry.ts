import { gelColors, medusa } from './jelly'
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32, smoothstep } from '../sim/math'
import type { Species } from '../sim/species'
import {
  body,
  ellipsoid,
  eyes,
  fan,
  finalize,
  LIMB,
  limbPath,
  merge,
  type Paint,
  patternAt,
  rod,
  sphere,
  tri,
  tube,
  tendril,
  v3,
} from './geoParts'

/**
 * 魚以外的生物模型：鯨豚、海豹、企鵝、海獺與北極熊、海龜、鱷魚、魟、頭足類、水母、
 * 甲殼類與海馬。和魚一樣以體長 1、頭朝 +z 為準；螃蟹例外，正面朝 -x（對著鏡頭），
 * 往左右橫著走。
 */
export function buildCreatureGeometry(sp: Species): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const b = sp.body
  let scale = 1
  switch (b.kind) {
    case 'cetacean':
      cetacean(sp, parts)
      break
    case 'seal':
      if (b.variant) seal(sp, parts)
      else swimmer(sp, parts)
      break
    case 'penguin':
      swimmer(sp, parts)
      break
    case 'mammal':
      mammal(sp, parts)
      break
    case 'turtle':
      turtle(sp, parts)
      break
    case 'reptile':
      reptile(sp, parts)
      break
    case 'ray':
      ray(sp, parts)
      break
    case 'squid':
      squid(sp, parts)
      break
    case 'octopus':
      octopus(sp, parts)
      break
    case 'nautilus':
      nautilus(sp, parts)
      break
    case 'jelly':
      jelly(sp, parts)
      break
    case 'crab':
      scale = b.variant === 'horseshoe' ? horseshoe(sp, parts) : crab(sp, parts)
      break
    case 'lobster':
      lobster(sp, parts)
      break
    case 'shrimp':
      if (b.variant === 'isopod') isopod(sp, parts)
      else shrimp(sp, parts)
      break
    case 'seahorse':
      seahorse(sp, parts)
      break
    default:
      throw new Error(`沒有這種身體的模型：${b.kind}`)
  }
  const g = merge(parts, sp.key)
  if (b.kind === 'jelly') return gelColors(g, sp)
  if (scale !== 1) g.scale(scale, scale, scale)
  return g
}

type Parts = THREE.BufferGeometry[]

const col = (n: number) => new THREE.Color(n)
const BLACK = 0x0a0a0e
const IVORY = 0xf2ead6

/** 背深腹淺；花紋另外決定（不同生物對同一種花紋的解讀不一樣）。 */
function grad(sp: Species, pattern?: (ux: number, uy: number, uz: number) => boolean): Paint {
  const back = col(sp.color)
  const belly = col(sp.belly)
  const pat = col(sp.body.patternColor ?? 0)
  return (ux, uy, uz, c) => {
    c.lerpColors(belly, back, smoothstep(-0.25, 0.2, uy))
    if (pattern?.(ux, uy, uz)) c.lerp(pat, 0.85)
  }
}

/** 物種的花紋（saddle 以外照魚的畫法）。 */
function speciesPattern(sp: Species) {
  return (ux: number, uy: number, uz: number) => patternAt(sp, ux, uy, uz)
}

/** 有厚度的槳（鰭狀肢、腳蹼、頭鰭）：從 root 伸到 tip 的扁橢球。 */
function paddle(
  root: THREE.Vector3,
  tip: THREE.Vector3,
  width: number,
  thick: number,
  color: THREE.Color,
  limb: number = LIMB.limb,
): THREE.BufferGeometry {
  const d = tip.clone().sub(root)
  const g = new THREE.SphereGeometry(1, 10, 6)
  g.scale(d.length() / 2, thick, width / 2)
  g.rotateZ(Math.atan2(d.y, Math.hypot(d.x, d.z)))
  g.rotateY(Math.atan2(-d.z, d.x))
  const mid = root.clone().add(tip).multiplyScalar(0.5)
  g.translate(mid.x, mid.y, mid.z)
  return finalize(g, color, 0, 1, limb)
}

/**
 * 海龜的鰭：一整片扁槳，根部窄、中段最寬、尖端是圓頭，後緣往後彎（sweep）。
 * 用平面輪廓擠出薄薄的厚度、邊緣倒圓角；根部埋進甲殼裡就看不出接縫。
 */
function flipperBlade(
  root: THREE.Vector3,
  tip: THREE.Vector3,
  chord: number,
  thick: number,
  sweep: number,
  color: THREE.Color,
  limb: number,
  /** 末端多圓：0 是前鰭那種細長的圓尖，1 是後鰭那種短短的圓扇。 */
  round = 0,
): THREE.BufferGeometry {
  const d = tip.clone().sub(root)
  const len = d.length()
  // 輪廓照真的海龜鰭：腕部最寬（約三成長的地方），之後一路收窄到小小的圓尖，
  // 尖端不是另外接上去的一塊。前緣（迎水那側）幾乎是直的，後緣比較寬、往尖端彎進來，
  // 所以尖端偏在前緣那一側。左右兩邊的鰭轉到身體上時方向相反，前緣要跟著換邊
  const lead = d.x >= 0 ? 1 : -1
  const width = (u: number) => {
    if (u < 0.3) return chord * (0.62 + 0.38 * Math.sin((Math.PI / 2) * (u / 0.3)))
    const t = (u - 0.3) / 0.7
    // 像橢圓的末端一樣圓（不是尖的），乘上 (1 - 0.5t) 讓後段越收越細；
    // 後鰭的末端更圓、收得更少，像一把扇子
    const end = Math.sqrt(Math.max(0, 1 - t ** THREE.MathUtils.lerp(2, 3, round)))
    return chord * end * (1 - THREE.MathUtils.lerp(0.5, 0.2, round) * t)
  }
  // 前緣佔寬度的三成、後緣七成；越靠尖端前緣越直
  const front = (u: number) => width(u) * (0.32 - 0.08 * u)
  const shape = new THREE.Shape()
  const n = 28
  // 尖端附近取點密一點，圓頭才平順
  const at = (i: number) => 1 - (1 - i / n) ** 1.6
  shape.moveTo(0, -lead * (width(0) - front(0)))
  for (let i = 1; i <= n; i++) {
    const u = at(i)
    shape.lineTo(u * len, -lead * (width(u) - front(u)))
  }
  for (let i = n - 1; i >= 0; i--) {
    const u = at(i)
    shape.lineTo(u * len, lead * front(u))
  }
  const bevel = thick * 0.5
  let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-3, thick - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  })
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g = mergeVertices(g)
  // 輪廓的 y 是前後寬度（鰭的 z）、擠出方向是厚度（鰭的 y）
  g.translate(0, 0, -thick / 2)
  g.rotateX(Math.PI / 2)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const u = Math.max(0, pos.getX(i)) / len
    pos.setZ(i, pos.getZ(i) - sweep * u * u)
  }
  g.computeVertexNormals()
  g.rotateZ(Math.atan2(d.y, Math.hypot(d.x, d.z)))
  g.rotateY(Math.atan2(-d.z, d.x))
  g.translate(root.x, root.y, root.z)
  return finalize(g, color, 0, 1, limb)
}

/** 一串點連成的腳或觸手。 */
function limbs(
  parts: Parts,
  points: THREE.Vector3[],
  r0: number,
  r1: number,
  color: THREE.Color,
  role: number = LIMB.limb,
  glow = 0,
): void {
  for (const g of limbPath(points, r0, r1)) parts.push(finalize(g, color, glow, 0, role))
}

/** 身上隨機的小突起（藤壺、瘤、硬棘）。surface(rand) 回傳一個表面點與朝外的方向。 */
function bumps(
  parts: Parts,
  n: number,
  seed: number,
  surface: (r: () => number) => [THREE.Vector3, THREE.Vector3],
  size: number,
  color: THREE.Color,
  cone = false,
): void {
  const rand = mulberry32(seed)
  for (let i = 0; i < n; i++) {
    const [p, out] = surface(rand)
    if (cone)
      parts.push(finalize(rod(p, p.clone().addScaledVector(out, size * 2.5), size), color, 0))
    else parts.push(finalize(sphere(size, p.x, p.y, p.z, 6), color, 0))
  }
}

function seedOf(sp: Species): number {
  return sp.key.length * 7919 + sp.key.charCodeAt(0) * 131 + sp.key.charCodeAt(1)
}

// ───────────────────────── 鯨豚、海牛 ─────────────────────────

/** 從身體網格挖出鰭根，沿同一圈頂點長出鰭。根部和身體共用法線及動畫權重。 */
function skinFins(skin: THREE.BufferGeometry, color: THREE.Color) {
  const segments = 20
  const positions = Array.from(skin.getAttribute('position').array)
  const colors = Array.from(skin.getAttribute('color').array)
  const weights = new Array(positions.length / 3).fill(0)
  const removed = new Set<number>()
  const faces: number[] = []
  function extend(
    angle: number,
    ring: number,
    half: number,
    point: (t: number, across: number, along: number) => THREE.Vector3,
    mobile = false,
  ) {
    const index = (i: number, j: number) =>
      (ring + j) * segments + ((angle + i + segments) % segments)
    // tube 每個四邊形由兩個三角形組成，依圓周、身長方向繞行邊界。
    const edge: [number, number][] = [
      [-1, -half],
      [0, -half],
    ]
    for (let j = -half; j < half; j++) {
      removed.add(index(-1, j))
      removed.add(index(0, j))
      edge.push([1, j])
    }
    edge.push([1, half], [0, half])
    for (let j = half; j > -half; j--) edge.push([-1, j])
    let prev = edge.map(([i, j]) => index(i, j))
    for (const t of [0.16, 0.36, 0.58, 0.78, 0.92, 1]) {
      const tip = weights.length
      const next = edge.map(([i, j]) => {
        if (t === 1 && weights.length > tip) return tip
        const length = Math.hypot(i, j / half)
        const p = point(t, i / length, j / half / length)
        positions.push(p.x, p.y, p.z)
        colors.push(color.r, color.g, color.b)
        return weights.push(mobile ? t : 0) - 1
      })
      for (let i = 0; i < prev.length; i++) {
        const k = (i + 1) % prev.length
        faces.push(prev[i]!, prev[k]!, next[i]!)
        if (t < 1) faces.push(prev[k]!, next[k]!, next[i]!)
      }
      prev = next
    }
  }
  function finish() {
    const indices = skin.getIndex()!.array
    for (let i = 0; i < indices.length; i += 6) {
      if (!removed.has(indices[i]!)) for (let k = 0; k < 6; k++) faces.push(indices[i + k]!)
    }
    skin.setIndex(faces)
    skin.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    skin.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    skin.deleteAttribute('normal')
    skin.computeVertexNormals()
    const mesh = finalize(skin, null, 0, 1)
    const limb = mesh.getAttribute('aLimb')
    faces.forEach((vertex, i) => limb.setX(i, weights[vertex]))
    return mesh
  }
  return { extend, finish }
}

function cetacean(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const v = b.variant
  // 短吻鯨的吻端就是頭部；只有長吻鯨豚需要延伸出喙。
  const snout = b.snout && b.snout >= 0.06 ? b.snout : 0
  const brow = b.brow ?? 0
  const z0 = -0.5
  const z1 = 0.5 - snout
  const shape = (u: number) => {
    let s: number
    const peak = 0.58
    if (u < peak) s = 0.12 + 0.88 * Math.pow(Math.sin(((u / peak) * Math.PI) / 2), 1.3)
    else {
      const t = (u - peak) / (1 - peak)
      s = Math.sqrt(Math.max(0, 1 - Math.pow(t, v === 'sperm' ? 7 : v === 'baleen' ? 2.6 : 2.2)))
    }
    return u < 0.04 ? (s * u) / 0.04 : s
  }
  const profile = (u: number) => {
    const s = shape(u)
    const narrow = u < 0.35 ? 0.4 + 0.6 * (u / 0.35) : 1
    const melon = 1 + brow * 0.35 * smoothstep(0.7, 0.95, u)
    const jaw = v === 'sperm' && u > 0.6 ? 0.7 : 0.92
    // 鬚鯨的上顎寬扁，頭頂往吻端逐漸降低。
    const crown = v === 'baleen' ? 1 - 0.42 * smoothstep(0.72, 1, u) : 1
    return [W * s * narrow, H * s * melon * crown, H * s * jaw] as const
  }
  const pat = col(b.patternColor ?? 0)
  const back = col(sp.color)
  const belly = col(sp.belly)
  const paint: Paint = (ux, uy, uz, c) => {
    c.lerpColors(belly, back, smoothstep(-0.22, 0.15, uy))
    // 鬚鯨喉部的褶溝
    if (v === 'baleen' && uy < -0.12 && uz > 0.05 && Math.sin(ux * 140) > 0.5)
      c.multiplyScalar(0.82)
    if (b.pattern === 'saddle') {
      // 鯨豚的「鞍斑」畫成身側的色塊（真海豚的沙漏紋、白腰鼠海豚的白腰）
      if (uy > -0.2 && uy < 0.12 && uz > -0.2 && uz < 0.25 && Math.abs(ux) > 0.15) c.lerp(pat, 0.85)
    } else if (patternAt(sp, ux, uy, uz)) c.lerp(pat, 0.8)
    // 嘴縫沿著吻部表面著色，避免另外一片幾何穿出皮膚。
    if (uz > (snout ? 0.24 : 0.31) && Math.abs(uy) < 0.001) c.multiplyScalar(0.55)
  }
  // 從額頭到吻端共用一張網格，沿用身體的背腹配色，避免獨立喙的接縫。
  const headProfile = (u: number) => {
    const t = u / (1 - snout)
    if (!snout || t <= 0.9) return profile(t)
    const [width, upper, lower] = profile(Math.min(t, 1))
    const blend = smoothstep(0.9, 1, t)
    const tip = Math.sqrt(Math.max(0, 1 - smoothstep(0.982, 1, u)))
    const taper = (1 - 0.48 * smoothstep(1 - snout, 1, u)) * tip
    return [
      width * (1 - blend) + W * 0.32 * taper * blend,
      upper * (1 - blend) + H * 0.19 * taper * blend,
      lower * (1 - blend) + H * 0.21 * taper * blend,
      -H * 0.21 * blend,
    ] as const
  }
  const zAt = (u: number) => z0 + (z1 - z0) * u
  const rings = 48
  const skin = body(z0, 0.5, rings, headProfile, paint, 20)
  const ringAt = (u: number) => Math.round((Math.acos(1 - 2 * (zAt(u) - z0)) * rings) / Math.PI)
  const fins = skinFins(skin, col(sp.fin))
  if (b.dorsal > 0) {
    const u = v === 'baleen' ? 0.31 : 0.46
    const h = b.dorsal
    const top = profile(u)[1]
    const chord = Math.min(0.086, 0.03 + h * 0.31) * (1 - snout)
    fins.extend(5, ringAt(u), h > 0.15 ? 4 : 2, (t, across, along) =>
      v3(
        across * W * 0.15 * (1 - t),
        top + h * t,
        zAt(u) - h * 0.41 * t ** 1.6 + chord * along * (1 - t) ** 0.72,
      ),
    )
  }
  for (const side of [-1, 1]) {
    if (b.limb) {
      const length = b.limb
      const [w, , lower] = profile(0.72)
      fins.extend(
        side > 0 ? 19 : 11,
        ringAt(0.72),
        2,
        (t, across, along) =>
          v3(
            side * (w * 0.92 + length * 0.52 * t),
            -lower * 0.34 - length * 0.49 * t + side * across * H * 0.13 * (1 - t),
            zAt(0.72) - length * (0.4 * t + 0.33 * t * t) + along * 0.052 * Math.sqrt(1 - t * t),
          ),
        true,
      )
    }
    if (b.tailShape !== 'round') {
      const tail = b.tail
      fins.extend(side > 0 ? 0 : 10, 5, 4, (t, across, along) =>
        v3(
          side * tail * t,
          side * across * H * 0.12 * (1 - t * t) + tail * 0.06 * t * t,
          z0 + 0.03 - tail * (0.15 * t + 0.54 * t * t) + along * tail * 0.28 * (1 - t ** 3),
        ),
      )
    }
  }
  parts.push(fins.finish())

  // 獨角鯨的長牙
  if (b.bill) {
    parts.push(
      finalize(
        rod(v3(0, -H * 0.05, z1 - 0.02), v3(0.01, 0.02, z1 + b.bill), 0.014, 0.002, 6),
        col(IVORY),
        0,
        1,
      ),
    )
  }
  if (b.tailShape === 'round') {
    parts.push(
      paddle(
        v3(0, 0, z0 + 0.02),
        v3(0, 0, z0 - b.tail),
        b.tail * 0.9,
        0.012,
        col(sp.fin),
        LIMB.body,
      ),
    )
  }
  // 眼睛與虎鯨的眼斑
  const eu = v === 'sperm' ? 0.78 : 0.85
  const ez = zAt(eu)
  const [ew, eh] = profile(eu)
  const ey = v === 'sperm' ? -eh * 0.2 : -eh * 0.05
  const ex = ew * Math.sqrt(Math.max(0, 1 - (ey / eh) ** 2))
  parts.push(...eyes(ex * 0.92, ey, ez, 0.012 + H * 0.06, 0x1a1a1e))
  if (b.eyePatch !== undefined) {
    for (const s of [1, -1])
      parts.push(
        finalize(
          ellipsoid(0.012, eh * 0.22, H * 0.55, s * ex * 0.9, ey + eh * 0.35, ez - H * 0.55),
          col(b.eyePatch),
          0,
        ),
      )
  }
  // 藤壺、瘤
  if (b.spikes) {
    bumps(
      parts,
      b.spikes,
      seedOf(sp),
      (r) => {
        const u = 0.35 + r() * 0.62
        const a = 0.25 + r() * 2.6
        const [hw, hu] = profile(u)
        const n = v3(Math.cos(a), Math.sin(a), 0)
        return [v3(n.x * hw * 0.95, n.y * hu * 0.95, zAt(u)), n]
      },
      0.012 + H * 0.05,
      col(b.patternColor ?? sp.belly),
    )
  }
}

// ───────────────────────── 海豹、海獅、海象 ─────────────────────────

function seal(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const snout = b.snout ?? 0
  const z0 = -0.42
  const z1 = 0.5 + snout
  const neck = 0.78
  const headY = (u: number) => H * 0.18 * smoothstep(0.65, 1, u)
  const profile = (u: number) => {
    let s: number
    if (u < 0.5) s = 0.22 + 0.78 * Math.sin(((u / 0.5) * Math.PI) / 2)
    else if (u < neck) s = 1 - 0.32 * smoothstep(0.5, neck, u)
    else {
      const t = (u - neck) / (1 - neck)
      s = 0.68 * Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.2 * Math.sin(t * Math.PI))
    }
    if (u < 0.05) s *= u / 0.05
    const brow = 1 + (b.brow ?? 0) * 0.3 * smoothstep(0.8, 0.95, u)
    return [W * s, H * s * brow, H * s * 0.9, headY(u)] as const
  }
  parts.push(finalize(body(z0, z1, 26, profile, grad(sp, speciesPattern(sp)), 18), null, 0, 1))
  const zAt = (u: number) => z0 + (z1 - z0) * u
  const fin = col(sp.fin)

  // 鼻頭、眼睛
  const hy = headY(1)
  parts.push(finalize(sphere(0.012 + H * 0.07, 0, hy + H * 0.02, z1 - 0.012), col(BLACK), 0))
  const eu = 0.9
  const [ew, eh] = profile(eu)
  parts.push(...eyes(ew * 0.72, headY(eu) + eh * 0.35, zAt(eu), H * 0.18, BLACK))
  // 海象的長牙與鬍鬚墊
  if (b.bill) {
    for (const s of [1, -1]) {
      const from = v3(s * W * 0.18, hy - H * 0.35, z1 - 0.05)
      parts.push(
        finalize(
          rod(from, v3(s * W * 0.22, from.y - b.bill, z1 - 0.01), 0.018, 0.005, 6),
          col(IVORY),
          0,
          1,
        ),
      )
    }
    parts.push(
      finalize(
        ellipsoid(W * 0.42, H * 0.32, H * 0.3, 0, hy - H * 0.12, z1 - 0.06),
        col(sp.belly),
        0,
        1,
      ),
    )
  }
  // 後鰭：往後張開的兩片扇子，左右擺動划水
  for (const s of [1, -1]) {
    const root = v3(s * W * 0.12, 0, z0 + 0.02)
    parts.push(
      fan(root, v3(s * W * 0.3, H * 0.7, z0 - 0.17), v3(s * W * 0.3, -H * 0.55, z0 - 0.17), 4, fin),
    )
  }
  // 前鰭
  const limb = b.limb ?? 0.15
  const fu = 0.62
  const [fw, , fl] = profile(fu)
  for (const s of [1, -1]) {
    const root = v3(s * fw * 0.8, -fl * 0.45, zAt(fu))
    const tip = v3(s * (fw * 0.8 + limb * 0.3), -fl * 0.45 - limb * 0.65, zAt(fu) - limb * 0.45)
    parts.push(paddle(root, tip, limb * 0.4, 0.012, fin))
  }
  if (b.spikes) {
    bumps(
      parts,
      b.spikes,
      seedOf(sp),
      (r) => {
        const u = 0.55 + r() * 0.3
        const a = r() * Math.PI * 2
        const [hw, hu, hl] = profile(u)
        const n = v3(Math.cos(a), Math.sin(a), 0)
        return [v3(n.x * hw, headY(u) + n.y * (n.y > 0 ? hu : hl), zAt(u)), n]
      },
      0.012 + H * 0.04,
      col(sp.color).multiplyScalar(0.85),
    )
  }
}

// 同一圈輪廓從腳端延伸到吻端，前後鰭沿身體的網格開口長出來。
function swimmer(sp: Species, parts: Parts) {
  const bird = sp.body.kind === 'penguin',
    b = sp.body,
    key = sp.key
  const H = b.height * (bird ? 0.85 : 0.88),
    W = b.width * 0.86
  const royal = key === 'emperor-penguin' || key === 'king-penguin'
  const leopard = key === 'leopard-seal'
  const headZ = bird ? 0.5 - (b.beak ?? 0.12) : 0.5
  const start = bird ? -0.45 : -0.35
  const z = (u: number) => start + (headZ - start) * u
  const lift = (u: number) => H * (bird ? 0.28 : 0.19) * smoothstep(0.62, 0.88, u)
  const outline = bird
    ? [0.02, 0.29, 0.52, 0.72, 0.87, 0.97, 1, 0.98, 0.9, 0.76, 0.59, 0.54, 0.61, 0.52, 0]
    : [0.04, 0.32, 0.49, 0.68, 0.82, 0.94, 1, 0.99, 0.91, 0.78, 0.62, 0.53, 0.6, 0.47, 0]
  const radius = (u: number) => {
    const v = u * (outline.length - 1),
      i = Math.min(outline.length - 2, Math.floor(v))
    const at = (j: number) => outline[Math.max(0, Math.min(outline.length - 1, j))]!
    const t = v - i
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2)
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)))
  }
  const rings: [number, number, number, number, number][] = []
  for (let i = 0; i <= 56; i++) {
    const u = i / 56,
      r = radius(u)
    rings.push([lift(u), z(u), W * r, H * r, H * r * 0.95])
  }
  if (bird) {
    rings.pop()
    rings.push(
      [lift(1), headZ, 0.033, 0.029, 0.026],
      [lift(1) - 0.003, 0.46, 0.015, 0.013, 0.014],
      [lift(1) - 0.012, 0.5, 0.001, 0.001, 0.001],
    )
  }
  const back = col(sp.color),
    belly = col(sp.belly),
    ink = col(b.patternColor ?? BLACK)
  if (key === 'elephant-seal') {
    for (let i = 51; i < 56; i++) {
      const ring = rings[i]!
      ring[3] += Math.sin(((i - 50) * Math.PI) / 6) * 0.039
      ring[0] -= 0.024 * smoothstep(52, 55, i)
    }
  }
  const skin = tube(rings, () => {}, 20),
    c = skin.getAttribute('color')
  for (let i = 0; i < c.count; i++) {
    const row = Math.floor(i / 20),
      u = row / 56,
      y = Math.sin(((i % 20) * Math.PI) / 10)
    const tone = back.clone()
    if (bird) {
      if (y < 0.04 - 0.4 * smoothstep(0.63, 0.87, u) && u < 0.84) tone.copy(belly)
      if (royal) {
        const patch = Math.hypot((u - 0.777) / 0.077, (y + 0.12) / 0.6)
        tone.lerp(ink, 1 - smoothstep(0.66, 1.12, patch))
        if (u > 0.58 && u < 0.8 && y < -0.32) tone.lerp(ink, smoothstep(0.58, 0.8, u) * 0.9)
      }
      if (key === 'gentoo' && u > 0.81 && u < 0.89 && y > 0.17) tone.copy(belly)
      if (key === 'chinstrap' && u > 0.76 && y < 0.3 && !(u > 0.817 && u < 0.85 && y < -0.3))
        tone.copy(belly)
      if (
        key === 'humboldt-penguin' &&
        ((u > 0.67 && u < 0.73 && y < 0.25) || (y < -0.1 && patternAt(sp, 0.3, y * 0.4, u - 0.5)))
      )
        tone.copy(back)
      if (row >= 56) tone.copy(royal ? (y < 0 ? col(0xf78633) : back) : ink)
    } else {
      tone.lerp(belly, smoothstep(0.48, -0.78, y))
      if (
        b.pattern === 'spots' &&
        patternAt(sp, Math.cos(((i % 20) * Math.PI) / 10) * 0.34, y * 0.45, u - 0.5)
      )
        tone.lerp(ink, 0.73)
      if (key === 'harp-seal' && (u > 0.8 || Math.abs(y - 0.06 - 8 * (u - 0.46) ** 2) < 0.35))
        tone.lerp(ink, 0.95)
      if (u > 0.95 && y < 0.2) tone.lerp(belly, 0.58)
    }
    c.setXYZ(i, tone.r, tone.g, tone.b)
  }
  const fins = skinFins(skin, col(sp.fin))
  for (const side of [-1, 1]) {
    const reach = bird ? 0.22 : leopard ? 0.2 : 0.135
    fins.extend(
      side === 1 ? 19 : 11,
      35,
      4,
      (t, a, l) => {
        const taper = Math.sqrt(1 - t * t)
        return v3(
          side * (W * 0.85 + reach * t),
          lift(0.625) - H * 0.31 - reach * 0.37 * t + 0.021 * a * side * taper,
          z(0.625) - reach * (0.45 * t + 0.46 * t * t) + 0.064 * l * taper,
        )
      },
      true,
    )
    fins.extend(side === 1 ? 0 : 10, 3, 2, (t, a, l) => {
      const width = Math.sin(Math.PI * t * 0.88)
      return v3(
        side * (W * 0.23 + t * (bird ? 0.05 : 0.087) + 0.029 * l * width),
        a * side * (bird ? 0.014 : 0.047) * width - (bird ? 0.052 : 0.01) * t,
        start + 0.045 - t * (bird ? 0.125 : 0.203) + l * 0.028 * width,
      )
    })
  }
  parts.push(fins.finish())
  const eu = 0.88,
    ew = W * radius(eu),
    ey = lift(eu) + H * 0.13
  parts.push(...eyes(ew * 0.94, ey, z(eu), bird ? 0.027 : 0.029, 0xfff6df))
  if (bird && b.crest) {
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++)
        parts.push(
          finalize(
            tendril(
              [
                v3(side * ew * 0.79, ey + 0.02, z(eu) + 0.02),
                v3(side * ew, ey + 0.052, z(eu) - 0.03),
                v3(side * ew * 1.3, ey + 0.048 + k * 0.016, z(eu) - b.crest * 0.73),
              ],
              (u) => 0.009 * (1 - u),
              10,
              5,
            ),
            col(0xffce30),
            0,
          ),
        )
  }
  if (!bird) {
    const hy = lift(1)
    parts.push(finalize(ellipsoid(0.029, 0.016, 0.019, 0, hy + 0.008, 0.493), col(BLACK), 0))
    for (const side of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const a = v3(side * 0.029, hy - 0.012, 0.478 - i * 0.005)
        parts.push(
          finalize(
            tendril(
              [
                a,
                v3(side * 0.057, hy - 0.015, 0.484),
                v3(side * (0.079 + i * 0.006), hy - 0.045 + i * 0.012, 0.51 - i * 0.01),
              ],
              (u) => 0.002 * (1 - u),
              7,
              4,
            ),
            col(IVORY),
            0,
          ),
        )
      }
  }
}

// ───────────────────────── 海獺、北極熊 ─────────────────────────

function mammal(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const bear = b.variant === 'bear'
  const z0 = bear ? -0.4 : -0.32
  const z1 = bear ? 0.22 : 0.25
  const profile = (u: number) => {
    const s = Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), 0.5)
    return [W * s, H * s, H * s * 0.95] as const
  }
  parts.push(finalize(body(z0, z1, 20, profile, grad(sp), 16), null, 0, 1))
  const fur = col(sp.color)
  // 海獺年紀大頭會變白
  const headColor = !bear && b.patternColor !== undefined ? col(b.patternColor) : fur
  const hr = H * (bear ? 0.8 : 0.9)
  const hz = z1 + hr * 0.55
  const hy = H * (bear ? 0.3 : 0.25)
  parts.push(finalize(ellipsoid(hr * 0.9, hr, hr * 1.1, 0, hy, hz), headColor, 0, 1))
  const snout = b.snout ?? 0.02
  const sz = hz + hr * 0.9 + snout * 0.3
  parts.push(
    finalize(
      ellipsoid(hr * 0.45, hr * 0.42, hr * 0.45 + snout * 0.6, 0, hy - hr * 0.2, sz),
      headColor,
      0,
      1,
    ),
  )
  parts.push(
    finalize(sphere(hr * 0.16, 0, hy - hr * 0.05, sz + hr * 0.4 + snout * 0.55), col(BLACK), 0),
  )
  parts.push(...eyes(hr * 0.45, hy + hr * 0.3, hz + hr * 0.75, hr * 0.13, BLACK))
  for (const s of [1, -1])
    parts.push(
      finalize(sphere(hr * 0.22, s * hr * 0.6, hy + hr * 0.85, hz - hr * 0.1), headColor, 0, 1),
    )
  // 四隻腳
  const limb = b.limb ?? 0.12
  for (const z of [z1 - 0.08, z0 + 0.1]) {
    for (const s of [1, -1]) {
      const p0 = v3(s * W * 0.55, -H * 0.3, z)
      const p1 = v3(s * W * 0.65, -H * 0.4 - limb * 0.55, z - 0.02)
      const p2 = v3(s * W * 0.65, -H * 0.45 - limb, z + 0.02)
      limbs(parts, [p0, p1, p2], H * 0.32, H * 0.25, fur)
      parts.push(
        finalize(
          ellipsoid(H * 0.28, H * 0.14, H * 0.36, p2.x, p2.y, p2.z + H * 0.1),
          fur,
          0,
          1,
          LIMB.limb,
        ),
      )
    }
  }
  // 尾巴
  if (b.tail > 0.1) {
    parts.push(
      finalize(
        rod(v3(0, 0, z0 + 0.04), v3(0, -H * 0.1, z0 - b.tail - 0.05), H * 0.5, H * 0.15, 8),
        fur,
        0,
        1,
      ),
    )
  } else {
    parts.push(finalize(sphere(H * 0.25, 0, H * 0.2, z0 - 0.01), fur, 0, 1))
  }
}

// ───────────────────────── 海龜 ─────────────────────────

function turtle(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const leather = b.variant === 'leatherback'
  const L = leather ? 0.46 : 0.4
  const shell = col(sp.color)
  const belly = col(sp.belly)
  const pat = col(b.patternColor ?? 0)
  const skin = col(sp.fin)

  // 背甲：上半個扁橢球；革龜有縱稜
  const dome = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2)
  dome.scale(W, H * 1.25, L)
  const dp = dome.getAttribute('position')
  const dc = new Float32Array(dp.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i)
    const y = dp.getY(i)
    const z = dp.getZ(i)
    // 革龜的背往後收成尖尾
    if (leather && z < 0) dp.setX(i, x * (1 + (z / L) * 0.45))
    c.copy(shell)
    const ux = x / W / 2
    const uy = y / (H * 1.25) / 2
    const uz = z / L / 2
    if (leather) {
      const ang = Math.atan2(x, y)
      if (Math.abs(Math.sin(ang * 3.5)) < 0.12) c.multiplyScalar(0.7)
      else if (patternAt(sp, ux, uy, uz)) c.lerp(pat, 0.7)
    } else {
      // 盾片：一格一格的紋路
      if (Math.abs(Math.sin(x * 22)) < 0.12 || Math.abs(Math.sin(z * 18 + Math.sin(x * 8))) < 0.1)
        c.multiplyScalar(0.72)
      if (patternAt(sp, ux, uy, uz)) c.lerp(pat, 0.6)
    }
    c.lerp(belly, smoothstep(0.25, 0, uy) * 0.35)
    dc.set([c.r, c.g, c.b], i * 3)
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3))
  dome.computeVertexNormals()
  parts.push(finalize(dome, null, 0, 1))
  // 腹甲
  const plastron = new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  plastron.scale(W * 0.96, H * 0.4, L * 0.96)
  parts.push(finalize(plastron, belly, 0, 1))

  // 頭和脖子
  const hz = L + H * 0.55
  parts.push(finalize(ellipsoid(H * 0.42, H * 0.38, H * 0.5, 0, -H * 0.05, L - 0.02), skin, 0, 1))
  parts.push(finalize(ellipsoid(H * 0.55, H * 0.5, H * 0.7 + (b.snout ?? 0), 0, 0, hz), skin, 0, 1))
  parts.push(...eyes(H * 0.42, H * 0.12, hz + H * 0.2, 0.015 + H * 0.06, 0x1a1a1a))
  // 鰭狀肢：前肢又長又大，像翅膀一樣往後掠；後肢小、像舵。
  // 每片鰭都是一整片漸細的槳，根部埋在甲殼裡，看不到接縫
  const limb = b.limb ?? 0.3
  for (const s of [1, -1]) {
    parts.push(
      flipperBlade(
        v3(s * W * 0.45, -H * 0.14, L * 0.5),
        v3(s * (W * 0.95 + limb * 0.45), -H * 0.5, L * 0.4 - limb * 0.95),
        limb * 0.34,
        0.022,
        limb * 0.25,
        skin,
        LIMB.frontFlipper,
      ),
    )
    parts.push(
      flipperBlade(
        v3(s * W * 0.4, -H * 0.12, -L * 0.6),
        v3(s * (W * 0.8 + limb * 0.2), -H * 0.3, -L * 0.8 - limb * 0.35),
        limb * 0.24,
        0.018,
        limb * 0.06,
        skin,
        LIMB.limb,
        1,
      ),
    )
  }
  parts.push(
    finalize(rod(v3(0, 0, -L * 0.9), v3(0, -H * 0.1, -L - 0.06), H * 0.18, 0.004, 5), skin, 0, 1),
  )
}

// ───────────────────────── 鱷魚、海鬣蜥 ─────────────────────────

function reptile(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const croc = b.variant === 'croc'
  const tailFrac = b.tail
  const z0 = -0.5
  const z1 = 0.5
  const profile = (u: number) => {
    let s: number
    let side = 1
    if (u < tailFrac) {
      s = 0.06 + 0.94 * Math.pow(u / tailFrac, 1.1)
      // 鱷魚的尾巴左右扁
      if (croc) side = 0.55 + 0.45 * (u / tailFrac)
    } else if (u < 0.75) s = 1
    else if (croc) {
      const t = (u - 0.75) / 0.25
      // 寬扁的長吻
      s = 1 - 0.45 * smoothstep(0, 0.35, t) - 0.2 * t
      if (u > 0.98) s *= (1 - u) / 0.02
      side = 1 + 0.1 * t
      return [W * s * side, H * s * 0.7, H * s * 0.6] as const
    } else {
      const t = (u - 0.75) / 0.25
      s = Math.sqrt(Math.max(0, 1 - t * t)) * (0.8 + 0.2 * (1 - t))
    }
    return [W * s * side, H * s, H * s * 0.8] as const
  }
  parts.push(finalize(body(z0, z1, 30, profile, grad(sp, speciesPattern(sp)), 16), null, 0, 1))
  const zAt = (u: number) => z0 + (z1 - z0) * u
  const skin = col(sp.color)
  // 背上的稜鱗或硬刺
  const n = b.spikes ?? 0
  const ridge = croc ? col(sp.color).multiplyScalar(0.75) : col(sp.fin)
  for (let i = 0; i < n; i++) {
    const u = 0.15 + (i / Math.max(1, n - 1)) * 0.65
    const [hw, hu] = profile(u)
    const rows = croc ? [-0.35, 0.35] : [0]
    for (const r of rows) {
      const p = v3(r * hw, hu * 0.92, zAt(u))
      const len = croc ? H * 0.25 : H * (0.4 + 0.5 * Math.sin(Math.PI * u))
      parts.push(
        finalize(
          rod(p, v3(p.x, p.y + len, p.z - len * 0.4), H * (croc ? 0.14 : 0.1), 0, 4),
          ridge,
          0,
        ),
      )
    }
  }
  // 四隻腳往兩側撐開
  const limb = b.limb ?? 0.15
  for (const u of [0.72, tailFrac + 0.04]) {
    const [hw] = profile(u)
    for (const s of [1, -1]) {
      const z = zAt(u)
      const p0 = v3(s * hw * 0.7, -H * 0.3, z)
      const p1 = v3(s * (hw + limb * 0.6), -H * 0.35, z + 0.02)
      const p2 = v3(s * (hw + limb * 0.7), -H * 0.45 - limb * 0.5, z - 0.03)
      limbs(parts, [p0, p1, p2], H * 0.32, H * 0.2, skin)
    }
  }
  // 眼睛：鱷魚的眼睛長在頭頂
  const eu = croc ? 0.8 : 0.88
  const [ew, eh] = profile(eu)
  if (croc) {
    for (const s of [1, -1])
      parts.push(finalize(sphere(H * 0.28, s * ew * 0.45, eh * 0.85, zAt(eu)), skin, 0, 1))
    parts.push(...eyes(ew * 0.5, eh * 1.05, zAt(eu) + 0.01, H * 0.16, 0xd8c040))
  } else parts.push(...eyes(ew * 0.75, eh * 0.35, zAt(eu), H * 0.2, 0x8a2a1a))
  // 牙齒
  if (b.fangs) {
    for (let i = 0; i < 6; i++) {
      const u = 0.83 + i * 0.025
      const [hw, , hl] = profile(u)
      for (const s of [1, -1]) {
        const p = v3(s * hw * 0.95, -hl * 0.15, zAt(u))
        parts.push(finalize(rod(p, v3(p.x, p.y - b.fangs * 3, p.z), 0.006, 0, 4), col(IVORY), 0))
      }
    }
  }
}

// ───────────────────────── 魟、鰩 ─────────────────────────

function ray(sp: Species, parts: Parts): void {
  const b = sp.body
  const v = b.variant
  const k = Math.min(1, 1 / (2 * b.width))
  const Wk = b.width * k
  const Hk = b.height * k * 1.3
  const round = v === 'stingray'
  const Lh = Wk * (v === 'manta' ? 0.5 : round ? 0.92 : 0.62)
  const tw = round ? 0 : -0.15
  const halfW = (t: number) => {
    if (round) return Wk * Math.pow(Math.max(0, 1 - t * t), 0.55)
    if (t >= tw) {
      const r = (t - tw) / (1 - tw)
      return Math.max(
        Wk * Math.pow(Math.max(0, 1 - Math.pow(r, 1.5)), 0.75),
        Wk * 0.2 * Math.sqrt(Math.max(0, 1 - t * t)),
      )
    }
    const r = (tw - t) / (1 + tw)
    return Wk * Math.pow(Math.max(0, 1 - Math.pow(r, 0.8)), 1.3)
  }
  const thick = (t: number, s: number) =>
    Hk * Math.pow(Math.max(0, 1 - s * s), 0.7) * (0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - t * t)))
  const top = col(sp.color)
  const bottom = col(sp.belly)
  const pat = col(b.patternColor ?? 0)
  const bellySpots = v === 'manta' && b.pattern === 'spots'
  const paintTop = (x: number, z: number, c: THREE.Color) => {
    c.copy(top)
    const ux = x / Wk / 2
    const uz = z / Lh / 2
    if (b.pattern === 'saddle') {
      // 鬼蝠魟背上的白色肩斑
      if (Math.abs(ux) > 0.1 && Math.abs(ux) < 0.32 && uz > -0.05 && uz < 0.3) c.lerp(pat, 0.9)
    } else if (!bellySpots && patternAt(sp, ux * 1.4, 0.3, uz)) c.lerp(pat, 0.85)
  }
  const paintBottom = (x: number, z: number, c: THREE.Color) => {
    c.copy(bottom)
    if (bellySpots && patternAt(sp, (x / Wk) * 0.7, 0.3, (z / Lh) * 0.5)) c.lerp(pat, 0.85)
  }
  // 上下兩片曲面在邊緣接起來
  const NZ = 26
  const NX = 18
  const pos: number[] = []
  const cols: number[] = []
  const c = new THREE.Color()
  const grid = (sign: 1 | -1) => {
    const P: THREE.Vector3[][] = []
    for (let j = 0; j <= NZ; j++) {
      const t = -1 + (2 * j) / NZ
      const z = t * Lh + Lh * 0.1
      const w = halfW(t)
      const row: THREE.Vector3[] = []
      for (let i = 0; i <= NX; i++) {
        const s = -1 + (2 * i) / NX
        const y = sign > 0 ? thick(t, s) : -thick(t, s) * 0.45
        row.push(v3(s * w, y, z))
      }
      P.push(row)
    }
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const quad = [P[j]![i]!, P[j]![i + 1]!, P[j + 1]![i + 1]!, P[j + 1]![i]!]
        const order = sign > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]
        for (const o of order) {
          const p = quad[o]!
          pos.push(p.x, p.y, p.z)
          if (sign > 0) paintTop(p.x, p.z, c)
          else paintBottom(p.x, p.z, c)
          cols.push(c.r, c.g, c.b)
        }
      }
    }
  }
  grid(1)
  grid(-1)
  const disc = new THREE.BufferGeometry()
  disc.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  disc.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  disc.computeVertexNormals()
  parts.push(finalize(disc, null, 0, 1))

  const front = Lh * 1.1
  const back = -Lh * 0.9
  const fin = col(sp.fin)
  // 鴨嘴般的頭（鷂鱝、牛鼻鱝）
  if (b.snout) {
    parts.push(
      finalize(
        ellipsoid(
          Wk * 0.1,
          Hk * 0.75,
          b.snout * k * 0.6 + 0.03,
          0,
          Hk * 0.1,
          front + b.snout * k * 0.25,
        ),
        top,
        0,
        1,
      ),
    )
  }
  // 鬼蝠魟的頭鰭
  if (b.horns) {
    for (const s of [1, -1])
      parts.push(
        paddle(
          v3(s * Wk * 0.17, 0, front - 0.03),
          v3(s * Wk * 0.15, -Hk * 0.4, front + b.horns * k),
          b.horns * k * 0.25,
          0.012,
          top,
          LIMB.body,
        ),
      )
  }
  // 眼睛：魟在背上，鬼蝠魟在頭的兩側
  if (v === 'manta') parts.push(...eyes(Wk * 0.19, 0, front - 0.04, 0.012 + Hk * 0.1, 0x1a1a1a))
  else parts.push(...eyes(Wk * 0.1, thick(0.7, 0.3) * 0.95, Lh * 0.8, 0.014 + Hk * 0.12, 0x2a2a20))
  // 粗尾巴（電鰩、扁鯊）或鞭狀尾
  if (b.tail > 0.1 && (b.whip ?? 0) < 0.2) {
    const end = back - b.tail * k * 1.6
    parts.push(
      finalize(rod(v3(0, 0, back + 0.04), v3(0, 0, end), Hk * 0.55, Hk * 0.2, 8), top, 0, 1),
    )
    parts.push(
      tri(
        v3(0, 0, end + 0.03),
        v3(0, b.tail * k * 0.35, end - b.tail * k * 0.3),
        v3(0, -b.tail * k * 0.25, end - b.tail * k * 0.2),
        fin,
      ),
    )
    if (b.dorsal > 0) {
      for (const f of [0.3, 0.6]) {
        const z = back + (end - back) * f
        parts.push(
          tri(
            v3(0, Hk * 0.4, z + 0.03),
            v3(0, Hk * 0.4 + b.dorsal * k, z - 0.02),
            v3(0, Hk * 0.3, z - 0.05),
            fin,
          ),
        )
      }
    }
  } else {
    const whip = Math.max(0.15, b.whip ?? 0.3) * k
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 5; i++) pts.push(v3(0, 0, back - whip * (i / 5)))
    limbs(parts, pts, Hk * 0.3, 0.003, top)
    if (b.dorsal > 0)
      parts.push(
        tri(
          v3(0, Hk * 0.3, back + 0.02),
          v3(0, Hk * 0.3 + b.dorsal * k, back - 0.03),
          v3(0, Hk * 0.2, back - 0.06),
          top,
        ),
      )
    // 魟的尾刺
    if (sp.traits?.includes('venom')) {
      const p = v3(0, Hk * 0.15, back - whip * 0.3)
      parts.push(finalize(rod(p, v3(0, Hk * 0.2, p.z - whip * 0.2), 0.008, 0, 4), col(IVORY), 0))
    }
  }
  if (b.spikes) {
    for (let i = 0; i < b.spikes; i++) {
      const z = Lh * 0.5 - i * 0.04
      const p = v3(0, thick(z / Lh, 0) * 0.95, z)
      parts.push(finalize(rod(p, v3(0, p.y + 0.025, p.z - 0.01), 0.008, 0, 4), col(sp.belly), 0))
    }
  }
}

// ───────────────────────── 魷魚、烏賊 ─────────────────────────

/** 從頭部往後拖的一圈腕足；mid 是腕足長度的倍數，回傳每隻腕足的節點（網膜要用）。 */
function arms(
  parts: Parts,
  n: number,
  z: number,
  rx: number,
  ry: number,
  len: number,
  r0: number,
  color: THREE.Color,
  spread = 0.4,
  y0 = 0,
): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3
    const L = len * (0.85 + (0.15 * ((i * 7) % 3)) / 2)
    const pts: THREE.Vector3[] = []
    for (let k = 0; k <= 4; k++) {
      const f = k / 4
      const r = 1 + spread * f * 2
      pts.push(v3(Math.cos(a) * rx * r, y0 + Math.sin(a) * ry * r - f * f * L * 0.15, z - L * f))
    }
    // 末端往上捲
    pts[4]!.y += L * 0.08
    limbs(parts, pts, r0, 0.004, color)
    out.push(pts)
  }
  return out
}

function squid(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const v = b.variant
  const limb = b.limb ?? 0.4
  const skin = col(sp.color)
  const armColor = skin.clone().lerp(col(sp.belly), 0.25)
  const paint = grad(sp, speciesPattern(sp))
  const bigfin = v === 'bigfin'
  const mantleEnd = v === 'cuttlefish' ? 0.42 : v === 'bobtail' ? 0.24 : bigfin ? 0.22 : 0.5
  // 外套膜：尖端朝前（魷魚倒著游），開口在頭那一側
  const prof = (u: number) => {
    let r: number
    if (v === 'cuttlefish')
      r = Math.sqrt(Math.max(0, 1 - u * u)) * (0.8 + 0.2 * Math.sin(u * Math.PI))
    else if (v === 'bobtail') r = Math.sqrt(Math.max(0, 1 - u * u)) * 0.95 + 0.05
    else r = (0.8 + 0.2 * smoothstep(0, 0.2, u)) * (1 - Math.pow(u, 2.5))
    if (u > 0.985) r *= (1 - u) / 0.015
    return [W * r, H * r, H * r * 0.95] as const
  }
  parts.push(finalize(body(-0.02, mantleEnd, 18, prof, paint, 16), null, 0, 1))
  // 頭
  const hz = -0.07
  parts.push(finalize(ellipsoid(W * 0.72, H * 0.68, 0.08, 0, 0, hz), skin, 0, 1))
  const eyeR = Math.min(0.07, (0.02 + H * 0.16) * (b.eyeScale ?? 1))
  parts.push(...eyes(W * 0.66, H * 0.08, hz + 0.01, eyeR, 0xf2f2e8))
  // 鰭
  const finCol = skin.clone().lerp(col(sp.fin), 0.4)
  if (v === 'cuttlefish') {
    // 沿著整個外套膜的裙邊
    for (const s of [1, -1]) {
      const v2: number[] = []
      for (let i = 0; i < 10; i++) {
        const u0 = i / 10
        const u1 = (i + 1) / 10
        const [w0] = prof(u0)
        const [w1] = prof(u1)
        const z0 = -0.02 + (mantleEnd + 0.02) * u0
        const z1 = -0.02 + (mantleEnd + 0.02) * u1
        const o = 0.03 + W * 0.18
        v2.push(
          s * w0 * 0.9,
          -H * 0.15,
          z0,
          s * (w0 + o),
          -H * 0.1,
          z0,
          s * w1 * 0.9,
          -H * 0.15,
          z1,
        )
        v2.push(s * (w0 + o), -H * 0.1, z0, s * (w1 + o), -H * 0.1, z1, s * w1 * 0.9, -H * 0.15, z1)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(v2, 3))
      g.computeVertexNormals()
      parts.push(finalize(g, finCol, sp.glow * 0.3, 0, LIMB.fin))
    }
  } else if (v === 'bobtail') {
    for (const s of [1, -1])
      parts.push(
        finalize(
          ellipsoid(0.012, H * 0.55, 0.09, s * W * 1.05, H * 0.2, mantleEnd * 0.45),
          finCol,
          0,
          1,
          LIMB.fin,
        ),
      )
  } else {
    const fs = bigfin ? 0.16 : 0.06 + W * 0.6
    for (const s of [1, -1]) {
      parts.push(
        tri(
          v3(s * W * 0.3, 0, mantleEnd - 0.01),
          v3(s * (W * 0.3 + fs), H * 0.35, mantleEnd - fs * 0.9),
          v3(s * W * 0.4, 0, mantleEnd - fs * 1.8),
          finCol,
          0,
          LIMB.fin,
        ),
      )
    }
  }
  // 腕足：魷魚 8 隻腕＋2 隻較長的觸腕；大鰭魷的腕足像細線一樣垂直往下拖
  if (bigfin) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      const x = Math.cos(a) * W * 0.5
      const zz = hz - 0.06 + Math.sin(a) * W * 0.3
      limbs(
        parts,
        [
          v3(x, -H * 0.3, zz),
          v3(x * 1.8, -0.1, zz - 0.05),
          v3(x * 1.3, -limb * 0.25, zz - 0.08),
          v3(x * 1.1, -limb * 0.5, zz - 0.1),
        ],
        0.012,
        0.003,
        armColor,
      )
    }
  } else {
    arms(parts, 8, hz - 0.06, W * 0.35, H * 0.35, limb, W * 0.12 + 0.006, armColor, 0.35)
    if (v !== 'bobtail')
      arms(parts, 2, hz - 0.06, W * 0.15, H * 0.1, limb * 1.6, W * 0.06 + 0.004, armColor, 0.2)
  }
  // 發光器
  const np = b.photophores ?? 0
  if (np > 0) {
    const rand = mulberry32(seedOf(sp))
    const glowC = col(sp.fin)
    for (let i = 0; i < np * 3; i++) {
      const u = rand() * 0.9
      const a = rand() * Math.PI * 2
      const [hw, hu] = prof(u)
      parts.push(
        finalize(
          sphere(0.014, Math.cos(a) * hw, Math.sin(a) * hu, -0.02 + (mantleEnd + 0.02) * u, 5),
          glowC,
          1.4,
        ),
      )
    }
    // 觸腕末端特別亮的光點
    for (const s of [1, -1])
      parts.push(finalize(sphere(0.022, s * W * 0.5, -H * 0.2, hz - limb * 1.1), glowC, 1.8))
  }
}

// ───────────────────────── 章魚 ─────────────────────────

function octopus(sp: Species, parts: Parts) {
  const b = sp.body,
    key = sp.key,
    v = b.variant,
    webbed = v === 'dumbo' || v === 'vampire' || key === 'blanket-octopus'
  const H = b.height * 0.74,
    W = b.width * 0.74
  const skin = col(sp.color),
    under = col(sp.belly),
    fin = col(sp.fin)
  const mantle = body(
    -0.17,
    0.44,
    38,
    (u) => {
      const r = Math.sqrt(Math.max(0, 1 - ((u - 0.59) / 0.412) ** 2))
      const neck =
        0.76 * Math.sin(Math.min(1, u / 0.14) * Math.PI * 0.5) * (1 - smoothstep(0.22, 0.46, u))
      const w = Math.max(r, neck)
      return [W * w, H * w, H * w * 0.91, H * (0.62 * smoothstep(0.18, 0.9, u) - 0.08)]
    },
    grad(sp, speciesPattern(sp)),
    20,
  )
  if (v === 'dumbo' || v === 'vampire') {
    const fins = skinFins(mantle, fin)
    for (const side of [-1, 1])
      fins.extend(
        side === 1 ? 1 : 9,
        23,
        3,
        (t, a, l) =>
          v3(
            side * W * (0.82 + 0.76 * t),
            H * (0.74 + 0.76 * t) + a * side * 0.026 * (1 - t),
            0.22 + 0.13 * l * Math.sqrt(1 - t * t),
          ),
        true,
      )
    parts.push(fins.finish())
  } else parts.push(finalize(mantle, null, 0, 1))
  parts.push(...eyes(W * 0.7, H * 0.19, -0.055, 0.039, 0xffedca))
  if (key === 'two-spot-octopus' || key === 'blue-ringed') {
    const spots =
      key === 'blue-ringed'
        ? [
            [0.09, 0.05],
            [0.17, 0.12],
            [0.2, -0.023],
            [0.32, 0.08],
            [0.28, 0.19],
          ]
        : [[0.055, 0]]
    for (const [z, y] of spots)
      for (const side of [-1, 1]) {
        const ray = new THREE.Raycaster(v3(side * 0.5, y!, z!), v3(-side, 0, 0))
        const target = new THREE.Mesh(
          mantle,
          new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
        )
        const hit = ray.intersectObject(target)[0]
        target.material.dispose()
        if (!hit) continue
        const normal = hit.face!.normal.clone()
        for (const [width, color] of [
          [0.012, 0x1b1c33],
          [0.006, 0x36bdff],
        ] as const) {
          const ring = new THREE.TorusGeometry(0.026, width, 5, 16)
          ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), normal))
          ring.translate(hit.point.x + side * (0.005 + (0.012 - width)), y!, z!)
          parts.push(finalize(ring, col(color), 0.12))
        }
      }
  }
  // 八條腕足以同一條中心線控制曲率、吸盤和腕間膜。
  const web: THREE.Vector3[][] = []
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4,
      dx = Math.cos(a),
      dy = Math.sin(a)
    const length = (b.limb ?? 1) * (0.4 + 0.084 * Math.cos(i * 4))
    const points = Array.from({ length: 17 }, (_, j) => {
      const u = j / 16,
        angle = a + Math.sin(4 * u + i) * 0.36 * u
      const spread = (0.4 + 0.73 * Math.sin(u * 2.65)) * (1 + 0.2 * Math.sin(i * 3 + u * 7))
      const curl = u ** 4
      return v3(
        W * spread * Math.cos(angle) + 0.06 * curl * Math.sin(u * 16),
        H * (spread * Math.sin(angle) - 0.21 - u * 0.34) + 0.09 * curl * Math.sin(13 * u + i),
        -0.075 - length * u + 0.092 * curl * Math.cos(13 * u + i),
      )
    })
    web.push(points)
    const radius = (u: number) => 0.052 * (1 - u) ** 0.84 + 0.002
    const arm = tendril(points, radius, 28, 8)
    const c = new THREE.Color(),
      colors: number[] = []
    const pos = arm.getAttribute('position')
    for (let j = 0; j < pos.count; j++) {
      const u = Math.floor(j / 9) / 28,
        point = points[Math.round(u * 16)]!
      const inside = (pos.getX(j) - point.x) * dx + (pos.getY(j) - point.y) * dy < -0.006
      c.copy(inside ? under : skin)
      if (key === 'mimic-octopus' && Math.sin(u * 42) > 0) c.copy(fin)
      colors.push(c.r, c.g, c.b)
    }
    arm.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    parts.push(finalize(arm, null, 0, 0, LIMB.limb))
    if (!webbed)
      for (let j = 5; j < 15; j++) {
        const p = points[j]!,
          r = radius(j / 16)
        parts.push(
          finalize(
            sphere(r * 0.35, p.x - dx * r * 0.85, p.y - dy * r * 0.85, p.z, 5),
            under,
            0,
            0,
            LIMB.limb,
          ),
        )
      }
  }
  const vs: number[] = []
  for (let i = 0; i < 8; i++) {
    const a = web[i]!,
      b = web[(i + 1) % 8]!
    for (let j = 0; j < (webbed ? 9 : 3); j++) {
      for (const p of [a[j]!, a[j + 1]!, b[j + 1]!, b[j + 1]!, b[j]!, a[j]!])
        vs.push(...p.toArray())
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3))
  parts.push(finalize(g, skin, 0, 0, LIMB.limb))
}

// ───────────────────────── 鸚鵡螺 ─────────────────────────

function nautilus(sp: Species, parts: Parts): void {
  const b = sp.body
  const W = b.width
  const R = 0.42
  const shell = new THREE.SphereGeometry(1, 22, 16)
  shell.scale(W, R, R)
  shell.translate(0, 0.04, 0.06)
  const sp2 = shell.getAttribute('position')
  const cs = new Float32Array(sp2.count * 3)
  const base = col(sp.color)
  const stripe = col(b.patternColor ?? 0xa04a2a)
  const c = new THREE.Color()
  for (let i = 0; i < sp2.count; i++) {
    const y = sp2.getY(i) - 0.04
    const z = sp2.getZ(i) - 0.06
    const ang = Math.atan2(y, z)
    const r = Math.hypot(y, z) / R
    c.copy(base)
    // 殼上半部的火焰紋，往殼口漸漸消失
    if (y > -0.12 && Math.sin(ang * 9 + r * 4) > 0.25 && ang > -0.3 && ang < 2.6)
      c.lerp(stripe, 0.85 * smoothstep(2.6, 1.2, ang))
    cs.set([c.r, c.g, c.b], i * 3)
  }
  shell.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3))
  parts.push(finalize(shell, null, 0, 1))
  // 殼的中心（臍）
  for (const s of [1, -1])
    parts.push(finalize(sphere(0.06, s * W * 0.92, 0.06, 0.06), col(0x3a2a2a), 0))
  // 殼口：頭巾與眼睛
  const hood = col(sp.fin)
  parts.push(finalize(ellipsoid(W * 0.8, 0.12, 0.14, 0, -0.08, -0.3), hood, 0, 1))
  parts.push(...eyes(W * 0.72, -0.08, -0.3, 0.03, 0x1a1a1a))
  // 一叢沒有吸盤的觸手
  const n = Math.min(16, b.arms ?? 16)
  const limb = b.limb ?? 0.35
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const x = Math.cos(a) * W * 0.5
    const y = -0.12 + Math.sin(a) * 0.06
    const pts = [
      v3(x, y, -0.38),
      v3(x * 1.4, y - 0.02, -0.38 - limb * 0.5),
      v3(x * 1.7, y - 0.05, -0.38 - limb * (0.8 + (0.2 * (i % 3)) / 2)),
    ]
    limbs(parts, pts, 0.012, 0.004, hood)
  }
}

// ───────────────────────── 水母 ─────────────────────────

function jelly(sp: Species, parts: Parts): void {
  const b = sp.body
  const v = b.variant
  const R = b.width
  const H = b.height
  const bell = col(sp.color)
  const accent = col(sp.fin)
  const limb = b.limb ?? 0.5
  const rand = mulberry32(seedOf(sp))

  if (sp.key === 'venus-girdle') return medusa(sp, parts)
  if (v === 'pyrosome') {
    if (R < 0.05) siphonophore(sp, parts)
    else {
      // 火體蟲：一端封閉、表面凹凸的長管子
      const tubeG = new THREE.CylinderGeometry(R * 0.85, R * 1.15, 0.9, 14, 8, true).rotateX(
        Math.PI / 2,
      )
      parts.push(finalize(tubeG, bell, 0.1, 1))
      parts.push(finalize(sphere(R * 0.85, 0, 0, 0.45, 12), bell, 0.1, 1))
      for (let i = 0; i < (b.photophores ?? 20) * 2; i++) {
        const a = rand() * Math.PI * 2
        const z = -0.45 + rand() * 0.92
        const r = R * (1 + (0.45 - z) * 0.3)
        parts.push(finalize(sphere(0.018, Math.cos(a) * r, Math.sin(a) * r, z, 5), accent, 1.4))
      }
    }
    return
  }
  if (v === 'manowar') {
    // 浮在海面的氣囊，頂上有一道冠脊；底下垂著長長的觸手
    const sailor = sp.key === 'by-the-wind-sailor'
    const float = ellipsoid(
      R * 0.55,
      H * (sailor ? 0.12 : 0.55),
      R,
      0,
      H * (sailor ? 0.1 : 0.4),
      0,
      20,
    )
    parts.push(finalize(float, bell, 0.15, 1))
    const crest: number[] = []
    for (let i = 0; i < 8; i++) {
      const z0 = -R * 0.8 + (i / 8) * R * 1.6
      const z1 = -R * 0.8 + ((i + 1) / 8) * R * 1.6
      const h0 = H * 0.3 * Math.sin((i / 8) * Math.PI) * (1 + 0.3 * Math.sin(i * 2))
      const h1 = H * 0.3 * Math.sin(((i + 1) / 8) * Math.PI) * (1 + 0.3 * Math.sin((i + 1) * 2))
      const y = H * (sailor ? 0.18 : 0.9)
      crest.push(
        0,
        y - 0.02,
        z0,
        0,
        y + h0,
        z0,
        0,
        y - 0.02,
        z1,
        0,
        y + h0,
        z0,
        0,
        y + h1,
        z1,
        0,
        y - 0.02,
        z1,
      )
    }
    const cg = new THREE.BufferGeometry()
    cg.setAttribute('position', new THREE.Float32BufferAttribute(crest, 3))
    cg.computeVertexNormals()
    parts.push(finalize(cg, col(0xe87ad8), 0.2))
    for (let i = 0; i < (sailor ? 0 : 14); i++)
      parts.push(
        finalize(
          sphere(0.04 + rand() * 0.03, (rand() - 0.5) * R * 0.6, 0.02, (rand() - 0.5) * R * 1.2, 6),
          accent,
          0.2,
        ),
      )
    for (let i = 0; i < (b.arms ?? 10); i++) {
      const x = (rand() - 0.5) * R * 0.6
      const z = (rand() - 0.5) * R * 1.2
      const L = sp.key === 'by-the-wind-sailor' ? 0.15 : limb * (0.4 + rand() * 0.6)
      const line = Array.from({ length: 15 }, (_, k) =>
        v3(x + 0.04 * Math.sin(k * 0.9 + i), (-L * k) / 14, z + 0.08 * Math.sin(k * 0.8 + i)),
      )
      parts.push(
        finalize(
          tendril(line, (u) => 0.013 - 0.01 * u, 22, 5),
          accent,
          0.05,
          0,
          1,
        ),
      )
    }
    return
  }
  if (v === 'comb') {
    // 櫛水母：橢圓形的身體，八排會折射出彩虹光的櫛板
    parts.push(finalize(ellipsoid(R, H, R, 0, 0, 0, 16), bell, 0.15, 1))
    if (sp.key === 'bloodybelly-comb-jelly')
      parts.push(finalize(ellipsoid(0.14, 0.26, 0.14, 0, -0.04, 0), col(0xa60018), 0.05, 0, 2))
    const c = new THREE.Color()
    for (let row = 0; row < 8; row++) {
      const a = (row / 8) * Math.PI * 2
      for (let k = 0; k < 9; k++) {
        const t = -0.8 + (k / 8) * 1.6
        const rr = Math.sqrt(1 - t * t)
        c.setHSL((row * 0.12 + k * 0.08) % 1, 1, 0.6)
        parts.push(
          finalize(
            sphere(0.022, Math.cos(a) * R * rr * 1.02, t * H, Math.sin(a) * R * rr * 1.02, 5),
            c.clone(),
            1.2,
          ),
        )
      }
    }
    return
  }

  medusa(sp, parts)
}

/** 巨型管水母：一條細長發光的繩子，前端幾個游泳鐘，沿途垂著觸手。 */
function siphonophore(sp: Species, parts: Parts): void {
  const accent = col(sp.fin)
  const stem = col(sp.color)
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 10; i++) pts.push(v3(0, Math.sin(i * 0.9) * 0.02, 0.5 - i * 0.1))
  limbs(parts, pts, 0.012, 0.008, stem, LIMB.body, 0.6)
  for (let i = 0; i < 4; i++)
    parts.push(finalize(ellipsoid(0.025, 0.02, 0.03, 0, 0.01, 0.48 - i * 0.04), stem, 0.4, 1))
  for (let i = 0; i < 20; i++) {
    const z = 0.38 - i * 0.045
    limbs(
      parts,
      [v3(0, 0, z), v3(0.005, -0.04, z), v3(0, -0.08 - (i % 3) * 0.02, z - 0.01)],
      0.004,
      0.002,
      accent,
      LIMB.limb,
      1,
    )
    parts.push(finalize(sphere(0.008, 0, 0, z, 4), accent, 1.6))
  }
}

// ───────────────────────── 螃蟹 ─────────────────────────

/** 螃蟹：正面朝 -x（對著鏡頭），腳往左右（±z）張開，橫著走。回傳讓腳展寬度變成 1 的縮放。 */
function crab(sp: Species, parts: Parts): number {
  const b = sp.body
  const H = b.height
  const W = b.width
  const v = b.variant
  const limb = b.limb ?? 0.5
  const claw = b.claw ?? 0
  const shellC = col(sp.color)
  const legC = shellC.clone().lerp(col(sp.belly), 0.15)
  const clawC = col(sp.fin)
  const hermit = v === 'hermit'
  const spider = v === 'seaspider'
  // 背甲：前後（x）短、左右（z）寬
  const cw = spider ? W * 0.5 : hermit ? W * 0.5 : W
  const cd = spider ? W * 0.55 : cw * 0.68
  const carapace = new THREE.SphereGeometry(1, 18, 12)
  carapace.scale(cd, H * 0.55, cw)
  const cp = carapace.getAttribute('position')
  const cc = new Float32Array(cp.count * 3)
  const c = new THREE.Color()
  const paint = grad(sp, speciesPattern(sp))
  for (let i = 0; i < cp.count; i++) {
    paint(cp.getZ(i) / cw / 2, cp.getY(i) / (H * 0.55) / 2, cp.getX(i) / cd / 2, c)
    cc.set([c.r, c.g, c.b], i * 3)
  }
  carapace.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3))
  parts.push(finalize(carapace, null, 0, 1))
  // 梭子蟹兩側的長刺
  if (!spider && !hermit && W > 0.35)
    for (const s of [1, -1])
      parts.push(
        finalize(
          rod(v3(-cd * 0.2, 0, s * cw * 0.9), v3(-cd * 0.3, H * 0.05, s * (cw + 0.08)), 0.02, 0, 5),
          shellC,
          0,
          1,
        ),
      )
  // 寄居蟹背的螺殼
  if (hermit) {
    const shellCol = col(sp.fin)
    parts.push(finalize(sphere(W * 0.75, W * 0.6, H * 0.35, 0, 14), shellCol, 0, 1))
    parts.push(
      finalize(
        rod(v3(W * 0.6, H * 0.35, 0), v3(W * 1.3, H * 1.3 + W * 0.4, W * 0.1), W * 0.62, 0.02, 12),
        shellCol,
        0,
        1,
      ),
    )
    parts.push(
      finalize(sphere(W * 0.22, W * 1.25, H * 0.9 + W * 0.6, 0.02, 6), col(0xe87ab0), 0, 1),
    )
  }
  // 眼柄
  for (const s of [1, -1]) {
    const from = v3(-cd * 0.8, H * 0.2, s * cw * 0.18)
    const to = v3(-cd * 0.95, H * 0.45 + 0.02, s * cw * 0.22)
    parts.push(finalize(rod(from, to, 0.012, 0.01, 5), shellC, 0))
    parts.push(finalize(sphere(0.022, to.x, to.y, to.z, 6), col(BLACK), 0, 1))
  }
  // 腳：每側 arms 隻，關節往上拱再往下踩
  const n = b.arms ?? 4
  const ground = -H * 0.55 - limb * 0.3
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1)
    const x = -cd * 0.35 + cd * 0.95 * f
    for (const s of [1, -1]) {
      const p0 = v3(x, -H * 0.1, s * cw * 0.85)
      const p1 = v3(x + (f - 0.5) * limb * 0.2, H * 0.25 + limb * 0.15, s * (cw + limb * 0.35))
      const p2 = v3(
        x + (f - 0.5) * limb * 0.35,
        ground,
        s * (cw + limb * 0.55 + (spider ? limb * 0.1 : 0)),
      )
      limbs(parts, [p0, p1, p2], 0.012 + W * 0.045, 0.006, legC)
    }
  }
  // 螯
  if (claw > 0) {
    for (const s of [1, -1]) {
      const big = hermit && s < 0 ? 1.35 : 1
      const k = claw * big
      const p0 = v3(-cd * 0.6, -H * 0.15, s * cw * 0.55)
      const p1 = v3(-cd - k * 0.25, -H * 0.05, s * (cw * 0.7 + k * 0.2))
      limbs(parts, [p0, p1], 0.02 + k * 0.1, 0.018 + k * 0.08, legC)
      const palm = v3(-cd - k * 0.45, 0, s * (cw * 0.55 + k * 0.1))
      parts.push(
        finalize(ellipsoid(k * 0.25, k * 0.2, k * 0.32, palm.x, palm.y, palm.z, 10), clawC, 0, 1),
      )
      for (const fy of [0.08, -0.06]) {
        const from = v3(palm.x - k * 0.15, palm.y + fy * k, palm.z - s * k * 0.25)
        parts.push(
          finalize(
            rod(from, v3(from.x - k * 0.08, from.y, from.z - s * k * 0.3), k * 0.07, 0.004, 5),
            col(sp.fin).multiplyScalar(0.6),
            0,
          ),
        )
      }
    }
  }
  if (b.spikes) {
    bumps(
      parts,
      b.spikes,
      seedOf(sp),
      (r) => {
        const a = r() * Math.PI * 2
        const e = r() * 0.9
        const n2 = v3(Math.cos(a) * Math.sqrt(1 - e * e), e, Math.sin(a) * Math.sqrt(1 - e * e))
        return [v3(n2.x * cd, n2.y * H * 0.55, n2.z * cw), n2]
      },
      0.012,
      shellC.clone().multiplyScalar(0.85),
      true,
    )
  }
  return 1 / Math.max(1, 2 * (cw + limb * 0.6))
}

/** 鱟：馬蹄形的頭胸甲、後面的腹甲和一根長長的劍尾；頭朝 +z，往前爬。 */
function horseshoe(sp: Species, parts: Parts): number {
  const b = sp.body
  const W = b.width
  const H = b.height
  const shellC = col(sp.color)
  const dome = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)
  dome.scale(W, H * 1.2, W * 0.85)
  dome.translate(0, 0, W * 0.4)
  parts.push(finalize(dome, shellC, 0, 1))
  parts.push(
    finalize(
      ellipsoid(W * 0.6, H * 0.6, W * 0.42, 0, 0, -W * 0.5),
      shellC.clone().multiplyScalar(0.9),
      0,
      1,
    ),
  )
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const p = v3(s * W * 0.55, 0, -W * 0.3 - i * W * 0.12)
      parts.push(finalize(rod(p, v3(s * W * 0.72, -H * 0.1, p.z - 0.02), 0.01, 0, 4), shellC, 0))
    }
    parts.push(finalize(sphere(0.02, s * W * 0.5, H * 0.75, W * 0.6), col(BLACK), 0))
  }
  const tail = b.tail
  parts.push(
    finalize(
      rod(v3(0, 0, -W * 0.85), v3(0, H * 0.3, -W * 0.9 - tail), 0.03, 0.004, 5),
      shellC,
      0,
      1,
      LIMB.fin,
    ),
  )
  for (let i = 0; i < 5; i++) {
    const z = W * 0.5 - i * W * 0.15
    for (const s of [1, -1])
      limbs(
        parts,
        [v3(s * W * 0.2, -H * 0.1, z), v3(s * W * 0.45, -H * 0.4, z + 0.02)],
        0.012,
        0.006,
        col(sp.belly),
      )
  }
  const total = W * 0.85 + W * 0.9 + tail + W * 0.4
  // 往後挪，讓模型的中心大致落在原點
  for (const p of parts) p.translate(0, 0, (tail + W * 0.5) * 0.4)
  return 1 / Math.max(1, total)
}

// ───────────────────────── 龍蝦、螳螂蝦 ─────────────────────────

function lobster(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const v = b.variant
  const limb = b.limb ?? 0.3
  const claw = b.claw ?? 0
  const shellC = col(sp.color)
  const legC = col(sp.fin)
  const paint = grad(sp)
  // 頭胸甲
  const ceph = (u: number) => {
    const s = Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), v === 'slipper' ? 0.3 : 0.45)
    return [W * s * (v === 'slipper' ? 1.3 : 1), H * s, H * s * 0.75] as const
  }
  parts.push(finalize(body(0, 0.44, 14, ceph, paint, 14), null, 0, 1))
  // 腹部一節一節，往尾巴變細
  const pat = col(b.patternColor ?? sp.color)
  const segs = 6
  for (let i = 0; i < segs; i++) {
    const f = 1 - i * 0.08
    const zc = 0.0 - (i + 0.5) * 0.068
    const c2 = b.pattern === 'bands' && i % 2 === 1 ? shellC.clone().lerp(pat, 0.55) : shellC
    parts.push(
      finalize(
        ellipsoid(
          W * 0.82 * f * (v === 'slipper' ? 1.2 : 1),
          H * 0.78 * f,
          0.048,
          0,
          -H * 0.05 * i * 0.3,
          zc,
          12,
        ),
        c2,
        0,
        1,
      ),
    )
  }
  // 尾扇
  const tz = -segs * 0.068 - 0.02
  const tc = v === 'mantis' ? col(sp.fin) : shellC
  parts.push(
    fan(
      v3(0, -H * 0.15, tz),
      v3(-W * 1.1, -H * 0.35, tz - 0.1),
      v3(W * 1.1, -H * 0.35, tz - 0.1),
      5,
      tc,
    ),
  )
  // 腳
  const n = b.arms ?? 4
  for (let i = 0; i < n; i++) {
    const z = 0.32 - i * (0.26 / Math.max(1, n - 1))
    for (const s of [1, -1]) {
      const p0 = v3(s * W * 0.55, -H * 0.5, z)
      const p1 = v3(s * (W + limb * 0.4), -H * 0.35, z + 0.01)
      const p2 = v3(s * (W * 0.9 + limb * 0.5), -H * 0.6 - limb * 0.55, z - 0.02)
      limbs(parts, [p0, p1, p2], 0.012, 0.005, legC)
    }
  }
  // 大螯；螳螂蝦是摺在頭下的一對捕肢
  if (v === 'mantis') {
    for (const s of [1, -1]) {
      parts.push(
        finalize(
          ellipsoid(0.03, H * 0.35, 0.06, s * W * 0.45, -H * 0.75, 0.42),
          legC,
          0,
          1,
          LIMB.limb,
        ),
      )
      parts.push(finalize(sphere(0.035, s * W * 0.45, -H * 0.9, 0.48), col(0xff6a3a), 0, 1))
    }
  } else if (claw > 0) {
    for (const s of [1, -1]) {
      const p0 = v3(s * W * 0.7, -H * 0.2, 0.36)
      const p1 = v3(s * (W + claw * 0.2), -H * 0.15, 0.44 + claw * 0.35)
      limbs(parts, [p0, p1], 0.02 + claw * 0.08, 0.015 + claw * 0.06, shellC)
      const palm = v3(s * (W + claw * 0.22), -H * 0.05, 0.44 + claw * 0.85)
      parts.push(
        finalize(
          ellipsoid(claw * 0.22, claw * 0.17, claw * 0.42, palm.x, palm.y, palm.z, 10),
          shellC,
          0,
          1,
        ),
      )
      for (const fy of [0.07, -0.06]) {
        const from = v3(palm.x, palm.y + fy * claw, palm.z + claw * 0.35)
        parts.push(
          finalize(
            rod(from, v3(from.x - s * 0.01, from.y, from.z + claw * 0.35), claw * 0.07, 0.004, 5),
            shellC.clone().multiplyScalar(0.8),
            0,
          ),
        )
      }
    }
  }
  // 觸角；蟬蝦是頭前兩片鏟子
  const ant = b.antenna ?? 0.6
  if (v === 'slipper') {
    for (const s of [1, -1])
      parts.push(
        finalize(ellipsoid(W * 0.55, 0.015, 0.08, s * W * 0.5, 0, 0.5), shellC, 0, 1, LIMB.fin),
      )
  } else if (ant > 0) {
    const thick = v === 'spiny' ? 0.03 : 0.01
    for (const s of [1, -1]) {
      const p0 = v3(s * W * 0.25, H * 0.25, 0.43)
      const pts = [
        p0,
        v3(s * (W * 0.4 + ant * 0.1), H * 0.3 + ant * 0.2, 0.43 + ant * 0.45),
        v3(s * (W * 0.5 + ant * 0.2), H * 0.3 + ant * 0.25, 0.43 + ant * 0.9),
      ]
      limbs(parts, pts, thick, 0.004, v === 'spiny' ? legC : shellC, LIMB.fin)
    }
  }
  // 眼柄與額角
  const eyeC = v === 'mantis' ? col(0x3ad8b8) : col(BLACK)
  for (const s of [1, -1]) {
    const from = v3(s * W * 0.25, H * 0.45, 0.4)
    const to = v3(s * W * 0.42, H * 0.7, 0.45)
    parts.push(finalize(rod(from, to, 0.012, 0.01, 5), shellC, 0))
    parts.push(finalize(sphere(v === 'mantis' ? 0.035 : 0.022, to.x, to.y, to.z, 6), eyeC, 0, 1))
  }
  parts.push(finalize(rod(v3(0, H * 0.4, 0.4), v3(0, H * 0.5, 0.5), 0.015, 0, 4), shellC, 0))
  if (b.spikes) {
    bumps(
      parts,
      b.spikes,
      seedOf(sp),
      (r) => {
        const u = r()
        const a = r() * Math.PI
        const [hw, hu] = ceph(u)
        const n2 = v3(Math.cos(a), Math.sin(a), 0)
        return [v3(n2.x * hw, n2.y * hu, 0.44 * u), n2]
      },
      0.01,
      v === 'spiny' ? col(sp.belly) : col(0xe8d8a0),
      true,
    )
  }
}

// ───────────────────────── 蝦、磷蝦、端足類 ─────────────────────────

function shrimp(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const amph = b.variant === 'amphipod'
  const limb = b.limb ?? 0.3
  const shellC = col(sp.color)
  const legC = col(sp.fin)
  // 弓起的身體：尾巴往下彎
  const rings: [number, number, number, number, number][] = []
  const n = 22
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const y = amph ? H * 1.6 * Math.sin(Math.PI * u) - H * 0.8 : H * 0.3 - H * 1.6 * (1 - u) ** 2
    const z = -0.45 + 0.88 * u
    let r = u < 0.55 ? 0.3 + 0.7 * (u / 0.55) : 1 - 0.35 * ((u - 0.55) / 0.45) ** 2
    if (u > 0.96) r *= (1 - u) / 0.04 + 0.05
    if (u < 0.03) r *= u / 0.03
    rings.push([y, z, W * r, H * r, H * r * 0.85])
  }
  parts.push(finalize(tube(rings, grad(sp, speciesPattern(sp)), 14), null, sp.glow * 0.1, 1))
  // 尾扇
  const [ty, tz] = [rings[1]![0], rings[1]![1]]
  parts.push(
    fan(
      v3(0, ty, tz + 0.02),
      v3(-W * 1.2, ty - 0.12, tz - 0.06),
      v3(W * 1.2, ty - 0.12, tz - 0.06),
      5,
      shellC.clone().lerp(legC, 0.3),
    ),
  )
  // 頭端
  const [hy, hz] = [rings[n - 2]![0], rings[n - 2]![1]]
  if (!amph)
    parts.push(
      finalize(
        rod(v3(0, hy + H * 0.4, hz), v3(0, hy + H * 0.7, hz + 0.12), 0.014, 0, 4),
        shellC,
        0,
      ),
    )
  for (const s of [1, -1]) {
    const e = v3(s * W * 0.7, hy + H * 0.35, hz + 0.02)
    parts.push(finalize(sphere(0.02 + H * 0.06, e.x, e.y, e.z, 6), col(BLACK), 0, 1))
  }
  // 觸角
  const ant = b.antenna ?? 0.5
  for (const s of [1, -1]) {
    const p0 = v3(s * W * 0.3, hy + H * 0.2, hz + 0.03)
    limbs(
      parts,
      [
        p0,
        v3(s * W * 0.6, hy + H * 0.6 + ant * 0.15, hz + ant * 0.5),
        v3(s * W * 0.9, hy + ant * 0.1, hz + ant),
      ],
      0.01,
      0.003,
      legC,
      LIMB.fin,
    )
  }
  // 腳與游泳足
  const legs = b.arms ?? 5
  for (let i = 0; i < legs; i++) {
    const ri = Math.round(n * (0.55 + (i / legs) * 0.4))
    const [y, z, hw, , hl] = rings[ri]!
    for (const s of [1, -1]) {
      limbs(
        parts,
        [
          v3(s * hw * 0.5, y - hl * 0.8, z),
          v3(s * (hw + limb * 0.2), y - hl - limb * 0.4, z + 0.02),
          v3(s * (hw + limb * 0.15), y - hl - limb * 0.75, z - 0.01),
        ],
        0.008,
        0.004,
        legC,
      )
    }
  }
  for (let i = 0; i < 4; i++) {
    const ri = Math.round(n * (0.2 + i * 0.08))
    const [y, z, hw, , hl] = rings[ri]!
    for (const s of [1, -1])
      limbs(
        parts,
        [v3(s * hw * 0.4, y - hl * 0.8, z), v3(s * hw * 0.6, y - hl - limb * 0.25, z - 0.02)],
        0.007,
        0.003,
        legC,
      )
  }
  for (let i = 0; i < (b.photophores ?? 0); i++) {
    const [y, z, , , hl] = rings[Math.round(n * (0.25 + i * 0.2))]!
    parts.push(finalize(sphere(0.02, 0, y - hl, z, 5), col(sp.fin), 1.6))
  }
}

/** 等足類（大王具足蟲）與槳足蟲：一片片重疊的扁平背甲。 */
function isopod(sp: Species, parts: Parts): void {
  const b = sp.body
  const H = b.height
  const W = b.width
  const n = Math.min(16, Math.max(7, b.arms ?? 7))
  const slender = n > 8
  const shellC = col(sp.color)
  const pat = shellC.clone().multiplyScalar(0.85)
  const legC = col(sp.belly)
  const len = 0.82
  for (let i = 0; i < n; i++) {
    const t = -1 + (2 * (i + 0.5)) / n
    const z = (t * len) / 2
    const f = Math.sqrt(Math.max(0.1, 1 - Math.pow(Math.abs(t), slender ? 6 : 2.5)))
    const seg = (len / n) * 0.75
    parts.push(
      finalize(ellipsoid(W * f, H * f * 0.8, seg, 0, 0, z, 12), i % 2 ? pat : shellC, 0, 1),
    )
    // 每節一對腳
    for (const s of [1, -1]) {
      if (slender)
        limbs(
          parts,
          [v3(s * W * f * 0.9, 0, z), v3(s * (W * f + 0.06), -H * 0.2, z - 0.01)],
          0.01,
          0.004,
          legC,
        )
      else
        limbs(
          parts,
          [v3(s * W * f * 0.6, -H * 0.4, z), v3(s * W * f * 0.95, -H * 0.85, z - 0.01)],
          0.012,
          0.006,
          legC,
        )
    }
  }
  // 頭、眼睛、觸角
  const hz = len / 2 + 0.04
  parts.push(finalize(ellipsoid(W * 0.55, H * 0.55, 0.06, 0, -H * 0.05, hz), shellC, 0, 1))
  if (!b.eyeless)
    for (const s of [1, -1])
      parts.push(
        finalize(ellipsoid(0.012, H * 0.3, 0.035, s * W * 0.5, H * 0.05, hz), col(0x2a2a30), 0, 1),
      )
  const ant = b.antenna ?? 0.2
  for (const s of [1, -1])
    limbs(
      parts,
      [
        v3(s * W * 0.2, 0, hz + 0.04),
        v3(s * (W * 0.45 + ant * 0.3), -H * 0.1, hz + ant * 0.6),
        v3(s * (W * 0.6 + ant * 0.5), -H * 0.2, hz + ant),
      ],
      0.012,
      0.004,
      legC,
      LIMB.fin,
    )
  // 尾節
  parts.push(finalize(ellipsoid(W * 0.7, H * 0.4, 0.07, 0, 0, -len / 2 - 0.04), shellC, 0, 1))
}

// ───────────────────────── 海馬、葉海龍 ─────────────────────────

function seahorse(sp: Species, parts: Parts): void {
  const b = sp.body
  const k = b.height / 0.16
  const leafy = b.variant === 'leafy'
  // 由捲起的尾巴尖往上到頭頂：[y, z, 半徑]
  const spine: [number, number, number][] = [
    [-0.36, 0.07, 0.006],
    [-0.42, 0.075, 0.012],
    [-0.47, 0.04, 0.016],
    [-0.475, -0.02, 0.018],
    [-0.44, -0.065, 0.02],
    [-0.36, -0.075, 0.024],
    [-0.25, -0.06, 0.03],
    [-0.13, -0.035, 0.045],
    [-0.02, -0.015, 0.065],
    [0.09, 0, 0.08],
    [0.19, 0, 0.08],
    [0.27, -0.015, 0.065],
    [0.33, -0.03, 0.05],
    [0.39, -0.02, 0.052],
    [0.44, 0.02, 0.058],
    [0.47, 0.07, 0.045],
    [0.475, 0.1, 0.0],
  ]
  const rings = spine.map(([y, z, r], i) => {
    const belly = i > 6 && i < 12 ? 1.35 : 1
    return [y, z, r * k * 0.9, r * k, r * k * belly] as [number, number, number, number, number]
  })
  const paint = grad(sp, speciesPattern(sp))
  parts.push(finalize(tube(rings, paint, 12), null, 0, 1))
  const skin = col(sp.color)
  const fin = col(sp.fin)
  // 管狀的嘴
  const snout = b.snout ?? 0.2
  parts.push(
    finalize(
      rod(v3(0, 0.45, 0.08), v3(0, 0.425, 0.08 + snout * 0.8), 0.022 * k, 0.017 * k, 8),
      skin,
      0,
      1,
    ),
  )
  // 頭冠與眼睛
  parts.push(finalize(rod(v3(0, 0.48, 0.02), v3(0, 0.55, -0.01), 0.02 * k, 0.006, 5), skin, 0, 1))
  parts.push(...eyes(0.042 * k, 0.455, 0.05, 0.018 * k, 0xf8f0d0))
  // 背鰭會快速地搧動
  parts.push(
    fan(
      v3(0, 0.08, -0.07 * k),
      v3(0, 0.16, -0.07 * k - b.dorsal),
      v3(0, 0.0, -0.06 * k - b.dorsal),
      4,
      fin,
      0,
      LIMB.limb,
    ),
  )
  for (const s of [1, -1])
    parts.push(
      tri(
        v3(s * 0.03 * k, 0.36, 0.0),
        v3(s * 0.05 * k, 0.4, -0.06),
        v3(s * 0.05 * k, 0.33, -0.05),
        fin,
        0,
        LIMB.limb,
      ),
    )
  // 葉海龍的葉狀皮瓣
  if (leafy) {
    const leafC = fin
    const spots: [number, number, number, number][] = [
      [0.44, 0.0, 0.5, 0.12],
      [0.3, -0.05, 2.2, 0.14],
      [0.15, -0.08, 2.5, 0.16],
      [0.15, 0.08, -0.6, 0.12],
      [0.0, -0.06, 2.8, 0.15],
      [-0.05, 0.05, -1, 0.14],
      [-0.2, -0.06, 3.1, 0.14],
      [-0.4, -0.08, 3.4, 0.12],
      [-0.45, 0.06, -1.6, 0.1],
    ]
    for (const [y, z, ang, len] of spots) {
      const root = v3(0, y, z)
      const dir = v3(0, Math.cos(ang), Math.sin(ang) * -1)
      const tip = root.clone().addScaledVector(dir, len)
      const side = v3(0.0, -dir.z, dir.y).multiplyScalar(len * 0.35)
      for (const s of [1, -1]) {
        const off = v3(s * 0.012, 0, 0)
        parts.push(
          fan(
            root.clone().add(off),
            tip.clone().add(side).add(off),
            tip.clone().sub(side).add(off),
            3,
            leafC,
            0,
            LIMB.limb,
          ),
        )
      }
    }
  }
  if (b.spikes) {
    bumps(
      parts,
      b.spikes,
      seedOf(sp),
      (r) => {
        const [y, z, rr] = spine[4 + Math.floor(r() * 10)]!
        const a = r() * Math.PI * 2
        const n = v3(Math.cos(a), Math.sin(a) * 0.3, Math.sin(a))
        return [v3(n.x * rr * k, y, z + n.z * rr * k), n]
      },
      0.012 * k,
      col(b.patternColor ?? sp.fin),
    )
  }
}
