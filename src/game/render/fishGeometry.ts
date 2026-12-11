import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  bodyBack,
  bodyFront,
  bodyHalfHeight,
  bodyHalfWidth,
  tailRoot,
  tAt,
  zAt,
} from '../sim/bodyShape'
import { clamp, mulberry32, smoothstep } from '../sim/math'
import type { BodyShape, Species } from '../sim/species'

/**
 * 統一成無 index、只有 position/normal/color/aGlow/aOutline 屬性，才能合併。
 * outline = 1 的部位（身體、眼睛）會畫反轉外殼外框。
 */
function finalize(
  g: THREE.BufferGeometry,
  color: THREE.Color | null,
  glow: number,
  outline = 0,
): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  ng.deleteAttribute('uv')
  if (!ng.getAttribute('normal')) ng.computeVertexNormals()
  const count = ng.getAttribute('position').count
  if (color) {
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3)
    ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  }
  ng.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(count).fill(glow), 1))
  ng.setAttribute(
    'aOutline',
    new THREE.Float32BufferAttribute(new Float32Array(count).fill(outline), 1),
  )
  return ng
}

function tris(verts: number[], colors?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

function sphere(r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, 8, 6).translate(x, y, z)
}

/** 從 from 指向 to 的細圓錐（尖牙、硬棘、鞭狀尾）；r1 是尖端的半徑。 */
function rod(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1 = 0): THREE.BufferGeometry {
  const len = from.distanceTo(to)
  const g = new THREE.CylinderGeometry(r1, r0, len, 5)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize(),
    ),
  )
  g.translate(from.x, from.y, from.z)
  return g
}

/** 花紋：回傳 true 表示這個點（單位球座標，z 為頭尾方向）要塗上花紋色。 */
function patternAt(sp: Species, x: number, y: number, z: number): boolean {
  const b = sp.body
  switch (b.pattern) {
    case 'bands': {
      const n = b.bands ?? 3
      for (let i = 0; i < n; i++) {
        const zc = n === 1 ? 0.3 : 0.3 - (i * 0.62) / (n - 1)
        if (Math.abs(z - zc) < (n > 5 ? 0.025 : 0.045)) return true
      }
      return false
    }
    case 'stripes':
      return Math.sin(y * 48) > 0.55
    case 'spots':
      return Math.sin(x * 37 + z * 11) * Math.sin(y * 41 + z * 29) * Math.sin(z * 53 + x * 7) > 0.28
    case 'tiger':
      return y > 0.05 && Math.sin(z * 55 + Math.sin(y * 18) * 2.5) > 0.35
    case 'saddle':
      return y > 0.1 && z < 0.25 && z > -0.35
    default:
      return false
  }
}

const MOUTH = new THREE.Color(0x2a1418)
const WHITE = new THREE.Color(0xfffaf0)

export interface FishBuildOptions {
  /** 河豚膨脹成刺球的樣子。 */
  inflated?: boolean
}

/**
 * 程序生成魚的模型：體長 1、朝 +z，尾巴在 -z。
 * 身體一圈一圈建起來，鰓蓋線和嘴縫正好落在某一圈或某一條經線上，線條才會細而清楚。
 */
export function buildFishGeometry(sp: Species, opts: FishBuildOptions = {}): THREE.BufferGeometry {
  const inflated = opts.inflated ?? false
  const b: BodyShape = inflated
    ? { ...sp.body, height: 0.42, width: 0.42, ball: true, brow: 0, keel: 0, snout: 0 }
    : sp.body
  const { height: h, tail, dorsal } = b
  const eel = b.eel ?? false
  const shark = b.shark ?? false
  const front = bodyFront(b)
  const back = bodyBack(b)
  const back3 = new THREE.Color(sp.color)
  const belly = new THREE.Color(sp.belly)
  const fin = new THREE.Color(sp.fin)
  const tip = b.finTip !== undefined ? new THREE.Color(b.finTip) : fin
  const patternColor = new THREE.Color(b.patternColor ?? 0x000000)
  const finGlow = sp.glow
  const parts: THREE.BufferGeometry[] = []
  const rand = mulberry32(sp.key.length * 7919 + sp.key.charCodeAt(0) * 131)

  const upper = (z: number) => bodyHalfHeight(b, clamp(tAt(b, z), -1, 1), true)
  const lower = (z: number) => bodyHalfHeight(b, clamp(tAt(b, z), -1, 1), false)
  /** 身體表面在 (z, y) 處的 x（右側）。 */
  const surfaceX = (z: number, y: number) => {
    const t = clamp(tAt(b, z), -1, 1)
    const hh = y >= 0 ? upper(z) : lower(z)
    const hw = bodyHalfWidth(b, t)
    return hw * Math.sqrt(Math.max(0, 1 - (y / Math.max(1e-4, hh)) ** 2))
  }

  // ── 身體 ──
  const eyeT = eel ? 0.75 : shark ? 0.7 : 0.6
  const gillT = eel ? 0.55 : 0.36
  const mouthLen = 0.14 * (b.mouth ?? 1) * (eel ? 0.6 : 1)
  /** 嘴縫在橫切面上的高度（-1 腹側～1 背側）。 */
  const mouthY = shark ? -0.55 : -0.12
  const lineRings: number[] = []
  if (!inflated) {
    if (shark) for (let i = 0; i < 5; i++) lineRings.push(gillT + 0.12 - i * 0.05)
    else if (!eel) lineRings.push(gillT)
  }
  const ringSet = new Set<number>()
  const N = 30
  for (let i = 0; i <= N; i++) ringSet.add(Number(Math.cos((i / N) * Math.PI).toFixed(4)))
  for (const r of lineRings) {
    ringSet.add(r)
    ringSet.add(Number((r + 0.012).toFixed(4)))
    ringSet.add(Number((r - 0.012).toFixed(4)))
  }
  const rings = [...ringSet].sort((a, c) => a - c)
  const lineSet = new Set(lineRings)
  const ma = Math.asin(mouthY)
  const mouthAngles = [ma, Math.PI - ma]
  const angSet = new Set<number>()
  const A = 22
  for (let i = 0; i < A; i++) angSet.add(Number(((i / A) * Math.PI * 2).toFixed(4)))
  for (const a of mouthAngles) {
    const aa = (a + Math.PI * 2) % (Math.PI * 2)
    angSet.add(Number(aa.toFixed(4)))
    angSet.add(Number((aa + 0.06).toFixed(4)))
    angSet.add(Number((aa - 0.06).toFixed(4)))
  }
  const angles = [...angSet].sort((a, c) => a - c)
  const mouthSet = new Set(
    mouthAngles.map((a) => Number(((a + Math.PI * 2) % (Math.PI * 2)).toFixed(4))),
  )

  const R = rings.length
  const C = angles.length
  const pos = new Float32Array(R * C * 3)
  const col = new Float32Array(R * C * 3)
  const c = new THREE.Color()
  for (let j = 0; j < R; j++) {
    const t = rings[j]!
    const z = zAt(b, t)
    const hw = bodyHalfWidth(b, t)
    const hu = bodyHalfHeight(b, t, true)
    const hl = bodyHalfHeight(b, t, false)
    const rr = Math.sqrt(Math.max(0, 1 - t * t))
    for (let i = 0; i < C; i++) {
      const a = angles[i]!
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const k = (j * C + i) * 3
      // 箱魨的橫切面是圓角方形
      const bx = b.boxy ? Math.sign(ca) * Math.pow(Math.abs(ca), 0.4) : ca
      const by = b.boxy ? Math.sign(sa) * Math.pow(Math.abs(sa), 0.4) : sa
      pos[k] = bx * hw
      pos[k + 1] = by * (sa >= 0 ? hu : hl)
      pos[k + 2] = z
      // 顏色：背深腹淺，再疊上花紋（花紋用單位球座標算，各魚種才一致）
      const ux = ca * 0.5 * rr
      const uy = sa * 0.5 * rr
      const uz = t * 0.5
      c.lerpColors(belly, back3, smoothstep(-0.5, 0.4, uy / 0.5))
      if (patternAt(sp, ux, uy, uz)) c.lerp(patternColor, 0.85)
      if (lineSet.has(t) && Math.abs(sa) < (shark ? 0.5 : 0.75)) c.multiplyScalar(0.6)
      if (!inflated && mouthSet.has(angles[i]!) && t > 1 - mouthLen) c.lerp(MOUTH, 0.9)
      col.set([c.r, c.g, c.b], k)
    }
  }
  const idx: number[] = []
  for (let j = 0; j < R - 1; j++) {
    for (let i = 0; i < C; i++) {
      const i1 = (i + 1) % C
      const a0 = j * C + i
      const a1 = j * C + i1
      const b0 = a0 + C
      const b1 = a1 + C
      idx.push(a0, a1, b0, a1, b1, b0)
    }
  }
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  body.setIndex(idx)
  body.computeVertexNormals()
  parts.push(finalize(body, null, 0, 1))

  /**
   * 沿著身體中線的一片鰭（在 x = 0 的平面上）。points 是 [z, 鰭高] 由前往後，
   * 鰭根貼著背（side = 1）或腹（side = -1）；鰭尖漸變成鰭尖色。
   */
  const finStrip = (points: [number, number][], side: 1 | -1, base = fin, edge = tip) => {
    const v: number[] = []
    const cc: number[] = []
    const rootY = (z: number) => side * (side > 0 ? upper(z) : lower(z)) * 0.9
    const ec = (hgt: number) => base.clone().lerp(edge, smoothstep(0.02, 0.12, Math.abs(hgt)))
    for (let i = 0; i < points.length - 1; i++) {
      const [z0, h0] = points[i]!
      const [z1, h1] = points[i + 1]!
      const r0 = rootY(z0)
      const r1 = rootY(z1)
      const t0 = r0 + side * h0
      const t1 = r1 + side * h1
      v.push(0, r0, z0, 0, t0, z0, 0, r1, z1, 0, t0, z0, 0, t1, z1, 0, r1, z1)
      for (const cl of [base, ec(h0), base, ec(h0), ec(h1), base]) cc.push(cl.r, cl.g, cl.b)
    }
    parts.push(finalize(tris(v, cc), null, finGlow))
  }
  /** 依 t 範圍與鰭高函式取樣出一片鰭。 */
  const finAlong = (t0: number, t1: number, n: number, height: (u: number) => number) => {
    const pts: [number, number][] = []
    for (let i = 0; i <= n; i++) {
      const u = i / n
      pts.push([zAt(b, t0 + (t1 - t0) * u), height(u)])
    }
    return pts
  }

  // ── 尾鰭 ──
  const root = tailRoot(b)
  const tailV: number[] = []
  const shape = b.tailShape ?? 'fork'
  if (b.truncate) {
    // 翻車魚的舵鰭：沿著切齊的後緣一圈波浪狀的短鰭
    const n = 9
    const H = h * 0.8
    for (let i = 0; i < n; i++) {
      const a0 = -1.35 + (i / n) * 2.7
      const a1 = -1.35 + ((i + 1) / n) * 2.7
      const r0 = tail * (0.75 + (i % 2) * 0.25)
      const r1 = tail * (0.75 + ((i + 1) % 2) * 0.25)
      tailV.push(
        0,
        0,
        root + 0.02,
        0,
        Math.sin(a0) * H,
        -back - Math.cos(a0) * r0,
        0,
        Math.sin(a1) * H,
        -back - Math.cos(a1) * r1,
      )
    }
  } else if (shark) {
    // 歪尾：上葉長、下葉短
    const end = -back
    tailV.push(0, h * 0.25, root, 0, tail * 0.85, end - tail * 1.05, 0, 0, end - tail * 0.3)
    tailV.push(0, h * 0.25, root, 0, 0, end - tail * 0.3, 0, -h * 0.2, root)
    tailV.push(0, -h * 0.2, root, 0, 0, end - tail * 0.3, 0, -tail * 0.45, end - tail * 0.45)
  } else if (shape === 'round') {
    const n = 7
    for (let i = 0; i < n; i++) {
      const a0 = -0.9 + (i / n) * 1.8
      const a1 = -0.9 + ((i + 1) / n) * 1.8
      tailV.push(
        0,
        0,
        root,
        0,
        Math.sin(a0) * tail * 0.8,
        root - 0.04 - Math.cos(a0) * tail,
        0,
        Math.sin(a1) * tail * 0.8,
        root - 0.04 - Math.cos(a1) * tail,
      )
    }
  } else if (shape === 'point') {
    tailV.push(0, tail * 0.6, root, 0, -tail * 0.6, root, 0, 0, root - 0.06 - tail * 1.4)
  } else {
    const notch = shape === 'lunate' ? 0.18 : 0.55
    const spread = shape === 'lunate' ? 1.05 : 0.85
    const end = -back
    tailV.push(0, 0, root, 0, tail * spread, end - tail, 0, 0, end - tail * notch)
    tailV.push(0, 0, root, 0, 0, end - tail * notch, 0, -tail * spread, end - tail)
  }
  parts.push(finalize(tris(tailV), tip, finGlow))

  // 鞭狀尾
  if (b.whip && !inflated) {
    const from = new THREE.Vector3(0, 0, root - tail * 0.5)
    const to = new THREE.Vector3(0, -0.02, root - tail * 0.5 - b.whip)
    parts.push(finalize(rod(from, to, 0.016, 0.003), fin, finGlow))
    if (sp.glow > 0.5) parts.push(finalize(sphere(0.03, to.x, to.y, to.z), fin, 1.6))
  }

  // ── 背鰭、臀鰭 ──
  const trail = b.finTrail ?? 0
  if (inflated) {
    // 膨脹時鰭都貼著身體，只剩小小的背鰭和臀鰭
    finStrip(
      finAlong(-0.45, -0.8, 3, (u) => 0.04 * Math.sin(Math.PI * u)),
      1,
    )
    finStrip(
      finAlong(-0.45, -0.8, 3, (u) => 0.04 * Math.sin(Math.PI * u)),
      -1,
    )
  } else if (eel) {
    // 鰻形：背鰭與臀鰭是沿著身體的一長條
    finStrip(
      finAlong(0.55, -0.95, 12, () => dorsal),
      1,
    )
    finStrip(
      finAlong(0.05, -0.95, 10, () => dorsal * 0.8),
      -1,
    )
  } else if (shark) {
    // 鯊魚：高聳的三角形背鰭，後緣內凹；小小的第二背鰭和臀鰭
    finStrip(
      [
        [zAt(b, 0.2), 0],
        [zAt(b, 0.02), dorsal * 0.75],
        [zAt(b, -0.12), dorsal],
        [zAt(b, -0.14), dorsal * 0.45],
        [zAt(b, -0.2), 0],
      ],
      1,
    )
    finStrip(
      finAlong(-0.6, -0.75, 2, (u) => dorsal * 0.28 * Math.sin(Math.PI * u)),
      1,
    )
    finStrip(
      finAlong(-0.55, -0.72, 2, (u) => dorsal * 0.25 * Math.sin(Math.PI * u)),
      -1,
    )
  } else if (b.truncate) {
    // 翻車魚：背鰭與臀鰭是後方上下對稱的兩片高鰭
    // 前緣斜斜往後掠，像兩片刀刃
    const tall = (u: number) =>
      dorsal *
      Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.95))), 0.6) *
      (0.4 + 0.6 * u)
    finStrip(finAlong(0.1, -0.95, 8, tall), 1)
    finStrip(finAlong(0.1, -0.95, 8, tall), -1)
  } else {
    const spines = b.spinyDorsal ?? 0
    const end1 = b.dorsal2 ? -0.1 : -0.55
    if (spines > 0) {
      // 硬棘背鰭：一根根棘之間是凹下去的鰭膜
      const pts: [number, number][] = []
      const t0 = 0.42
      for (let i = 0; i <= spines * 2; i++) {
        const u = i / (spines * 2)
        const t = t0 + (end1 - t0) * u
        const peak = i % 2 === 1
        const env = Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.85))
        pts.push([zAt(b, t), dorsal * env * (peak ? 1 : 0.4)])
      }
      if (!b.dorsal2)
        pts.push([zAt(b, end1) - trail, dorsal * 0.35 + trail * 0.3], [zAt(b, -0.7), 0])
      finStrip(pts, 1, fin, b.stripedFins ? back3 : tip)
    } else if (!b.sail) {
      const pts = finAlong(
        0.3,
        end1,
        5,
        (u) => dorsal * (u < 0.3 ? 0.4 + (u / 0.3) * 0.6 : 1 - (u - 0.3) * 0.7),
      )
      if (trail) pts.push([zAt(b, end1) - trail, dorsal * 0.4 + trail * 0.3])
      pts.push([zAt(b, end1 - 0.12), 0])
      finStrip(pts, 1)
    }
    if (b.dorsal2) {
      const d2 = b.dorsal2
      // 鐮刀形：前緣高、後緣往後拖
      finStrip(
        [
          [zAt(b, -0.3), 0],
          [zAt(b, -0.38), d2],
          [zAt(b, -0.42) - d2 * 0.6, d2 * 0.9],
          [zAt(b, -0.5), 0.01],
          [zAt(b, -0.56), 0],
        ],
        1,
      )
    }
    // 臀鰭
    const a = b.dorsal2 ?? dorsal * 0.5
    const anal: [number, number][] = [
      [zAt(b, -0.25), 0],
      [zAt(b, -0.38), a],
      [zAt(b, -0.45) - trail, a * 0.8 + trail * 0.4],
      [zAt(b, -0.6), 0],
    ]
    finStrip(anal, -1)
  }
  // 帆狀背鰭：沿背部的一整片高鰭，頂緣是弧形
  if (b.sail && !inflated) {
    const top = (u: number) => b.sail! * Math.sin(Math.PI * Math.min(1, 0.15 + u * 1.1)) + 0.02
    finStrip(finAlong(0.65, -0.65, 10, top), 1, fin, b.stripedFins ? back3 : tip)
  }
  // 離鰭：第二背鰭到尾巴之間的一排小鰭
  for (let i = 0; i < (b.finlets ?? 0); i++) {
    const t = -0.62 - (i / Math.max(1, (b.finlets ?? 1) - 1)) * 0.28
    const z = zAt(b, t)
    for (const side of [1, -1] as const) {
      const r = side * (side > 0 ? upper(z) : lower(z)) * 0.9
      parts.push(
        finalize(
          tris([0, r, z + 0.012, 0, r + side * 0.028, z - 0.02, 0, r, z - 0.018]),
          tip,
          finGlow,
        ),
      )
    }
  }

  // ── 胸鰭 ──
  const pz = zAt(b, gillT - 0.06)
  if (!b.noPectoral && !eel) {
    for (const s of [1, -1]) {
      const v: number[] = []
      const cc: number[] = []
      if (shark) {
        // 往後掠、稍微往下的大胸鰭
        const y = -lower(pz) * 0.55
        const x = surfaceX(pz, y) * 0.9
        v.push(s * x, y, pz, s * (x + 0.2), y - 0.13, pz - 0.22, s * x, y, pz - 0.14)
        for (let k = 0; k < 3; k++) cc.push(tip.r, tip.g, tip.b)
      } else {
        const fan = inflated ? 0.06 : (b.fanPectoral ?? 0.1 + h * 0.4)
        const rays = b.fanPectoral ? 7 : 4
        const y = -h * 0.15
        const x = surfaceX(pz, y) * 0.95
        const from = b.fanPectoral ? -0.15 : -0.35
        const to = b.fanPectoral ? -1.45 : -1.0
        for (let i = 0; i < rays; i++) {
          const a0 = from + ((to - from) * i) / rays
          const a1 = from + ((to - from) * (i + 1)) / rays
          const p0 = [s * (x + fan * 0.35), y + Math.sin(a0) * fan, pz - Math.cos(a0) * fan]
          const p1 = [s * (x + fan * 0.35), y + Math.sin(a1) * fan, pz - Math.cos(a1) * fan]
          v.push(s * x, y, pz, ...p0, ...p1)
          const cl = b.stripedFins && i % 2 === 1 ? back3 : fin
          cc.push(fin.r, fin.g, fin.b, cl.r, cl.g, cl.b, cl.r, cl.g, cl.b)
        }
      }
      parts.push(finalize(tris(v, cc), null, finGlow))
    }
  }

  // ── 腹鰭 ──
  if (!eel && !inflated && !b.truncate) {
    const z = zAt(b, shark ? -0.35 : 0.12)
    const ly = -lower(z) * 0.85
    const pel = 0.04 + h * 0.2
    const trailP = b.pelvicTrail ?? 0
    for (const s of [1, -1]) {
      const x = surfaceX(z, ly) * 0.8
      parts.push(
        finalize(
          tris([
            s * x,
            ly,
            z,
            s * (x + 0.02),
            ly - pel - trailP,
            z - pel * 0.8 - trailP * 0.5,
            s * x,
            ly,
            z - 0.07,
          ]),
          tip,
          finGlow,
        ),
      )
    }
  }

  // ── 身上的刺 ──
  const spikeN = Math.round((b.spikes ?? 0) * (inflated ? 1.6 : 1))
  for (let i = 0; i < spikeN; i++) {
    const zt = (rand() * 2 - 1) * 0.85
    const ang = rand() * Math.PI * 2
    const z = zAt(b, zt)
    const hw = bodyHalfWidth(b, zt)
    const hy = Math.sin(ang) >= 0 ? upper(z) : lower(z)
    const p = new THREE.Vector3(Math.cos(ang) * hw, Math.sin(ang) * hy, z)
    // 平常刺貼著身體往後倒；膨脹時整根豎起來
    const out = new THREE.Vector3(Math.cos(ang), Math.sin(ang), zt * 0.8).normalize()
    const dir = inflated
      ? out
      : out
          .multiplyScalar(0.35)
          .add(new THREE.Vector3(0, 0, -1))
          .normalize()
    const len = inflated ? 0.13 : 0.03 + h * 0.05
    const cone = new THREE.ConeGeometry(inflated ? 0.018 : 0.01, len, 4)
    cone.translate(0, len / 2, 0)
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
    cone.translate(p.x, p.y, p.z)
    parts.push(finalize(cone, inflated ? WHITE.clone().lerp(fin, 0.4) : fin, finGlow * 0.5))
  }

  // ── 雙髻鯊的槌狀頭 ──
  const ez = zAt(b, eyeT)
  const hammerX = b.hammer ? bodyHalfWidth(b, eyeT) + b.hammer : 0
  if (b.hammer) {
    const bar = new THREE.BoxGeometry(hammerX * 2, upper(ez) * 0.45, 0.09).translate(
      0,
      upper(ez) * 0.1,
      ez,
    )
    parts.push(finalize(bar, back3, 0, 1))
  }
  // ── 眼睛 ──
  if (!b.eyeless) {
    const eyeR = (0.045 + sp.body.height * 0.12) * (b.eyeScale ?? 1) * (shark ? 0.55 : 1)
    const glowEye = sp.glow > 0.5
    // 鯊魚的眼睛是深色的，沒有卡通眼白
    const sclera = new THREE.Color(glowEye ? sp.fin : shark ? 0x23262b : 0xffffff)
    const pupil = new THREE.Color(0x05060a)
    const ey = b.hammer ? upper(ez) * 0.1 : upper(ez) * (eel ? 0.35 : shark ? 0.3 : 0.4)
    const ex = b.hammer ? hammerX / 0.92 : surfaceX(ez, ey)
    for (const s of [1, -1]) {
      parts.push(finalize(sphere(eyeR, s * ex * 0.92, ey, ez), sclera, glowEye ? 0.9 : 0, 1))
      parts.push(
        finalize(sphere(eyeR * 0.55, s * (ex * 0.92 + eyeR * 0.6), ey, ez + eyeR * 0.3), pupil, 0),
      )
    }
  }

  // ── 吻部的長劍 ──
  if (b.bill) {
    const from = new THREE.Vector3(0, upper(front * 0.95) * 0.3, front * 0.95)
    const to = new THREE.Vector3(0, 0, front + b.bill)
    parts.push(finalize(rod(from, to, 0.016, 0.002), back3, 0, 1))
  }
  // ── 尖牙 ──
  if (b.fangs && !inflated) {
    const n = 3
    for (let i = 0; i < n; i++) {
      const z = front * (0.97 - (i / n) * mouthLen * 1.2)
      const t = tAt(b, z)
      const my = mouthY * bodyHalfHeight(b, t, mouthY >= 0)
      const mx = surfaceX(z, my)
      const len = b.fangs * (1 - i * 0.25)
      for (const s of [1, -1]) {
        const base = new THREE.Vector3(s * mx * 0.9, my + 0.005, z)
        parts.push(
          finalize(rod(base, base.clone().add(new THREE.Vector3(0, -len, 0.005)), 0.009), WHITE, 0),
        )
        const lo = new THREE.Vector3(s * mx * 0.9, my - 0.005, z - 0.02)
        parts.push(
          finalize(
            rod(lo, lo.clone().add(new THREE.Vector3(0, len * 0.8, 0.005)), 0.008),
            WHITE,
            0,
          ),
        )
      }
    }
  }
  // ── 頭頂的冠羽 ──
  if (b.crest) {
    for (let i = 0; i < 5; i++) {
      const z = zAt(b, 0.72 - i * 0.04)
      const y = upper(z) * 0.9
      const len = b.crest * (1 - i * 0.12)
      parts.push(
        finalize(tris([0, y, z + 0.01, 0, y + len, z - len * 0.5, 0, y, z - 0.012]), fin, finGlow),
      )
    }
  }
  // ── 三腳魚的長鰭條 ──
  if (b.tripod) {
    const z = zAt(b, 0.05)
    const y = -lower(z) * 0.9
    for (const s of [1, -1]) {
      const from = new THREE.Vector3(s * 0.02, y, z)
      parts.push(
        finalize(
          rod(from, new THREE.Vector3(s * 0.05, y - b.tripod, z - b.tripod * 0.2), 0.008, 0.004),
          fin,
          finGlow,
        ),
      )
    }
    const from = new THREE.Vector3(0, -tail * 0.3, root - tail * 0.6)
    parts.push(
      finalize(
        rod(
          from,
          new THREE.Vector3(0, -b.tripod * 0.85, root - tail - b.tripod * 0.3),
          0.008,
          0.004,
        ),
        fin,
        finGlow,
      ),
    )
  }
  // ── 發光誘餌 ──
  if (b.lure) {
    const from = new THREE.Vector3(0, upper(front * 0.6) * 0.9, front * 0.6)
    const to = new THREE.Vector3(0, h * 1.7, front + 0.1)
    parts.push(...stalk(from, to, new THREE.Color(sp.color), fin))
  }
  // ── 下巴的發光觸鬚 ──
  if (b.barbel) {
    const z = front * 0.84
    const from = new THREE.Vector3(0, -lower(z) * 0.9, z)
    const to = new THREE.Vector3(0, from.y - 0.16, z + 0.08)
    parts.push(...stalk(from, to, new THREE.Color(sp.color), fin))
  }
  // ── 身側發光點 ──
  const n = b.photophores ?? 0
  for (let i = 0; i < n; i++) {
    const t = 0.56 - (i / Math.max(1, n - 1)) * 1.2
    const z = zAt(b, t)
    const y = -lower(z) * 0.55
    const x = surfaceX(z, y)
    for (const s of [1, -1]) parts.push(finalize(sphere(0.014, s * x, y, z), fin, 1.4))
  }

  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error(`無法合併魚的模型：${sp.key}`)
  return merged
}

/** 細柄加上發光的小球（誘餌、觸鬚）。 */
function stalk(
  from: THREE.Vector3,
  to: THREE.Vector3,
  stemColor: THREE.Color,
  glowColor: THREE.Color,
): THREE.BufferGeometry[] {
  return [
    finalize(rod(from, to, 0.012, 0.012), stemColor, 0),
    finalize(sphere(0.06, to.x, to.y, to.z), glowColor, 1.6),
  ]
}

/**
 * 海鳥的模型：體長 1、朝 +z。橢圓身體、圓頭、喙、往後掠的長翅膀（翅尖是鰭色）、扇形尾羽。
 * 翅膀在 |x| 大於身體寬的地方，畫面上用 FLAP_GLSL 依 |x| 上下拍動。
 */
export function buildBirdGeometry(sp: Species): THREE.BufferGeometry {
  const b = sp.body
  const h = b.height
  const w = b.width
  const back = new THREE.Color(sp.color)
  const belly = new THREE.Color(sp.belly)
  const tip = new THREE.Color(sp.fin)
  const beakColor = new THREE.Color(b.patternColor ?? 0xf2b632)
  const parts: THREE.BufferGeometry[] = []

  // 身體：上深下淺
  const body = new THREE.SphereGeometry(0.5, 18, 12)
  body.scale(w * 2, h * 2, 0.8)
  body.translate(0, 0, -0.05)
  const bp = body.getAttribute('position')
  const bc = new Float32Array(bp.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < bp.count; i++) {
    c.lerpColors(belly, back, smoothstep(-0.3, 0.6, bp.getY(i) / h))
    bc.set([c.r, c.g, c.b], i * 3)
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3))
  parts.push(finalize(body, null, 0, 1))

  // 頭與眼睛
  const hr = h * 1.05
  const hz = 0.36
  const hy = h * 0.55
  parts.push(finalize(new THREE.SphereGeometry(hr, 14, 10).translate(0, hy, hz), back, 0, 1))
  for (const s of [1, -1]) {
    parts.push(
      finalize(
        sphere(hr * 0.22, s * hr * 0.78, hy + hr * 0.2, hz + hr * 0.35),
        new THREE.Color(0x111111),
        0,
      ),
    )
  }
  // 喙
  const beak = b.beak ?? 0.14
  const from = new THREE.Vector3(0, hy - hr * 0.1, hz + hr * 0.7)
  parts.push(
    finalize(
      rod(from, from.clone().add(new THREE.Vector3(0, -beak * 0.12, beak)), hr * 0.32, 0.004),
      beakColor,
      0,
      1,
    ),
  )

  // 翅膀：水平的一片，翅根在身體兩側，往外往後掠
  const span = (b.wingspan ?? 1.5) / 2
  const y = h * 0.35
  for (const s of [1, -1]) {
    const pts: [number, number, number][] = [
      [w * 0.7, 0.14, 0],
      [span * 0.45, 0.12, 0.2],
      [span, -0.12, 1],
      [span * 0.55, -0.16, 0.6],
      [w * 0.7, -0.2, 0],
    ]
    const v: number[] = []
    const cc: number[] = []
    for (let i = 1; i < pts.length - 1; i++) {
      for (const p of [pts[0]!, pts[i]!, pts[i + 1]!]) {
        v.push(s * p[0], y, p[1])
        const col = back.clone().lerp(tip, smoothstep(0.3, 0.9, p[2]))
        cc.push(col.r, col.g, col.b)
      }
    }
    parts.push(finalize(tris(v, cc), null, 0))
  }
  // 尾羽
  const tl = b.tail
  parts.push(
    finalize(
      tris([0, h * 0.2, -0.38, tl * 0.6, h * 0.25, -0.42 - tl, -tl * 0.6, h * 0.25, -0.42 - tl]),
      back,
      0,
    ),
  )

  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error(`無法合併海鳥的模型：${sp.key}`)
  return merged
}

/** 依物種選模型：海鳥或魚。 */
export function buildSpeciesGeometry(
  sp: Species,
  opts: FishBuildOptions = {},
): THREE.BufferGeometry {
  return sp.body.bird ? buildBirdGeometry(sp) : buildFishGeometry(sp, opts)
}
