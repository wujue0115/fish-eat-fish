import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, smoothstep } from '../sim/math'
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

/** 程序生成魚的模型：體長 1、朝 +z，尾巴在 -z。 */
export function buildFishGeometry(sp: Species): THREE.BufferGeometry {
  const { height: h, width: w, tail, dorsal } = sp.body
  const snout = sp.body.snout ?? 0
  const back = new THREE.Color(sp.color)
  const belly = new THREE.Color(sp.belly)
  const fin = new THREE.Color(sp.fin)
  const parts: THREE.BufferGeometry[] = []

  // 身體：把球壓成紡錘形，尾端收窄
  const body = new THREE.SphereGeometry(0.5, 20, 14)
  body.rotateX(Math.PI / 2)
  const pos = body.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = z / 0.5
    const k = t < 0 ? 1 - Math.pow(-t, 1.3) * 0.72 : 1 - t * t * 0.2
    pos.setXYZ(i, x * 2 * w * k, y * 2 * h * k * (y < 0 ? 0.85 : 1), t > 0 ? z * (1 + snout) : z)
    c.lerpColors(belly, back, smoothstep(-0.5, 0.4, clamp(y / 0.5, -1, 1)))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  body.computeVertexNormals()
  parts.push(finalize(body, null, 0, 1))

  const finGlow = sp.glow
  // 尾鰭
  parts.push(
    finalize(
      tris([
        0,
        0,
        -0.44,
        0,
        tail * 0.85,
        -0.5 - tail,
        0,
        0,
        -0.5 - tail * 0.55,
        0,
        0,
        -0.44,
        0,
        0,
        -0.5 - tail * 0.55,
        0,
        -tail * 0.85,
        -0.5 - tail,
      ]),
      fin,
      finGlow,
    ),
  )
  // 背鰭、臀鰭
  parts.push(
    finalize(
      tris([
        0,
        h * 0.85,
        0.12,
        0,
        h * 0.85 + dorsal,
        -0.12,
        0,
        h * 0.8,
        -0.25,
        0,
        -h * 0.75,
        -0.12,
        0,
        -h * 0.75 - dorsal * 0.5,
        -0.28,
        0,
        -h * 0.65,
        -0.34,
      ]),
      fin,
      finGlow,
    ),
  )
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
  // 卡通大眼睛：眼白＋瞳孔（深海魚的眼睛會發光）
  const eyeR = 0.045 + h * 0.12
  const glowEye = sp.glow > 0.5
  const sclera = new THREE.Color(glowEye ? sp.fin : 0xffffff)
  const pupil = new THREE.Color(0x05060a)
  const ez = 0.3 * (1 + snout)
  for (const s of [1, -1]) {
    parts.push(finalize(sphere(eyeR, s * w * 0.62, h * 0.25, ez), sclera, glowEye ? 0.9 : 0, 1))
    parts.push(
      finalize(
        sphere(eyeR * 0.55, s * (w * 0.62 + eyeR * 0.6), h * 0.25, ez + eyeR * 0.3),
        pupil,
        0,
      ),
    )
  }
  // 發光誘餌（燈籠巨口）
  if (sp.body.lure) {
    const from = new THREE.Vector3(0, h * 0.9, 0.3)
    const to = new THREE.Vector3(0, h * 1.7, 0.6 + snout)
    const len = from.distanceTo(to)
    const stalk = new THREE.CylinderGeometry(0.012, 0.012, len, 5)
    stalk.rotateX(Math.atan2(to.z - from.z, to.y - from.y))
    stalk.translate(0, (from.y + to.y) / 2, (from.z + to.z) / 2)
    parts.push(finalize(stalk, new THREE.Color(sp.color), 0))
    parts.push(finalize(sphere(0.06, 0, to.y, to.z), fin, 1.6))
  }
  // 身側發光點
  const n = sp.body.photophores ?? 0
  for (let i = 0; i < n; i++) {
    const z = 0.28 - (i / Math.max(1, n - 1)) * 0.6
    const t = z / 0.5
    const k = t < 0 ? 1 - Math.pow(-t, 1.3) * 0.72 : 1 - t * t * 0.2
    const half = w * k * Math.sqrt(Math.max(0, 1 - t * t)) * 0.95
    for (const s of [1, -1])
      parts.push(finalize(sphere(0.014, s * half, -h * 0.3 * k, z), fin, 1.4))
  }

  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error(`無法合併魚的模型：${sp.key}`)
  return merged
}
