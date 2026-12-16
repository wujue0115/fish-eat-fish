import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32, smoothstep } from '../sim/math'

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
  radial = 8,
): THREE.BufferGeometry {
  const dir = b.clone().sub(a)
  const len = dir.length()
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()))
  g.translate(a.x, a.y, a.z)
  return g
}

function ball(r: number, at: THREE.Vector3, w = 10, h = 7): THREE.BufferGeometry {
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

/** 層理岩塊；mossy 時頂面長青苔。 */
export function rockGeometry(seed: number, mossy: boolean): THREE.BufferGeometry {
  const g = blob(1, (v) => {
    const r =
      1 +
      0.16 * Math.sin(v.x * 3 + seed) +
      0.12 * Math.sin(v.y * 5 + seed * 2) +
      0.1 * Math.sin(v.z * 4 + seed * 3)
    v.multiplyScalar(r)
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.2
    v.y = Math.min(v.y, 0.78 + 0.12 * v.x) + 0.35
  })
  const top = c(0x98b8b8)
  const bottom = c(0x485f72)
  const moss = c(0x70946a)
  return merge([
    part(g.toNonIndexed().deleteAttribute('normal'), (_x, y, _z, _nx, ny) => {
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

/** 桶狀海綿：上寬下窄的厚壁桶子，頂端是深色的開口。 */
export function barrelSpongeGeometry(seed: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    pts.push(new THREE.Vector2(0.35 + t * 0.35 + Math.sin(t * 9 + seed) * 0.02, t * 1.3))
  }
  const outer = new THREE.LatheGeometry(pts, 12)
  const light = c(0xffffff)
  const dark = c(0xb5b5b5)
  const hole = new THREE.CircleGeometry(0.66, 12).rotateX(-Math.PI / 2).translate(0, 1.22, 0)
  return merge([
    part(outer, (x, y, z) =>
      dark.clone().lerp(light, 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 12 + y * 3)),
    ),
    part(hole, c(0x3a2a2a)),
  ])
}

/** 管狀海綿：一叢高低不一的管子，管口是深色的洞。 */
export function tubeSpongeGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 3 + Math.floor(rand() * 3)
  for (let i = 0; i < n; i++) {
    const a = new THREE.Vector3((rand() - 0.5) * 0.7, 0, (rand() - 0.5) * 0.7)
    const h = 0.8 + rand() * 1.4
    const r = 0.13 + rand() * 0.08
    const b = a.clone().add(new THREE.Vector3((rand() - 0.5) * 0.4, h, (rand() - 0.5) * 0.4))
    parts.push(part(cylinderBetween(a, b, r * 0.85, r, 8), c(0xffffff)))
    const hole = new THREE.CircleGeometry(r * 0.75, 8)
    hole.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        b.clone().sub(a).normalize(),
      ),
    )
    hole.translate(b.x, b.y + 0.01, b.z)
    parts.push(part(hole, c(0x2a1e24)))
  }
  return merge(parts)
}

/** 海星：扁平的五角星，中間微微隆起。 */
export function starfishGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2
    const r = i % 2 === 0 ? 0.5 : 0.2
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 1,
  })
  g.rotateX(-Math.PI / 2)
  g.translate(0, 0.05, 0)
  return merge([part(g, c(0xffffff))])
}

/** 扇貝：放射狀紋路的半圓殼。 */
export function shellGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  g.scale(1, 0.45, 0.8)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const k = 1 + Math.sin(Math.atan2(z, x) * 11) * 0.05
    pos.setX(i, x * k)
    pos.setZ(i, z * k)
  }
  g.computeVertexNormals()
  const light = c(0xffffff)
  const dark = c(0xc8b8a8)
  return merge([
    part(g, (x, _y, z) => dark.clone().lerp(light, 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 11))),
  ])
}

/** 海膽：深紫色的球，長滿細刺。 */
export function urchinGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const body = c(0x3a1f4a)
  const spine = c(0x5b2d6e)
  const parts = [part(new THREE.SphereGeometry(0.3, 10, 7).translate(0, 0.22, 0), body)]
  const n = 34
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1
    const a = rand() * Math.PI * 2
    const s = Math.sqrt(1 - u * u)
    const dir = new THREE.Vector3(
      Math.cos(a) * s,
      Math.abs(u) * 0.9 + 0.1,
      Math.sin(a) * s,
    ).normalize()
    const from = dir
      .clone()
      .multiplyScalar(0.25)
      .add(new THREE.Vector3(0, 0.22, 0))
    const to = from.clone().addScaledVector(dir, 0.35 + rand() * 0.25)
    parts.push(part(cylinderBetween(from, to, 0.025, 0.004, 3), spine))
  }
  return merge(parts)
}

/** 海鰓：深海泥地上會發光的羽毛狀生物。 */
export function seaPenGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const stem = c(0xd8c8b0)
  const leaf = c(0xffffff)
  const h = 1.2 + rand() * 0.6
  const parts = [
    part(cylinderBetween(new THREE.Vector3(), new THREE.Vector3(0, h, 0), 0.04, 0.03, 5), stem),
  ]
  for (let y = 0.4; y < h; y += 0.1) {
    const len = 0.22 * Math.sin(((y - 0.3) / (h - 0.3)) * Math.PI) + 0.04
    for (const s of [-1, 1]) {
      const l = new THREE.SphereGeometry(1, 5, 3)
      l.scale(len, 0.035, 0.05)
      l.translate(s * len, y, 0)
      parts.push(part(l, leaf, 0.8))
    }
  }
  return merge(parts)
}

/** 旋轉體：接縫的頂點合併後重算法線，表面才是平滑的（沒有一條條裂縫）。 */
function smoothLathe(pts: THREE.Vector2[], segments: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.LatheGeometry(pts, segments)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  g = mergeVertices(g, 1e-4)
  g.computeVertexNormals()
  return g
}

/** 切面分明的模型：每個面各自的法線（水晶的切面）。 */
function faceted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  ng.deleteAttribute('normal')
  ng.computeVertexNormals()
  return ng
}

/**
 * 一根滴水石的輪廓：底部往外擴開埋進地裡，往上慢慢變細，
 * 表面有一圈圈滴水留下的環紋，尖端是圓的。
 */
function dripColumn(rand: () => number, h: number, r: number): THREE.BufferGeometry {
  const pts = [new THREE.Vector2(0, -0.4), new THREE.Vector2(r * 1.6, -0.4)]
  const rings = 4 + rand() * 4
  const phase = rand() * 6.28
  const N = 16
  for (let k = 0; k < N; k++) {
    const t = k / N
    const taper = Math.pow(1 - t, 0.7)
    const flare = 1 + 0.6 * Math.pow(1 - t, 6)
    const ridge = 1 + 0.08 * Math.sin(t * rings * 6.28 + phase) * (1 - t * 0.6)
    pts.push(new THREE.Vector2(Math.max(r * 0.09, r * taper * flare * ridge), t * h))
  }
  pts.push(new THREE.Vector2(r * 0.07, h), new THREE.Vector2(0, h + r * 0.12))
  const g = smoothLathe(pts, 12)
  // 微微彎曲，不會每根都筆直
  const bend = (rand() - 0.5) * h * 0.12
  const bendZ = (rand() - 0.5) * h * 0.12
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i)) / h
    pos.setX(i, pos.getX(i) + bend * t * t)
    pos.setZ(i, pos.getZ(i) + bendZ * t * t)
  }
  g.computeVertexNormals()
  return g
}

/** 背景石柱，兩端外張，縱向溝槽由同一條母線貫穿。高度正規化為 1。 */
export function cavePillarGeometry(): THREE.BufferGeometry {
  const profile = [
    [1, 0],
    [0.74, 0.05],
    [0.48, 0.18],
    [0.34, 0.41],
    [0.42, 0.65],
    [0.52, 0.86],
    [0.8, 0.96],
    [1, 1],
  ] as const
  const g = smoothLathe(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  )
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const groove = 0.88 + 0.12 * Math.cos(5 * Math.atan2(z, x) + y * 1.8)
    pos.setX(i, x * groove + 0.09 * Math.sin(y * 6.28))
    pos.setZ(i, z * groove)
  }
  g.computeVertexNormals()
  const base = c(0x203441),
    rim = c(0x607180)
  return part(g, (_x, y, _z, nx) =>
    base.clone().lerp(rim, 0.3 + 0.23 * nx + 0.28 * Math.sin(y * Math.PI)),
  )
}

/**
 * 石筍（hanging 時是鐘乳石）：一根主柱旁邊長著一兩根矮的，底部連在一起。
 * 原點在地面（鐘乳石在洞頂），主柱高約 1.6～2.4 m，底部半徑約 0.8 m。
 */
export function speleothemGeometry(seed: number, hanging: boolean): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const base = c(0x7d7066)
  const mid = c(0xb3a594)
  const tip = c(0xece2d2)
  const H = 2.4
  const color: ColorFn = (_x, y) => {
    const t = Math.min(1, Math.max(0, y / H))
    return t < 0.5 ? base.clone().lerp(mid, t / 0.5) : mid.clone().lerp(tip, (t - 0.5) / 0.5)
  }
  const parts: THREE.BufferGeometry[] = []
  const mainH = 1.6 + rand() * 0.8
  const mainR = 0.3 + rand() * 0.12
  parts.push(dripColumn(rand, mainH, mainR))
  const side = 1 + Math.floor(rand() * 2)
  for (let i = 0; i < side; i++) {
    const a = rand() * 6.28
    const d = mainR * (0.9 + rand() * 0.5)
    const g = dripColumn(rand, mainH * (0.3 + rand() * 0.35), mainR * (0.5 + rand() * 0.25))
    g.translate(Math.cos(a) * d, 0, Math.sin(a) * d)
    parts.push(g)
  }
  const out = merge(parts.map((g) => part(g, color)))
  // 倒過來掛在洞頂（用旋轉而不是鏡射，面的方向才不會反過來）
  if (hanging) out.rotateX(Math.PI)
  return out
}

/**
 * 水晶簇：一塊深色的岩石底座，往外長出一簇有切面的六角水晶，尖端最亮。
 * 原點在地面，高約 1.6 m，底部半徑約 0.6 m。
 */
export function caveCrystalGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const lump = blob(1, (v) => {
    v.multiplyScalar(1 + 0.15 * Math.sin(v.x * 4 + seed) + 0.1 * Math.sin(v.z * 5 + seed))
  })
  lump.scale(0.55, 0.32, 0.5)
  lump.translate(0, -0.05, 0)
  parts.push(part(lump, c(0x4f4a55)))
  const body = c(0x9a9aa6)
  const bright = c(0xffffff)
  const n = 6 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const hero = i === 0
    const len = hero ? 1.3 + rand() * 0.4 : 0.35 + rand() * 0.8
    const r = hero ? 0.15 + rand() * 0.04 : 0.06 + rand() * 0.08
    const a = rand() * 6.28
    const d = hero ? 0 : 0.12 + rand() * 0.3
    // 越外圍的越往外斜，像從中心炸開
    const tilt = hero ? rand() * 0.2 : 0.3 + (d / 0.42) * 0.6 + rand() * 0.15
    const prism = new THREE.CylinderGeometry(r, r * 0.92, len, 6, 1).translate(0, len / 2, 0)
    const point = new THREE.ConeGeometry(r, r * 2.4, 6, 1).translate(0, len + r * 1.2, 0)
    const q = new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(tilt, 0, 0))
      .premultiply(new THREE.Quaternion().setFromAxisAngle(Y, a))
    const top = len + r * 2.4
    for (const [g, glow] of [
      [prism, 0.55],
      [point, 1],
    ] as const) {
      const fg = faceted(g)
      fg.applyQuaternion(q)
      fg.translate(Math.cos(a) * d, 0, Math.sin(a) * d)
      // 顏色照沿著水晶的長度漸亮（先算好再轉）
      parts.push(
        part(
          fg,
          (x, y, z) => {
            const t = Math.min(1, Math.hypot(x - Math.cos(a) * d, y, z - Math.sin(a) * d) / top)
            return body.clone().lerp(bright, t * t)
          },
          glow,
        ),
      )
    }
  }
  return merge(parts)
}

/**
 * 發光蕈：一個小土丘上長出一叢彎彎的菌柄，頂著會發光的圓傘，傘下有一圈淡色的菌褶。
 * 原點在地面，高約 0.5～0.9 m。
 */
export function caveMushroomGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const mound = blob(1, (v) => v.multiplyScalar(1 + 0.12 * Math.sin(v.x * 5 + seed)))
  mound.scale(0.42, 0.18, 0.38)
  parts.push(part(mound, c(0x4b4038)))
  const stemCol = c(0xe9e0cf)
  const n = 3 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.28
    const d = i === 0 ? 0 : 0.1 + rand() * 0.22
    const bx = Math.cos(a) * d
    const bz = Math.sin(a) * d
    const h = i === 0 ? 0.6 + rand() * 0.25 : 0.25 + rand() * 0.4
    // 外圍的菌柄往外彎，傘才不會疊在一起
    const lean = d * 0.9 + 0.04
    const topX = bx + Math.cos(a) * lean
    const topZ = bz + Math.sin(a) * lean
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, -0.05, bz),
      new THREE.Vector3(bx + Math.cos(a) * lean * 0.2, h * 0.5, bz + Math.sin(a) * lean * 0.2),
      new THREE.Vector3(topX, h, topZ),
    ])
    const rs = 0.03 + h * 0.04
    parts.push(part(new THREE.TubeGeometry(curve, 8, rs, 6, false), stemCol, 0.15))
    // 菌傘：一個封閉的旋轉體（圓頂＋外翻的傘緣＋底下的菌褶）
    const R = 0.1 + h * 0.22 + rand() * 0.05
    const H = R * (0.5 + rand() * 0.3)
    const pts: THREE.Vector2[] = [new THREE.Vector2(0, H)]
    for (let k = 1; k <= 7; k++) {
      const t = (k / 7) * (Math.PI / 2)
      pts.push(new THREE.Vector2(R * Math.sin(t), H * Math.cos(t)))
    }
    pts.push(
      new THREE.Vector2(R * 1.04, -R * 0.06),
      new THREE.Vector2(R * 0.85, -R * 0.12),
      new THREE.Vector2(rs * 1.3, -R * 0.08),
      new THREE.Vector2(0, -R * 0.06),
    )
    const cap = smoothLathe(pts, 14)
    // 傘順著菌柄的方向歪一點
    const tip = curve.getTangent(1)
    cap.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(Y, Y.clone().lerp(tip, 0.5).normalize()),
    )
    cap.translate(topX, h, topZ)
    const gill = c(0xcfc4b2)
    const top = c(0xffffff)
    parts.push(part(cap, (_x, y) => (y < h - R * 0.02 ? gill : top), 1))
  }
  return merge(parts)
}

/**
 * 發光絲叢：洞底一叢細細的絲（像水螅或洞穴裡的微生物絲），頂端各有一顆發光的小球，
 * 輕輕隨水搖擺。原點在地面，高約 0.4～0.8 m。
 */
export function caveTuftGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const foot = blob(1, (v) => v.multiplyScalar(1 + 0.1 * Math.sin(v.z * 6 + seed)))
  foot.scale(0.16, 0.08, 0.16)
  parts.push(part(foot, c(0x5a5048)))
  const n = 8 + Math.floor(rand() * 6)
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.28
    const d = rand() * 0.1
    const len = 0.35 + rand() * 0.45
    const out = 0.15 + rand() * 0.25
    const x0 = Math.cos(a) * d
    const z0 = Math.sin(a) * d
    const end = new THREE.Vector3(x0 + Math.cos(a) * out, len, z0 + Math.sin(a) * out)
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x0, -0.02, z0),
      new THREE.Vector3(x0 + Math.cos(a) * out * 0.25, len * 0.55, z0 + Math.sin(a) * out * 0.25),
      end,
    ])
    parts.push(
      part(new THREE.TubeGeometry(curve, 8, 0.012 + rand() * 0.008, 4, false), c(0xd8e2dc), 0.3),
    )
    parts.push(
      part(
        new THREE.SphereGeometry(0.03 + rand() * 0.025, 8, 6).translate(end.x, end.y, end.z),
        c(0xffffff),
        1,
      ),
    )
  }
  return merge(parts)
}

/**
 * 鐘形石：從洞頂垂下的一根細柱，末端張開成一口倒扣的鐘（像墨西哥天坑裡的「地獄之鐘」），
 * 是古時候洞裡有一層停滯水時慢慢長出來的。原點在洞頂，往下垂約 2.4 m。
 */
export function bellStoneGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const top = c(0x8e8378)
  const rim = c(0xe0d6c8)
  const n = 1 + Math.floor(rand() * 3)
  for (let i = 0; i < n; i++) {
    const len = 1.6 + rand() * 1.2
    const r = 0.3 + rand() * 0.2
    // 輪廓：細柄往下慢慢張開，鐘口外翻、內側凹進去
    const pts: THREE.Vector2[] = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      const flare = 0.3 + Math.pow(t, 3) * 0.8
      pts.push(new THREE.Vector2(r * flare, -len * t))
    }
    pts.push(new THREE.Vector2(r * 0.85, -len * 0.97), new THREE.Vector2(r * 0.55, -len * 0.88))
    const g = new THREE.LatheGeometry(pts, 14)
    g.translate((rand() - 0.5) * 1.1, 0, (rand() - 0.5) * 1.1)
    parts.push(part(g, (_x, y) => top.clone().lerp(rim, Math.min(1, -y / len))))
  }
  return merge(parts)
}

/** 花園鰻：從沙裡探出來的細長鰻魚，白底黑斑，頭微微前傾。 */
export function gardenEelGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const lean = 0.15 + rand() * 0.15
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.1, 0),
    new THREE.Vector3(0.02, 0.35, 0),
    new THREE.Vector3(-0.04, 0.7, 0),
    new THREE.Vector3(lean, 0.95, 0),
  ])
  const body = new THREE.TubeGeometry(curve, 16, 0.04, 6, false)
  const spot: ColorFn = (x, y, z) =>
    Math.sin(x * 61 + y * 23) * Math.sin(z * 53 + y * 41) > 0.35 ? c(0x1c1c1c) : c(0xf4f1e6)
  const head = ball(0.055, new THREE.Vector3(lean + 0.02, 0.97, 0), 8, 6)
  const eyes = [1, -1].map((s) => ball(0.018, new THREE.Vector3(lean + 0.05, 0.99, s * 0.04), 6, 4))
  return merge([
    part(body, spot),
    part(head, c(0xf4f1e6)),
    ...eyes.map((e) => part(e, c(0x111111))),
  ])
}

/**
 * 冰山：原點在水線上，露出水面的一小截、水面下是大得多的冰塊。
 * 用多面的稜角表現冰的切面，水上偏白、水下偏青。
 */
export function icebergGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const g = blob(1, (v) => {
    const k = 0.75 + rand() * 0.5
    v.multiplyScalar(k)
    v.x *= 7
    v.z *= 5
    v.y = v.y > 0 ? v.y * (3 + rand() * 1.5) : v.y * 11
  }).toNonIndexed()
  g.computeVertexNormals()
  return merge([
    part(g, (_x, y) =>
      y > 0
        ? c(0xf6fcff).lerp(c(0xd2eef8), smoothstep(3, 0, y))
        : c(0xa6e0ee).lerp(c(0x5fb7d0), smoothstep(0, -10, y)),
    ),
  ])
}

/** 熱泉煙囪：一節節歪斜的黑色礦物煙囪，頂端的開口發出橘紅色的光。 */
export function chimneyGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 4 + Math.floor(rand() * 3)
  let y = 0
  let x = 0
  let r = 0.9
  const rock: ColorFn = (_x, yy) => c(0x2a2522).lerp(c(0x5a4334), smoothstep(0, 6, yy) * 0.5)
  for (let i = 0; i < n; i++) {
    const h = 0.9 + rand() * 0.8
    const nr = r * (0.75 + rand() * 0.15)
    const nx = x + (rand() - 0.5) * 0.3
    parts.push(
      part(
        cylinderBetween(new THREE.Vector3(x, y, 0), new THREE.Vector3(nx, y + h, 0), r, nr, 8),
        rock,
      ),
    )
    // 側邊突出的礦物凸緣
    if (rand() < 0.5) {
      parts.push(
        part(
          new THREE.CylinderGeometry(nr * 1.5, nr * 1.3, 0.15, 8).translate(nx, y + h * 0.7, 0),
          rock,
        ),
      )
    }
    x = nx
    y += h
    r = nr
  }
  parts.push(
    part(
      new THREE.CylinderGeometry(r * 0.75, r * 0.75, 0.08, 8).translate(x, y + 0.01, 0),
      c(0xff7a2a),
      1.5,
    ),
  )
  return merge(parts)
}

/** 鯨落：鯨魚骨骸，一長串脊椎、兩排彎曲的肋骨、平躺的頭骨與下顎骨。 */
export function whaleSkeletonGeometry(): THREE.BufferGeometry {
  const bone: ColorFn = (_x, y) => c(0xd9d0b8).lerp(c(0xf2ecd8), smoothstep(0, 2, y))
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 22; i++) {
    const x = -9 + i * 0.75
    const s = 1 - Math.abs(i - 8) / 22
    parts.push(
      part(
        new THREE.BoxGeometry(0.5, 0.45 * s + 0.15, 0.55 * s + 0.15).translate(x, 0.35, 0),
        bone,
      ),
    )
    if (i > 3 && i < 15) {
      // 肋骨：從脊椎往兩側彎下去
      for (const side of [1, -1]) {
        const len = 1.6 + Math.sin(((i - 4) / 11) * Math.PI) * 1.4
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x, 0.45, side * 0.25),
          new THREE.Vector3(x - 0.2, 0.5 + len * 0.6, side * len * 0.9),
          new THREE.Vector3(x - 0.4, 0.05, side * len * 1.15),
        )
        parts.push(part(new THREE.TubeGeometry(curve, 8, 0.07, 5, false), bone))
      }
    }
  }
  // 頭骨與下顎骨
  const skull = blob(1, (v) => {
    v.x *= 2.6
    v.y *= 0.7
    v.z *= 1.4
  }).translate(8.5, 0.6, 0)
  parts.push(part(skull, bone))
  for (const side of [1, -1]) {
    const jaw = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(6.5, 0.2, side * 1),
      new THREE.Vector3(9.5, 0.1, side * 1.9),
      new THREE.Vector3(12, 0.15, side * 0.6),
    )
    parts.push(part(new THREE.TubeGeometry(jaw, 10, 0.12, 5, false), bone))
  }
  return merge(parts)
}

/** 玻璃海綿：細長的花瓶形，網格狀的半透明白色，在暮光層的微光裡發出淡淡的光。 */
export function glassSpongeGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const h = 1.6 + rand() * 1.2
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const r = 0.12 + Math.sin(t * Math.PI * 0.85) * 0.32 + t * t * 0.12
    pts.push(new THREE.Vector2(r, t * h))
  }
  const g = new THREE.LatheGeometry(pts, 12)
  const lattice: ColorFn = (x, y, z) => {
    const a = Math.atan2(z, x)
    const grid = Math.sin(a * 12) * Math.sin(y * 14) > 0.6
    return grid ? c(0xffffff) : c(0xd8e6ec)
  }
  return merge([part(g, lattice, 0.25)])
}

/** 紅樹林的高度：從海床一路長出水面。 */
// 水線是根系和樹冠共用的原點。只有水下的部分隨泥灘深度伸縮。
export const ROOT_DEPTH = 11
const V = THREE.Vector3
type Point = THREE.Vector3

/** 沿同一條曲線收細木質部，分叉點直接取曲線上的座標。 */
function wood(
  parts: THREE.BufferGeometry[],
  points: Point[],
  base: number,
  end: number,
  steps = 8,
) {
  const path = new THREE.CatmullRomCurve3(points)
  const sides = base > 0.35 ? 7 : 5
  const tube = new THREE.TubeGeometry(path, steps, 1, sides, false)
  const pos = tube.getAttribute('position')
  const v = new V()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const center = path.getPointAt(t)
    const radius = end + (base - end) * Math.pow(1 - t, 1.35)
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      v.fromBufferAttribute(pos, k).sub(center).multiplyScalar(radius).add(center)
      pos.setXYZ(k, v.x, v.y, v.z)
    }
  }
  tube.computeVertexNormals()
  const dark = c(0x302724),
    warm = c(0x805033)
  parts.push(
    part(tube, (_x, y, _z, _nx, ny) =>
      dark.clone().lerp(warm, 0.08 + smoothstep(-ROOT_DEPTH, 2, y) * 0.58 + (ny + 1) * 0.16),
    ),
  )
  return path
}

/** 水面附近分出幾條粗根，先向岸外伸展，再陡降入泥。側根由拱背往下紮。 */
export function mangroveGeometry(seed: number) {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const side = seed % 2 === 0 ? -1 : 1
  const floor = -ROOT_DEPTH - 1.8
  const knots = side === 1 ? [-1, 0.78, 0.28, -0.46] : [-0.68, 1, 0.53, -0.29, 0.91]
  for (const [i, d] of knots.entries()) {
    const x = d * side * (i < 2 ? 6.8 : 4.4) * (0.75 + rand() * 0.55)
    const z = i < 2 ? rand() * 1.3 - 0.65 : (i - 3) * 2.2
    const drop = 1.5 + rand() * 2.52
    const knee = new V(x * 0.69, -drop, z * 0.78)
    const foot = new V(x, floor, z)
    const main = wood(
      parts,
      [
        new V(0, 0.36, 0),
        new V(x * 0.28, -0.73 - rand() * 0.76, z * 0.28),
        knee,
        new V(x * (0.79 + rand() * 0.22), -6 - rand() * 1.7, z + 0.34),
        foot,
      ],
      i < 2 ? 0.89 : 0.48,
      0.15 + rand() * 0.09,
      15,
    )
    for (let j = 0; j < (i < 2 ? 2 : 1); j++) {
      const start = main.getPointAt(0.28 + 0.19 * j + rand() * 0.08)
      const dx = (j === 0 ? 1 : -1) * Math.sign(x) * (1.55 + rand() * 2.35)
      const end = foot.clone().add(new V(dx, 0, (rand() - 0.5) * 2))
      const bend = start.clone().lerp(end, 0.28)
      bend.x += dx * 0.38
      bend.y += 0.65
      const branch = wood(
        parts,
        [
          start,
          bend,
          start
            .clone()
            .lerp(end, 0.68)
            .add(new V(dx * 0.26, 0, 0)),
          end,
        ],
        0.27,
        0.07,
        9,
      )
      if (i < 2 && j === 0) {
        for (let n = 0; n < 5; n++) {
          const b = branch.getPointAt(0.26 + 0.047 * n)
          const shell = new THREE.IcosahedronGeometry(0.22 + rand() * 0.095, 0)
          shell
            .scale(1.1, 0.44, 0.9)
            .rotateZ(rand() * 0.52 - 0.26)
            .translate(b.x + rand() * 0.19, b.y, b.z + 0.11)
          parts.push(part(shell, c(n % 2 ? 0x977959 : 0xc3ab79)))
        }
      }
    }
    // 向下懸垂的細根保留通光間隙。
    if (i === 2) continue
    const startT = 0.08 + rand() * 0.16
    for (let n = 0; n < 4; n++) {
      const b = main.getPointAt(startT + n * 0.021)
      const len = 0.68 + rand() * 3.4
      wood(
        parts,
        [
          b,
          b.clone().add(new V(0.15, -len * 0.45, 0.1)),
          b.clone().add(new V(rand() * 0.45, -len, 0.22)),
        ],
        0.068,
        0.013,
        5,
      )
    }
  }
  return merge(parts)
}

/** 泥灘的筆狀呼吸根，疏密與高度不一。 */
export function breathingRoots() {
  const rand = mulberry32(128)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 13; i++) {
    const p = new V((rand() - 0.5) * 2.6, -0.16, rand() - 0.5)
    const tip = p.clone().add(new V(rand() * 0.22 - 0.11, 0.37 + rand() * 0.66, 0.06))
    parts.push(part(cylinderBetween(p, tip, 0.065, 0.023, 5), c(i % 2 ? 0x69503b : 0x523c29)))
  }
  return merge(parts)
}

/** 以葉柄為原點，沿中脈拱起、兩側微垂。雙面材質只需要一層薄面。 */
function mangroveLeaf(length: number, width: number, curve: number, segments = 7) {
  const vertices: number[] = [0, 0, 0]
  const indices: number[] = [0, 1, 2, 0, 2, 3]
  for (let step = 1; step < segments; step++) {
    const t = (Math.PI * step) / segments
    const u = (1 - Math.cos(t)) / 2
    const x = u * length
    const y = curve * Math.sin(t) ** 2
    const w = width * Math.sin(t) * (0.77 + 0.31 * u)
    vertices.push(x, y - w * 0.24, -w, x, y, 0, x, y - w * 0.24, w)
    if (step === 1) continue
    const a = 1 + (step - 2) * 3
    for (let k = a; k < a + 2; k++) indices.push(k, k + 1, k + 3, k + 1, k + 4, k + 3)
  }
  const end = vertices.length / 3
  vertices.push(length, 0, 0)
  indices.push(end - 3, end - 2, end, end - 2, end - 1, end)
  const leaf = new THREE.BufferGeometry()
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  leaf.setIndex(indices)
  leaf.computeVertexNormals()
  return leaf
}

/** 樹冠以不規則的葉團表現明暗，只有輪廓和下緣長出單片葉。 */
function foliage(
  parts: THREE.BufferGeometry[],
  p: Point,
  w: number,
  h: number,
  phase: number,
  far = false,
) {
  const g = blob(1, (v) => {
    const noise =
      0.16 * Math.sin(v.x * 6 + phase * 6) * Math.cos(v.z * 4 - phase) +
      0.075 * Math.sin(v.y * 7 + v.z * 4)
    v.multiplyScalar(1 + noise)
    v.y = v.y * (v.y < 0 ? 0.64 : 1) + (phase - 0.5) * v.x * 0.72
  })
  g.scale(w, h, w * 0.74).translate(p.x, p.y, p.z)
  const shade = c(far ? 0x143e38 : 0x1c492d)
  const sun = c(far ? 0x4f8055 : phase < 0.55 ? 0x649044 : 0x86a644)
  parts.push(
    part(g, (_x, y, _z, _nx, ny) =>
      shade
        .clone()
        .lerp(
          sun,
          smoothstep(
            -0.6,
            1.15,
            (y - p.y) / h + ny * 0.08 + 0.095 * Math.sin(_x * 4 + _z * 3 + phase),
          ),
        ),
    ),
  )
}

export function mangroveCrown(seed: number) {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const lean = seed % 2 === 0 ? -1 : 1
  const stem = wood(
    parts,
    [
      new V(0, -0.35, 0),
      new V(lean * 0.66, 1.4, 0),
      new V(lean * 0.48, 3.4, 0),
      new V(lean * 2.35, 5.75, 0.3),
    ],
    1.04,
    0.27,
    11,
  )
  const greens = [0x245638, 0x366c3e, 0x507f39, 0x71983b, 0x90ac48].map(c)
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + rand() * 0.38
    const dir = new V(Math.cos(a) * lean, 0, Math.sin(a) * 0.64)
    const start = stem.getPointAt(0.16 + 0.114 * i + rand() * 0.078)
    const end = start.clone().addScaledVector(dir, 5.7 - i * 0.38 + rand() * 1.72)
    end.y = start.y + 0.82 + rand() * 2.34
    const elbow = start.clone().lerp(end, 0.54)
    elbow.y -= 0.16 + rand() * 0.76
    const b = wood(parts, [start, elbow, end], 0.46, 0.13)
    for (let n = 0; n < 3; n++) {
      const base = b.getPointAt(0.46 + n * 0.26)
      const offset = dir.clone().applyAxisAngle(Y, (n - 1) * 1.13)
      const tip = base
        .clone()
        .addScaledVector(offset, 1.35)
        .add(new V(0, 0.62 + rand() * 1.64, 0))
      wood(
        parts,
        [base, base.clone().lerp(tip, 0.56).addScaledVector(offset, 0.23), tip],
        0.19,
        0.072,
        4,
      )
      // 葉群的暗部藏在枝條內側，外緣由向光伸展的小枝和成對葉片構成。
      const radius = 1.45 + rand() * 0.85
      foliage(parts, tip, radius * 0.74, radius * 0.44, rand())
      for (let j = 0; j < 5; j++) {
        const angle = j * 2.4 + a + rand() * 0.45
        const run = radius * (0.58 + rand() * 0.5)
        const lift = rand() * 1.84 - 0.76
        const shoot = tip.clone().add(new V(Math.cos(angle) * run, lift, Math.sin(angle) * run))
        parts.push(part(cylinderBetween(tip, shoot, 0.055, 0.018, 4), greens[0]!))
        const light = lift > 0.32 ? 1 : 0
        for (let pair = 0; pair < 3; pair++) {
          const joint = tip.clone().lerp(shoot, 0.27 + pair * 0.36)
          for (const side of [-1, 1]) {
            const len = (0.83 + rand() * 0.51) * (1.12 - pair * 0.1)
            const leaf = mangroveLeaf(len, len * (0.29 + rand() * 0.085), len * 0.14, 4)
            leaf
              .rotateX(side * (0.18 + rand() * 0.7))
              .rotateZ(lift * 0.37 - 0.46 + pair * 0.23 + rand() * 0.28)
              .rotateY(-angle + side * (1.31 - pair * 0.47 + rand() * 0.14))
              .translate(joint.x, joint.y, joint.z)
            const tone = greens[light + pair + Math.floor(rand() * 2)]!
            parts.push(part(leaf, tone))
          }
        }
      }
    }
  }
  return merge(parts)
}

/** 遠岸是連續的樹帶。細樹幹和枝葉合批，保留水面上下的透光縫隙。 */
export function mangroveBank(seed = 81) {
  const parts: THREE.BufferGeometry[] = []
  const rand = mulberry32(seed)
  for (let i = 0; i < 5; i++) {
    const x = -12 + i * 6 + (rand() - 0.5) * 4.6
    const z = rand() * 5
    const drift = rand() * 6 - 3
    const split = new V(x, -rand() * 4, z)
    const tip = new V(x + drift, 3.8 + rand() * 6.4, z)
    const elbow = split.clone().lerp(tip, 0.6)
    elbow.x += rand() * 2 - 1
    wood(parts, [split, elbow, tip], 0.55 + rand() * 0.46, 0.24, 6)
    const roots = 1 + Math.floor(rand() * 3)
    for (let n = 0; n < roots; n++) {
      const step = (n - (roots - 1) * 0.5) * 3.6 + rand() * 2 - 1 - drift
      const knee = new V(x + step * 0.64, split.y - 2 - rand() * 3, z + rand())
      const toe = new V(x + step * 1.26, -ROOT_DEPTH * 2.5, z)
      wood(
        parts,
        [split, knee, new V(x + step + rand() * 2 - 1, -11, z), toe],
        0.32 + rand() * 0.34,
        0.125,
        10,
      )
    }
    for (const d of [-1, 1]) {
      foliage(
        parts,
        tip.clone().add(new V(d * 1.58, rand() - 1, 0)),
        4.8,
        1.75 + rand() * 1.28,
        rand(),
        true,
      )
    }
    foliage(parts, new V(x, 0.12, z - 2.1), 4.9, 1.9 + rand() * 2, rand(), true)
  }
  return merge(parts)
}

/** 泥灘上零落的黃葉。 */
export function mangroveLitter() {
  const rand = mulberry32(72)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 8; i++) {
    const leaf = mangroveLeaf(0.34 + rand() * 0.42, 0.14, 0.056)
    leaf.rotateY(rand() * 6.28).translate(rand() * 2.8 - 1.4, 0.012, rand() * 1.6 - 0.8)
    parts.push(part(leaf, c(i % 3 === 0 ? 0xc7973a : 0x977040)))
  }
  return merge(parts)
}

/** 馬尾藻：一團漂在水面下的金黃色藻叢，細枝上掛著小葉片和圓圓的氣囊。 */
export function sargassumGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const stem = c(0x806635)
  const blade = c(0xb49a45)
  const bladder = c(0xd3aa50)
  const parts: THREE.BufferGeometry[] = []
  const strands = 9 + Math.floor(rand() * 5)
  for (let i = 0; i < strands; i++) {
    const pts: THREE.Vector3[] = []
    const ox = (rand() - 0.5) * 3
    const oz = (rand() - 0.5) * 2
    const len = 1.2 + rand() * 1.6
    for (let k = 0; k <= 4; k++) {
      const t = k / 4
      pts.push(
        new THREE.Vector3(
          ox + Math.sin(t * 3 + i) * 0.4,
          -t * len,
          oz + Math.cos(t * 2.5 + i) * 0.3,
        ),
      )
    }
    const curve = new THREE.CatmullRomCurve3(pts)
    parts.push(part(new THREE.TubeGeometry(curve, 6, 0.03, 4, false), stem))
    for (let k = 0; k < 5; k++) {
      const p = curve.getPointAt(0.15 + rand() * 0.85)
      if (rand() < 0.5) {
        const l = new THREE.SphereGeometry(1, 5, 3)
        l.scale(0.105, 0.38, 0.035)
        l.rotateZ((rand() - 0.5) * 2)
        l.translate(p.x, p.y, p.z)
        parts.push(part(l, blade))
      } else {
        parts.push(part(ball(0.06 + rand() * 0.04, p, 5, 4), bladder))
      }
    }
  }
  return merge(parts)
}

/** 冷泉的貽貝床：一片擠在一起的深色雙殼貝。 */
export function musselBedGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 26
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * 1.6
    const s = new THREE.SphereGeometry(1, 6, 4)
    s.scale(0.09, 0.07, 0.2 + rand() * 0.06)
    s.rotateX(-0.5 - rand() * 0.6)
    s.rotateY(rand() * Math.PI * 2)
    s.translate(Math.cos(a) * r, 0.06 + rand() * 0.08, Math.sin(a) * r * 0.7)
    parts.push(part(s, c(0x3b3a46).lerp(c(0x6a5a52), rand() * 0.6)))
  }
  return merge(parts)
}

/** 細菌墊：海床上一片白橘相間、微微發光的薄膜。 */
export function bacterialMatGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const g = blob(2, (v) => {
    const k = 0.8 + rand() * 0.35
    v.x *= 2.4 * k
    v.z *= 1.6 * k
    v.y = v.y * 0.05
  }).toNonIndexed()
  g.computeVertexNormals()
  return merge([
    part(
      g,
      (x, _y, z) =>
        c(0xbdb8a8).lerp(c(0xc9824a), smoothstep(0.4, 1.2, Math.abs(Math.sin(x * 1.3 + z)))),
      0.1,
    ),
  ])
}
