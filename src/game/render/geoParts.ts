import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Species } from '../sim/species'

/**
 * 生物模型共用的零件。所有零件最後都要經過 finalize，統一成無 index、只有
 * position / normal / color / aGlow / aOutline / aLimb 屬性，才能合併成一個幾何。
 */

/** aLimb：這個部位在頂點動畫裡的角色。 */
export const LIMB = {
  /** 身體。 */
  body: 0,
  /** 腳、鰭狀肢、腕足、觸手。 */
  limb: 1,
  /** 海龜的前鰭：和後鰭分開，拍得比較大。 */
  frontFlipper: 1.25,
  /** 沿著身體邊緣波動的鰭（烏賊的裙邊）、觸角。 */
  fin: 2,
  /** 甲殼類交替踩地的兩組步足。 */
  stepA: 3,
  stepB: 4,
} as const

/**
 * outline = 1 的部位（身體、眼睛）會畫外框。
 */
export function finalize(
  g: THREE.BufferGeometry,
  color: THREE.Color | null,
  glow: number,
  outline = 0,
  limb = 0,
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
  const fill = (v: number) => new THREE.Float32BufferAttribute(new Float32Array(count).fill(v), 1)
  ng.setAttribute('aGlow', fill(glow))
  ng.setAttribute('aOutline', fill(outline))
  ng.setAttribute('aLimb', fill(limb))
  return ng
}

export function tris(verts: number[], colors?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

export function sphere(r: number, x: number, y: number, z: number, seg = 8): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.75))).translate(x, y, z)
}

/** 橢球：三軸半徑 rx、ry、rz。 */
export function ellipsoid(
  rx: number,
  ry: number,
  rz: number,
  x: number,
  y: number,
  z: number,
  seg = 12,
): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.75)))
    .scale(rx, ry, rz)
    .translate(x, y, z)
}

/** 從 from 指向 to 的細圓錐（尖牙、硬棘、鞭狀尾、腳）；r1 是尖端的半徑。 */
export function rod(
  from: THREE.Vector3,
  to: THREE.Vector3,
  r0: number,
  r1 = 0,
  seg = 5,
): THREE.BufferGeometry {
  const len = Math.max(1e-4, from.distanceTo(to))
  const g = new THREE.CylinderGeometry(r1, r0, len, seg)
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

/** 沿著一串點的分節細管（觸手、腳）：每一節是一根圓錐，半徑從 r0 漸細到 r1。 */
export function limbPath(points: THREE.Vector3[], r0: number, r1: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const n = points.length - 1
  for (let i = 0; i < n; i++) {
    const a = r0 + (r1 - r0) * (i / n)
    const b = r0 + (r1 - r0) * ((i + 1) / n)
    out.push(rod(points[i]!, points[i + 1]!, a, b))
  }
  return out
}

export function v3(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z)
}

/** 花紋：回傳 true 表示這個點（單位球座標，z 為頭尾方向）要塗上花紋色。 */
export function patternAt(sp: Species, x: number, y: number, z: number): boolean {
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

/** 一個點的顏色：(ux, uy, uz) 是單位球座標（各在 -0.5..0.5）。 */
export type Paint = (ux: number, uy: number, uz: number, c: THREE.Color) => void

/** 背深腹淺，再疊上物種的花紋。 */
export function speciesPaint(sp: Species, top = sp.color, bottom = sp.belly): Paint {
  const back = new THREE.Color(top)
  const belly = new THREE.Color(bottom)
  const pat = new THREE.Color(sp.body.patternColor ?? 0)
  return (ux, uy, uz, c) => {
    c.lerpColors(belly, back, THREE.MathUtils.smoothstep(uy / 0.5, -0.5, 0.4))
    if (patternAt(sp, ux, uy, uz)) c.lerp(pat, 0.85)
  }
}

/**
 * 沿著 y-z 平面上一條中線的管狀身體。rings[i] = [y, z, 半寬, 上半高, 下半高]，
 * 由尾往頭排；兩端半徑為 0 時就是封閉的。橫切面是以 x 為左右的橢圓。
 */
export function tube(
  rings: readonly (readonly [number, number, number, number, number])[],
  paint: Paint,
  segments = 16,
): THREE.BufferGeometry {
  const R = rings.length
  const C = segments
  const pos = new Float32Array(R * C * 3)
  const col = new Float32Array(R * C * 3)
  const c = new THREE.Color()
  const T = new THREE.Vector2()
  for (let j = 0; j < R; j++) {
    const [y, z, hw, hu, hl] = rings[j]!
    // 中線的切線方向（在 y-z 平面上），橫切面的「上」是切線轉 90 度
    const p = rings[Math.max(0, j - 1)]!
    const n = rings[Math.min(R - 1, j + 1)]!
    T.set(n[1] - p[1], n[0] - p[0]).normalize()
    const upZ = -T.y
    const upY = T.x
    const u = j / (R - 1)
    for (let i = 0; i < C; i++) {
      const a = (i / C) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const r = sa >= 0 ? hu : hl
      const k = (j * C + i) * 3
      pos[k] = ca * hw
      pos[k + 1] = y + upY * sa * r
      pos[k + 2] = z + upZ * sa * r
      const rr = Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2))
      paint(ca * 0.5 * rr, sa * 0.5 * rr, u - 0.5, c)
      col.set([c.r, c.g, c.b], k)
    }
  }
  const idx: number[] = []
  for (let j = 0; j < R - 1; j++) {
    for (let i = 0; i < C; i++) {
      const i1 = (i + 1) % C
      const a0 = j * C + i
      const a1 = j * C + i1
      idx.push(a0, a1, a0 + C, a1, a1 + C, a0 + C)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * 沿 z 軸的身體：n 圈，profile(u) 回傳 u（0 尾端～1 吻端）處的 [半寬, 上半高, 下半高, 中線 y]。
 */
export function body(
  z0: number,
  z1: number,
  n: number,
  profile: (u: number) => readonly [number, number, number, number?],
  paint: Paint,
  segments = 16,
): THREE.BufferGeometry {
  const rings: [number, number, number, number, number][] = []
  for (let i = 0; i <= n; i++) {
    // 兩端排得密一點，圓頭才不會尖尖的
    const u = (1 - Math.cos((i / n) * Math.PI)) / 2
    const [hw, hu, hl, y = 0] = profile(u)
    rings.push([y, z0 + (z1 - z0) * u, hw, hu, hl])
  }
  return tube(rings, paint, segments)
}

/** 模型前方為 +Z，瞳孔稍微朝前，反光留在瞳孔上緣。 */
export function eye(x: number, y: number, z: number, r: number, side: number) {
  const px = x + side * r * 0.68
  const pz = z + r * 0.22
  const white = new THREE.Color(0xffffff)
  return [
    finalize(sphere(r, x, y, z), white, 0, 1),
    finalize(sphere(r * 0.55, px, y, pz), new THREE.Color(0x05060a), 0),
    finalize(sphere(r * 0.14, px + side * r * 0.47, y + r * 0.18, pz - r * 0.12, 5), white, 0.18),
  ]
}

export function eyes(x: number, y: number, z: number, r: number) {
  return [...eye(x, y, z, r, 1), ...eye(-x, y, z, r, -1)]
}

/** 一片三角形（雙面），三個點加上顏色。 */
export function tri(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  color: THREE.Color,
  glow = 0,
  limb = 0,
): THREE.BufferGeometry {
  return finalize(tris([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]), color, glow, 0, limb)
}

/** 扇形的鰭：從 root 往 dir 方向張開，兩側各張 spread 弧度，分 n 片。 */
export function fan(
  root: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  n: number,
  color: THREE.Color,
  glow = 0,
  limb = 0,
): THREE.BufferGeometry {
  const v: number[] = []
  for (let i = 0; i < n; i++) {
    const p = a.clone().lerp(b, i / n)
    const q = a.clone().lerp(b, (i + 1) / n)
    // 邊緣稍微往外凸
    const bulge = (t: number) => 1 + 0.15 * Math.sin(Math.PI * t)
    p.sub(root)
      .multiplyScalar(bulge(i / n))
      .add(root)
    q.sub(root)
      .multiplyScalar(bulge((i + 1) / n))
      .add(root)
    v.push(root.x, root.y, root.z, p.x, p.y, p.z, q.x, q.y, q.z)
  }
  return finalize(tris(v), color, glow, 0, limb)
}

export function merge(parts: THREE.BufferGeometry[], key: string): THREE.BufferGeometry {
  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error(`無法合併模型：${key}`)
  return merged
}

/** 沿連續曲線收尖，截面以平行移動的法線定向，急彎處也不會斷成數截。 */
export function tendril(
  points: THREE.Vector3[],
  radius: (u: number) => number,
  segments = 16,
  sides = 6,
) {
  const curve = new THREE.CatmullRomCurve3(points)
  const g = new THREE.TubeGeometry(curve, segments, 1, sides, false)
  const p = g.getAttribute('position')
  for (let j = 0; j <= segments; j++) {
    const u = j / segments,
      center = curve.getPointAt(u),
      r = radius(u)
    for (let k = 0; k <= sides; k++) {
      const i = j * (sides + 1) + k
      const v = new THREE.Vector3()
        .fromBufferAttribute(p, i)
        .sub(center)
        .multiplyScalar(r)
        .add(center)
      p.setXYZ(i, v.x, v.y, v.z)
    }
  }
  g.computeVertexNormals()
  return g
}
