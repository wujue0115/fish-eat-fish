import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { lerp, mulberry32, smoothstep } from '../sim/math'

/**
 * 程序生成的卡通造景模型（單位：公尺，底部在 y = 0）。
 * 每個模型都有 position / normal / color / aGlow 屬性，顏色偏白的部分會被 instanceColor 染色。
 */

type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.Color

const Y = new THREE.Vector3(0, 1, 0)

function part(
  g: THREE.BufferGeometry,
  color: THREE.Color | ColorFn,
  glow = 0,
): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  ng.deleteAttribute('uv')
  if (!ng.getAttribute('normal')) ng.computeVertexNormals()
  const pos = ng.getAttribute('position')
  const nor = ng.getAttribute('normal')
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const c =
      typeof color === 'function'
        ? color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i))
        : color
    colors.set([c.r, c.g, c.b], i * 3)
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  ng.setAttribute(
    'aGlow',
    new THREE.Float32BufferAttribute(new Float32Array(pos.count).fill(glow), 1),
  )
  return ng
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!g) throw new Error('無法合併造景模型')
  return g
}

function cylinderBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  radial = 6,
): THREE.BufferGeometry {
  const dir = b.clone().sub(a)
  const len = dir.length()
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()))
  g.translate(a.x, a.y, a.z)
  return g
}

function ball(r: number, at: THREE.Vector3, w = 7, h = 5): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, w, h).translate(at.x, at.y, at.z)
}

/** 有份量的圓滑球體：索引化後重算法線，卡通光照和外框都需要平滑法線。 */
function blob(detail: number, displace: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  g = mergeVertices(g)
  const pos = g.getAttribute('position')
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    displace(v)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

const c = (hex: number) => new THREE.Color(hex)

/** 有葉片的海草：彎曲的莖＋交錯生長的葉子，從深綠漸層到亮綠。 */
export function kelpGeometry(height: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const base = c(0x2b6a35)
  const tip = c(0x9ad86e)
  const leafBase = c(0x3f8a3c)
  const gradient = (y: number) => base.clone().lerp(tip, Math.min(1, y / height))
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    pts.push(
      new THREE.Vector3(
        Math.sin(t * 2.2 + seed) * 0.4 * t,
        t * height,
        Math.cos(t * 1.7 + seed) * 0.25 * t,
      ),
    )
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  const parts = [
    part(
      new THREE.TubeGeometry(curve, Math.ceil(height * 1.5), 0.05 + height * 0.004, 5, false),
      (_x, y) => gradient(y),
    ),
  ]
  const scale = Math.pow(height / 12, 0.35)
  let side = rand() < 0.5 ? 1 : -1
  for (let y = 0.9; y < height - 0.4; y += 0.75 + rand() * 0.45) {
    const t = y / height
    const p = curve.getPointAt(t)
    const len = (0.55 + Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.65) * scale
    const leaf = new THREE.SphereGeometry(1, 6, 4)
    leaf.scale(len * 0.3, len, 0.06)
    leaf.translate(0, len * 0.85, 0)
    leaf.rotateZ(side * (0.55 + rand() * 0.35))
    leaf.rotateY(rand() * Math.PI)
    leaf.translate(p.x, p.y, p.z)
    const leafColor = leafBase.clone().lerp(tip, t)
    parts.push(part(leaf, leafColor))
    side = -side
  }
  return merge(parts)
}

/** 分枝珊瑚：遞迴長出的枝條，末端是圓球（深海版的末端會發光）。 */
export function branchCoralGeometry(seed: number, glowTips: boolean): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const stem = c(0xd9d9d9)
  const tipColor = c(0xffffff)
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const b = a.clone().addScaledVector(dir, len)
    parts.push(part(cylinderBetween(a, b, r, r * 0.78), stem))
    if (depth === 0) {
      parts.push(part(ball(r * 1.35, b), tipColor, glowTips ? 1 : 0))
      return
    }
    const k = 2 + (rand() < 0.35 ? 1 : 0)
    for (let i = 0; i < k; i++) {
      const nd = dir
        .clone()
        .add(new THREE.Vector3(rand() - 0.5, rand() * 0.2, rand() - 0.5).multiplyScalar(1.6))
        .add(Y.clone().multiplyScalar(0.35))
        .normalize()
      grow(b, nd, len * (0.7 + rand() * 0.15), r * 0.72, depth - 1)
    }
  }
  grow(new THREE.Vector3(), Y.clone(), 0.5, 0.1, 3)
  return merge(parts)
}

/** 桌形珊瑚：短莖上頂著一兩層扁平的圓盤。 */
export function tableCoralGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const light = c(0xffffff)
  const dark = c(0xbdbdbd)
  const shade: ColorFn = (_x, _y, _z, _nx, ny) =>
    dark.clone().lerp(light, smoothstep(-0.3, 0.6, ny))
  const parts = [
    part(cylinderBetween(new THREE.Vector3(), new THREE.Vector3(0, 0.75, 0), 0.16, 0.1), dark),
  ]
  const disc = new THREE.SphereGeometry(1, 12, 6)
  disc.scale(1.1, 0.16, 0.9)
  disc.translate(0, 0.8, 0)
  parts.push(part(disc, shade))
  if (rand() < 0.7) {
    const x = (rand() - 0.5) * 0.8
    parts.push(
      part(
        cylinderBetween(
          new THREE.Vector3(x * 0.3, 0, 0.1),
          new THREE.Vector3(x, 0.42, 0.2),
          0.1,
          0.07,
        ),
        dark,
      ),
    )
    const d2 = new THREE.SphereGeometry(1, 10, 5)
    d2.scale(0.6, 0.12, 0.5)
    d2.translate(x, 0.45, 0.2)
    parts.push(part(d2, shade))
  }
  return merge(parts)
}

/** 腦紋珊瑚：壓扁的圓球，表面有起伏的紋路。 */
export function brainCoralGeometry(seed: number): THREE.BufferGeometry {
  const g = blob(3, (v) => {
    const ridge = Math.sin(v.x * 9 + seed) * Math.sin(v.z * 9 - seed) + Math.sin((v.x + v.z) * 6)
    v.multiplyScalar(0.8 * (1 + ridge * 0.03))
    v.y = v.y < -0.2 ? -0.2 + (v.y + 0.2) * 0.2 : v.y * 0.7
    v.y += 0.2
  })
  const light = c(0xffffff)
  const dark = c(0xb0b0b0)
  return merge([
    part(g, (x, _y, z) =>
      dark.clone().lerp(light, 0.5 + 0.5 * Math.sin(x * 14 + Math.sin(z * 9) * 2 + seed)),
    ),
  ])
}

/** 圓潤的石頭；mossy 時頂面長青苔。 */
export function rockGeometry(seed: number, mossy: boolean): THREE.BufferGeometry {
  const g = blob(2, (v) => {
    const r =
      1 +
      0.16 * Math.sin(v.x * 3 + seed) +
      0.12 * Math.sin(v.y * 5 + seed * 2) +
      0.1 * Math.sin(v.z * 4 + seed * 3)
    v.multiplyScalar(r)
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.2
    v.y += 0.35
  })
  const top = c(0xb4bfca)
  const bottom = c(0x5d6874)
  const moss = c(0x6cae4f)
  return merge([
    part(g, (_x, y, _z, _nx, ny) => {
      const col = bottom.clone().lerp(top, smoothstep(0, 1.4, y))
      return mossy ? col.lerp(moss, smoothstep(0.45, 0.8, ny)) : col
    }),
  ])
}

/** 熱泉管蟲：一叢白色長管，頂端是會發光的紅色羽鰓。 */
export function tubeWormGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const tube = c(0xefe6d6)
  const plume = c(0xff3b5c)
  const parts: THREE.BufferGeometry[] = []
  const n = 6 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const a = new THREE.Vector3((rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9)
    const h = 0.6 + rand() * 1.1
    const b = a.clone().add(new THREE.Vector3((rand() - 0.5) * 0.3, h, (rand() - 0.5) * 0.3))
    parts.push(part(cylinderBetween(a, b, 0.07, 0.06), tube))
    const p = new THREE.SphereGeometry(1, 7, 5)
    p.scale(0.11, 0.17, 0.11)
    p.translate(b.x, b.y + 0.1, b.z)
    parts.push(part(p, plume, 1))
  }
  return merge(parts)
}

/** 海葵：短短的底座加上一圈會擺動的觸手。 */
export function anemoneGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const base = c(0xc9c9c9)
  const tentacle = c(0xffffff)
  const parts = [
    part(cylinderBetween(new THREE.Vector3(), new THREE.Vector3(0, 0.35, 0), 0.35, 0.3, 10), base),
  ]
  const n = 14
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rand() * 0.3
    const r = 0.12 + rand() * 0.15
    const a = new THREE.Vector3(Math.cos(ang) * r, 0.33, Math.sin(ang) * r)
    const out = lerp(0.3, 0.7, rand())
    const dir = new THREE.Vector3(Math.cos(ang) * out, 1, Math.sin(ang) * out).normalize()
    const len = 0.45 + rand() * 0.35
    const b = a.clone().addScaledVector(dir, len)
    parts.push(part(cylinderBetween(a, b, 0.05, 0.025, 5), tentacle))
    parts.push(part(ball(0.04, b, 5, 4), tentacle))
  }
  return merge(parts)
}
