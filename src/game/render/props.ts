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

/** 沉船：傾斜的木造船身、斷掉的桅杆和船艙，長了一些青苔。長約 14 m。 */
export function wreckGeometry(): THREE.BufferGeometry {
  const wood = c(0x7a5234)
  const darkWood = c(0x4f3420)
  const moss = c(0x5f8f4a)
  const mossy: ColorFn = (_x, y, _z, _nx, ny) =>
    wood
      .clone()
      .lerp(darkWood, smoothstep(2, 0, y))
      .lerp(moss, smoothstep(0.5, 0.95, ny) * 0.7)
  const hull = new THREE.Shape()
  hull.moveTo(-7, 3)
  hull.quadraticCurveTo(-6.5, 0, -4, 0)
  hull.lineTo(5, 0)
  hull.quadraticCurveTo(7, 0.5, 7.6, 3.4)
  hull.lineTo(-7, 3)
  const h = new THREE.ExtrudeGeometry(hull, {
    depth: 3.6,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.3,
    bevelSegments: 2,
    curveSegments: 8,
  })
  h.translate(0, 0, -1.8)
  const parts = [part(h, mossy)]
  // 甲板上的船艙
  parts.push(part(new THREE.BoxGeometry(3, 1.8, 2.6).translate(-3.5, 4.2, 0), mossy))
  parts.push(part(new THREE.BoxGeometry(3.4, 0.25, 3).translate(-3.5, 5.2, 0), darkWood))
  // 斷掉的主桅與倒下的前桅
  parts.push(
    part(
      cylinderBetween(new THREE.Vector3(1, 3, 0), new THREE.Vector3(1.3, 8.5, 0), 0.22, 0.17, 7),
      wood,
    ),
  )
  parts.push(
    part(
      cylinderBetween(
        new THREE.Vector3(4.5, 3.3, 0.6),
        new THREE.Vector3(9.5, 1, 2.2),
        0.18,
        0.14,
        7,
      ),
      wood,
    ),
  )
  parts.push(
    part(
      cylinderBetween(
        new THREE.Vector3(0.1, 6.8, 0),
        new THREE.Vector3(2.5, 7.1, 0),
        0.08,
        0.08,
        5,
      ),
      darkWood,
    ),
  )
  // 船身的破洞
  parts.push(part(new THREE.CircleGeometry(0.9, 8).translate(2.2, 1.6, 2.25), c(0x1a120c)))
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
export const MANGROVE_HEIGHT = 20

/**
 * 紅樹：一圈拱起來插進泥裡的支柱根，撐著一根樹幹穿出水面，頂上是一大團樹冠。
 * 底部在 y = 0，樹冠在 MANGROVE_HEIGHT 附近；擺放時依水深縮放高度，讓樹冠露出水面。
 */
export function mangroveGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const bark = c(0x6b5a48)
  const barkDark = c(0x4a3e33)
  const leaf = c(0x3f8f3a)
  const leafLight = c(0x7cc25a)
  const parts: THREE.BufferGeometry[] = []
  const top = MANGROVE_HEIGHT
  const crown = top - 3
  // 樹幹：從支柱根的匯合點往上，有點歪
  const trunkBase = new THREE.Vector3(0, 3.2, 0)
  const lean = new THREE.Vector3((rand() - 0.5) * 1.2, crown, (rand() - 0.5) * 0.8)
  parts.push(part(cylinderBetween(trunkBase, lean, 0.42, 0.3, 7), bark))
  // 支柱根：從樹幹下段拱出去，彎進泥裡
  const n = 7 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.4
    const reach = 1.6 + rand() * 1.6
    const from = new THREE.Vector3(0, 2.6 + rand() * 2.2, 0)
    const to = new THREE.Vector3(Math.cos(a) * reach, -0.3, Math.sin(a) * reach)
    const mid = from.clone().lerp(to, 0.5)
    mid.y += 1 + rand() * 0.8
    mid.x += Math.cos(a) * 0.4
    mid.z += Math.sin(a) * 0.4
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to)
    parts.push(part(new THREE.TubeGeometry(curve, 8, 0.11 + rand() * 0.05, 5, false), barkDark))
  }
  // 樹枝與樹冠：幾團壓扁的球，下深上淺
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2
    const tip = lean
      .clone()
      .add(new THREE.Vector3(Math.cos(a) * (1.5 + rand()), 0.8 + rand(), Math.sin(a) * 1.2))
    parts.push(part(cylinderBetween(lean.clone().setY(crown - 1.5), tip, 0.18, 0.1, 5), bark))
  }
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2
    const r = rand() * 2.2
    const b = new THREE.SphereGeometry(1, 14, 10)
    b.scale(2 + rand() * 1.2, 1.1 + rand() * 0.5, 1.8 + rand())
    b.translate(lean.x + Math.cos(a) * r, crown + 0.8 + rand() * 1.4, lean.z + Math.sin(a) * r)
    parts.push(part(b, (_x, y) => leaf.clone().lerp(leafLight, smoothstep(crown, top + 1, y))))
  }
  return merge(parts)
}

/** 馬尾藻：一團漂在水面下的金黃色藻叢，細枝上掛著小葉片和圓圓的氣囊。 */
export function sargassumGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const stem = c(0x9a6a24)
  const blade = c(0xd8a238)
  const bladder = c(0xb8862a)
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
        l.scale(0.08, 0.22, 0.03)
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
