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

/**
 * 一片柔軟的葉片（長 len、最寬 width，底部在原點、沿 +y 長）：兩端收尖、
 * 往一側彎、邊緣有波浪皺褶。正反兩面都有，從背面看也不會只剩外框。
 */
function ribbon(len: number, width: number, bend: number, ruffle: number, seed: number) {
  const g = new THREE.PlaneGeometry(1, 1, 2, 10).translate(0, 0.5, 0)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2
    const v = pos.getY(i)
    // 葉基窄、中段最寬、葉尖收成一點
    const w = width * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * v)), 0.65) * 0.5
    pos.setXYZ(
      i,
      u * w + bend * v * v * len,
      v * len,
      Math.sin(v * 13 + seed) * Math.abs(u) * w * ruffle,
    )
  }
  g.computeVertexNormals()
  return twoSided(g)
}

/** 單面的薄片補上反面（反過來的三角形、相反的法線）。 */
function twoSided(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const front = g.index ? g.toNonIndexed() : g
  front.deleteAttribute('uv')
  const back = front.clone()
  const pos = back.getAttribute('position')
  const nor = back.getAttribute('normal')
  for (let i = 0; i < pos.count; i += 3) {
    for (const a of [pos, nor]) {
      const x = a.getX(i + 1)
      const y = a.getY(i + 1)
      const z = a.getZ(i + 1)
      a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2))
      a.setXYZ(i + 2, x, y, z)
    }
  }
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i))
  const g2 = mergeGeometries([front, back])
  if (!g2) throw new Error('無法合併葉片')
  return g2
}

/**
 * 巨藻：細長柔軟的莖（橄欖褐色），沿途交錯長出又長又窄、邊緣起皺的葉片，
 * 每片葉子基部有一顆小氣囊把它浮起來，頂端幾片葉子順著水流往旁邊拖。
 */
export function kelpGeometry(height: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const stipeBase = c(0x3f4419)
  const stipeTop = c(0x6d6f27)
  const bladeBase = c(0x5d6a22)
  const bladeTip = c(0xb9b24a)
  const bladder = c(0xc7a64a)
  const lean = rand() < 0.5 ? -1 : 1
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    pts.push(
      new THREE.Vector3(
        (Math.sin(t * Math.PI * 1.4 + seed) * 0.3 + lean * t * t * 0.5) * Math.min(1, t * 3),
        t * height,
        Math.sin(t * 2.3 + seed) * 0.12 * t,
      ),
    )
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  const parts = [
    part(
      new THREE.TubeGeometry(curve, Math.ceil(height * 2), 0.03 + height * 0.0015, 5, false),
      (_x, y) => stipeBase.clone().lerp(stipeTop, Math.min(1, y / height)),
    ),
    // 抓住岩石的根（固著器）
    part(new THREE.SphereGeometry(0.16, 7, 4).scale(1, 0.45, 1), stipeBase),
  ]
  const scale = Math.pow(height / 12, 0.3)
  let side = rand() < 0.5 ? 1 : -1
  const addBlade = (t: number, angle: number, lenK: number) => {
    const p = curve.getPointAt(t)
    const len = (0.75 + rand() * 0.45) * lenK * scale
    const blade = ribbon(len, len * (0.2 + rand() * 0.07), side * 0.15, 0.35, rand() * 9)
    blade.rotateZ(-side * angle)
    // 大致面向鏡頭（側視遊戲），只轉一點點有立體感
    blade.rotateY((rand() - 0.5) * 0.9)
    blade.translate(p.x, p.y, p.z)
    const col = bladeBase.clone().lerp(bladeTip, Math.min(1, t * 0.8 + rand() * 0.2))
    parts.push(
      part(blade, (_x, y) => col.clone().lerp(bladeTip, Math.min(1, (y - p.y) / len) * 0.35)),
    )
    parts.push(part(ball(0.04 * scale + 0.02, p, 6, 4), bladder))
  }
  for (let y = 0.7; y < height - 0.6; y += 0.35 + rand() * 0.3) {
    const t = y / height
    addBlade(t, 0.35 + rand() * 0.35, 0.8 + Math.sin(Math.PI * Math.min(1, t * 1.1)) * 0.5)
    side = -side
  }
  // 頂端的葉冠：幾片長葉順著水流往同一邊拖
  for (let i = 0; i < 4; i++) {
    side = lean
    addBlade(1 - i * 0.03, 0.9 + i * 0.25, 1.3)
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

/** 扇形柳珊瑚：在同一個平面上分叉的細枝，像一面網狀的扇子。 */
export function seaFanGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const stem = c(0xd0d0d0)
  const tipColor = c(0xffffff)
  const grow = (a: THREE.Vector3, ang: number, len: number, r: number, depth: number) => {
    const b = a.clone().add(new THREE.Vector3(Math.sin(ang) * len, Math.cos(ang) * len, 0))
    parts.push(part(cylinderBetween(a, b, r, r * 0.8, 4), depth > 1 ? stem : tipColor))
    if (depth === 0) return
    const spread = 0.35 + rand() * 0.25
    for (const s of [-1, 1])
      grow(b, ang + s * spread, len * (0.72 + rand() * 0.12), r * 0.75, depth - 1)
  }
  grow(new THREE.Vector3(), 0, 0.55, 0.07, 5)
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

/** 柱狀珊瑚：一叢圓頂的直立柱子。 */
export function pillarCoralGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 4 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const x = (rand() - 0.5) * 1.1
    const z = (rand() - 0.5) * 1.1
    const h = 0.6 + rand() * 1.6
    const r = 0.12 + rand() * 0.08
    parts.push(
      part(new THREE.CylinderGeometry(r, r * 1.1, h, 8).translate(x, h / 2, z), c(0xe8e8e8)),
    )
    parts.push(part(ball(r, new THREE.Vector3(x, h, z), 8, 5), c(0xffffff)))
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

/** 一叢海草：細長柔軟、微微彎垂的帶狀葉片（正反兩面），從深綠到嫩綠。 */
export function seagrassGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const base = c(0x2f6e33)
  const tip = c(0x9fd06a)
  const parts: THREE.BufferGeometry[] = []
  const n = 10 + Math.floor(rand() * 6)
  for (let i = 0; i < n; i++) {
    const h = 0.5 + rand() * 1.1
    const blade = ribbon(h, 0.05 + rand() * 0.025, (rand() - 0.5) * 0.5, 0.15, rand() * 9)
    blade.rotateZ((rand() - 0.5) * 0.5)
    blade.rotateY((rand() - 0.5) * 1.2)
    blade.translate((rand() - 0.5) * 0.5, 0, (rand() - 0.5) * 0.5)
    const shade = 0.85 + rand() * 0.15
    parts.push(
      part(blade, (_x, y) =>
        base
          .clone()
          .lerp(tip, Math.min(1, y / 1.4))
          .multiplyScalar(shade),
      ),
    )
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

/** 發光水晶：一簇六角柱，尖端朝上。 */
export function crystalGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 4 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const h = 0.5 + rand() * 1.4
    const r = 0.08 + rand() * 0.1
    const g = new THREE.CylinderGeometry(r, r, h, 6).translate(0, h / 2, 0)
    const tip = new THREE.ConeGeometry(r, r * 2.2, 6).translate(0, h + r * 1.1, 0)
    const tilt = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((rand() - 0.5) * 0.9, rand() * 6.28, (rand() - 0.5) * 0.9),
    )
    for (const p of [g, tip]) {
      p.applyQuaternion(tilt)
      p.translate((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3)
      parts.push(part(p, (_x, y) => c(0xb0b0b0).lerp(c(0xffffff), Math.min(1, y / 1.2)), 1))
    }
  }
  return merge(parts)
}

/** 發光蕈狀珊瑚：細柄頂著會發光的圓傘。 */
export function glowMushroomGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const n = 3 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const x = (rand() - 0.5) * 0.8
    const z = (rand() - 0.5) * 0.8
    const h = 0.25 + rand() * 0.6
    const r = 0.12 + rand() * 0.16
    parts.push(
      part(new THREE.CylinderGeometry(r * 0.25, r * 0.3, h, 5).translate(x, h / 2, z), c(0xcfc6b8)),
    )
    const cap = new THREE.SphereGeometry(r, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)
    cap.scale(1, 0.6, 1)
    cap.translate(x, h, z)
    parts.push(part(cap, c(0xffffff), 1))
  }
  return merge(parts)
}

/** 鐘乳石（hanging）或石筍：一簇尖錐，hanging 時從 y = 0 往下長。 */
export function stalactiteGeometry(seed: number, hanging: boolean): THREE.BufferGeometry {
  const rand = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  const top = c(0x9a8e84)
  const tip = c(0xd9cfc2)
  const n = 3 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    const h = 0.6 + rand() * 1.8
    const r = 0.12 + rand() * 0.2
    const g = new THREE.ConeGeometry(r, h, 7).translate(0, h / 2, 0)
    if (hanging) g.rotateX(Math.PI)
    g.translate((rand() - 0.5) * 1.2, 0, (rand() - 0.5) * 1.2)
    parts.push(part(g, (_x, y) => top.clone().lerp(tip, Math.min(1, Math.abs(y) / h))))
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
    const b = new THREE.SphereGeometry(1, 8, 6)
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
