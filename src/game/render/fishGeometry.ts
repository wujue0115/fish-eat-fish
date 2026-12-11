import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, mulberry32, smoothstep } from '../sim/math'
import type { Species } from '../sim/species'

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

function tris(verts: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  g.computeVertexNormals()
  return g
}

function sphere(r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, 8, 6).translate(x, y, z)
}

/** 身體沿體長方向的粗細（t：頭 +1、尾 -1）。 */
function taper(t: number, eel: boolean): number {
  if (eel) return t < 0 ? 1 - Math.pow(-t, 2.2) * 0.85 : 1 - Math.pow(t, 3) * 0.45
  return t < 0 ? 1 - Math.pow(-t, 1.3) * 0.72 : 1 - t * t * 0.2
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

/** 程序生成魚的模型：體長 1、朝 +z，尾巴在 -z。 */
export function buildFishGeometry(sp: Species): THREE.BufferGeometry {
  const { height: h, width: w, tail, dorsal } = sp.body
  const b = sp.body
  const snout = b.snout ?? 0
  const eel = b.eel ?? false
  const back = new THREE.Color(sp.color)
  const belly = new THREE.Color(sp.belly)
  const fin = new THREE.Color(sp.fin)
  const patternColor = new THREE.Color(b.patternColor ?? 0x000000)
  const parts: THREE.BufferGeometry[] = []
  const rand = mulberry32(sp.key.length * 7919 + sp.key.charCodeAt(0) * 131)

  // 身體：把球壓成紡錘形，尾端收窄
  const detail = b.pattern ? [36, 22] : eel ? [32, 12] : [20, 14]
  const body = new THREE.SphereGeometry(0.5, detail[0], detail[1])
  body.rotateX(Math.PI / 2)
  const pos = body.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = z / 0.5
    const k = taper(t, eel)
    pos.setXYZ(i, x * 2 * w * k, y * 2 * h * k * (y < 0 ? 0.85 : 1), t > 0 ? z * (1 + snout) : z)
    c.lerpColors(belly, back, smoothstep(-0.5, 0.4, clamp(y / 0.5, -1, 1)))
    if (patternAt(sp, x, y, z)) c.lerp(patternColor, 0.85)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  body.computeVertexNormals()
  parts.push(finalize(body, null, 0, 1))

  const finGlow = sp.glow
  // 尾鰭
  const tailZ = -0.44
  const tailVerts: number[] = []
  const shape = b.tailShape ?? 'fork'
  if (shape === 'round') {
    const n = 7
    for (let i = 0; i < n; i++) {
      const a0 = -0.9 + (i / n) * 1.8
      const a1 = -0.9 + ((i + 1) / n) * 1.8
      tailVerts.push(
        0,
        0,
        tailZ,
        0,
        Math.sin(a0) * tail * 0.8,
        tailZ - 0.04 - Math.cos(a0) * tail,
        0,
        Math.sin(a1) * tail * 0.8,
        tailZ - 0.04 - Math.cos(a1) * tail,
      )
    }
  } else if (shape === 'point') {
    tailVerts.push(0, tail * 0.6, tailZ, 0, -tail * 0.6, tailZ, 0, 0, tailZ - 0.06 - tail * 1.4)
  } else {
    const notch = shape === 'lunate' ? 0.18 : 0.55
    const spread = shape === 'lunate' ? 1.05 : 0.85
    tailVerts.push(
      0,
      0,
      tailZ,
      0,
      tail * spread,
      -0.5 - tail,
      0,
      0,
      -0.5 - tail * notch,
      0,
      0,
      tailZ,
      0,
      0,
      -0.5 - tail * notch,
      0,
      -tail * spread,
      -0.5 - tail,
    )
  }
  parts.push(finalize(tris(tailVerts), fin, finGlow))

  if (eel) {
    // 鰻形：背鰭與臀鰭是沿著身體的一長條
    const strip: number[] = []
    const seg = 10
    for (let i = 0; i < seg; i++) {
      const z0 = 0.3 - (i / seg) * 0.76
      const z1 = 0.3 - ((i + 1) / seg) * 0.76
      const y0 = h * taper(z0 / 0.5, true)
      const y1 = h * taper(z1 / 0.5, true)
      for (const s of [1, -0.8]) {
        const a = s * y0 * 0.9
        const bb = s * y1 * 0.9
        const d = s * dorsal
        strip.push(0, a, z0, 0, a + d, z0, 0, bb, z1, 0, a + d, z0, 0, bb + d, z1, 0, bb, z1)
      }
    }
    parts.push(finalize(tris(strip), fin, finGlow))
  } else {
    const trail = b.finTrail ?? 0
    // 背鰭、臀鰭
    parts.push(
      finalize(
        tris([
          0,
          h * 0.85,
          0.12,
          0,
          h * 0.85 + dorsal,
          -0.12 - trail,
          0,
          h * 0.8,
          -0.25,
          0,
          -h * 0.75,
          -0.12,
          0,
          -h * 0.75 - dorsal * 0.5 - trail * 0.6,
          -0.28 - trail,
          0,
          -h * 0.65,
          -0.34,
        ]),
        fin,
        finGlow,
      ),
    )
  }
  // 帆狀背鰭：沿背部的一整片高鰭，頂緣是弧形
  if (b.sail) {
    const sail: number[] = []
    const seg = 8
    for (let i = 0; i < seg; i++) {
      const z0 = 0.32 - (i / seg) * 0.62
      const z1 = 0.32 - ((i + 1) / seg) * 0.62
      const base0 = h * taper(z0 / 0.5, eel) * 0.85
      const base1 = h * taper(z1 / 0.5, eel) * 0.85
      const top = (u: number) => b.sail! * Math.sin(Math.PI * Math.min(1, 0.15 + u * 1.1)) + 0.02
      const t0 = base0 + top(i / seg)
      const t1 = base1 + top((i + 1) / seg)
      sail.push(0, base0, z0, 0, t0, z0, 0, base1, z1, 0, t0, z0, 0, t1, z1, 0, base1, z1)
    }
    parts.push(finalize(tris(sail), fin, finGlow))
  }
  // 胸鰭
  const pf = 0.1 + h * 0.4
  for (const s of [1, -1]) {
    parts.push(
      finalize(
        tris([
          s * w * 0.8,
          -h * 0.3,
          0.14,
          s * (w * 0.8 + pf * 0.7),
          -h * 0.6,
          -0.04,
          s * w * 0.8,
          -h * 0.4,
          0,
        ]),
        fin,
        finGlow,
      ),
    )
  }
  // 身上的刺
  const spikes = b.spikes ?? 0
  for (let i = 0; i < spikes; i++) {
    const zt = (rand() * 2 - 1) * 0.8
    const ang = rand() * Math.PI * 2
    const k = taper(zt, eel)
    const ring = Math.sqrt(1 - zt * zt)
    const nx = Math.cos(ang) * ring
    const ny = Math.sin(ang) * ring
    const p = new THREE.Vector3(nx * w * k, ny * h * k * (ny < 0 ? 0.85 : 1), zt * 0.5)
    const dir = new THREE.Vector3(
      nx / Math.max(w, 0.01),
      ny / Math.max(h, 0.01),
      zt * 2,
    ).normalize()
    const len = 0.035 + h * 0.12
    const cone = new THREE.ConeGeometry(0.012, len, 4)
    cone.translate(0, len / 2, 0)
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
    cone.translate(p.x, p.y, p.z)
    parts.push(finalize(cone, fin, finGlow * 0.5))
  }
  // 卡通大眼睛：眼白＋瞳孔（深海魚的眼睛會發光）
  if (!b.eyeless) {
    const eyeR = (0.045 + h * 0.12) * (b.eyeScale ?? 1)
    const glowEye = sp.glow > 0.5
    const sclera = new THREE.Color(glowEye ? sp.fin : 0xffffff)
    const pupil = new THREE.Color(0x05060a)
    const ez = (eel ? 0.38 : 0.3) * (1 + snout)
    const ey = h * (eel ? 0.35 : 0.25)
    for (const s of [1, -1]) {
      parts.push(finalize(sphere(eyeR, s * w * 0.62, ey, ez), sclera, glowEye ? 0.9 : 0, 1))
      parts.push(
        finalize(sphere(eyeR * 0.55, s * (w * 0.62 + eyeR * 0.6), ey, ez + eyeR * 0.3), pupil, 0),
      )
    }
  }
  // 發光誘餌（燈籠巨口）
  if (b.lure) {
    const from = new THREE.Vector3(0, h * 0.9, 0.3)
    const to = new THREE.Vector3(0, h * 1.7, 0.6 + snout)
    parts.push(...stalk(from, to, new THREE.Color(sp.color), fin))
  }
  // 下巴的發光觸鬚
  if (b.barbel) {
    const from = new THREE.Vector3(0, -h * 0.6, 0.42)
    const to = new THREE.Vector3(0, -h * 0.6 - 0.16, 0.5)
    parts.push(...stalk(from, to, new THREE.Color(sp.color), fin))
  }
  // 身側發光點
  const n = b.photophores ?? 0
  for (let i = 0; i < n; i++) {
    const z = 0.28 - (i / Math.max(1, n - 1)) * 0.6
    const t = z / 0.5
    const k = taper(t, eel)
    const half = w * k * Math.sqrt(Math.max(0, 1 - t * t)) * 0.95
    for (const s of [1, -1])
      parts.push(finalize(sphere(0.014, s * half, -h * 0.3 * k, z), fin, 1.4))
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
  const len = from.distanceTo(to)
  const g = new THREE.CylinderGeometry(0.012, 0.012, len, 5)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize(),
    ),
  )
  g.translate(from.x, from.y, from.z)
  return [finalize(g, stemColor, 0), finalize(sphere(0.06, to.x, to.y, to.z), glowColor, 1.6)]
}
