import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../sim/math'
import {
  column,
  wreckEdges,
  wreckS,
  wreckChest,
  WRECK_CHEST_SCALE,
  wreckKeel,
  wrecksIn,
  wreckX,
  type WreckDef,
} from '../sim/terrain'
import { buildChest, type ChestView } from './chest'
import { clipUnderwater, softGradient } from './style'

// 所有尺寸都以船尾龍骨為原點。整組套用同一個斜率，肋骨、甲板與艙門才能密合。
export function buildHull(w: WreckDef) {
  const len = w.x1 - w.x0,
    end = len - w.breach,
    steel = w.kind === 'freighter'
  const rand = mulberry32(w.seed + 1904)
  const dark = steel ? 0x142c39 : 0x301e28,
    frame = steel ? 0x44717b : 0x864632
  const trim = steel ? 0xe79846 : 0xf1b953,
    edge = steel ? 0x83bbb6 : 0xcf8350
  const parts: THREE.BufferGeometry[] = []
  function add(geo: THREE.BufferGeometry, hex: number) {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.deleteAttribute('uv')
    const count = g.getAttribute('position').count,
      colors = new Float32Array(count * 3)
    const c = new THREE.Color(hex)
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: number,
    angle = 0,
  ) {
    add(new THREE.BoxGeometry(width, height, depth).rotateZ(angle).translate(x, y, z), color)
  }
  function beam(a: number, b: number, c: number, d: number, z: number, r: number, color: number) {
    box(
      (a + c) / 2,
      (b + d) / 2,
      z,
      Math.hypot(c - a, d - b),
      r,
      r,
      color,
      Math.atan2(d - b, c - a),
    )
  }
  function disk(x: number, y: number, z: number, r: number, color: number) {
    add(new THREE.CylinderGeometry(r, r, 0.16, 12).rotateX(Math.PI / 2).translate(x, y, z), color)
  }
  function slab(
    a: number,
    b: number,
    lo: number,
    hi: number,
    lo2: number,
    hi2: number,
    z: number,
    depth: number,
    color: number,
  ) {
    if (Math.max(hi - lo, hi2 - lo2) < 0.001) return
    const path = new THREE.Shape()
    path.moveTo(a, lo)
    path.lineTo(b, lo2)
    path.lineTo(b, hi2)
    path.lineTo(a, hi)
    path.closePath()
    add(new THREE.ExtrudeGeometry(path, { bevelEnabled: false, depth }).translate(0, 0, z), color)
  }
  const deck = w.height,
    level = w.hull + w.lower + w.tween
  const roof = deck + w.castle.rise
  // 舷窗後的深色內殼，破損的船首露出斷裂的肋架。
  slab(w.stern, end, 0, deck, 0, deck, -6.4, 0.3, dark)
  slab(end, len - 1, 0, deck - 1, 0, 1, -6.4, 0.3, dark)
  for (let x = w.stern + 1; x < end; x += steel ? 4 : 3) {
    beam(x, 1, x, deck, -5.84, 0.32, frame)
    if (rand() < 0.18) beam(x, 2, x + 2.7, level - 1, -5.7, 0.22, frame)
    disk(x + 1.4, level + 2, -5.8, 0.75, frame)
    disk(x + 1.4, level + 2, -5.65, 0.56, 0x65c8c6)
    disk(x + 1.4, level + 2, -5.52, 0.41, 0x163843)
  }
  for (let y = 2; y < deck; y += steel ? 2 : 1)
    box((w.stern + end) / 2, y, -6, len - w.breach - w.stern, 0.08, 0.1, frame)
  // 在碰撞剖面的每個不連續點分段。每段獨立封口，絕不跨越開口畫三角形。
  // 只在描邊層畫碰撞剖面，共面的相鄰區塊不會產生接縫，背景肋架也不會封住艙門。
  const positions: number[] = []
  function solid(a: number, b: number, lo: number, hi: number, lo2: number, hi2: number) {
    slab(a, b, lo, hi, lo2, hi2, -6, 6.2, frame)
    const z = 0.4
    positions.push(a, lo, z, b, lo2, z, b, hi2, z, a, lo, z, b, hi2, z, a, hi, z)
  }
  const cuts = [0, ...wreckEdges(w).map((x) => wreckS(w, x)), len].sort((a, b) => a - b)
  function slice(s: number) {
    const x = wreckX(w, s),
      k = wreckKeel(w, x),
      c = column(x)
    return {
      floor: c.floor - k,
      top: c.seabed - k,
      ceil: c.ceil - k,
      low: c.isleBottom - k,
      high: c.isleTop - k,
      isle: c.isle,
      cave: c.cave,
    }
  }
  for (let i = 1; i < cuts.length; i++) {
    const l = cuts[i - 1]!,
      r = cuts[i]!
    const steps = Math.ceil((r - l) / 0.8)
    for (let j = 0; j < steps; j++) {
      const a = l + ((r - l) * j) / steps,
        b = l + ((r - l) * (j + 1)) / steps
      const u = slice(a + 0.0001),
        v = slice(b - 0.0001)
      solid(a, b, -0.6, u.floor, -0.6, v.floor)
      if (!u.cave) {
        // 沿斜面法線向內移，讓金屬飾條留在船尾黑框內。
        const slope = Math.atan2(v.floor - u.floor, b - a)
        const dx = Math.sin(slope) * 0.19
        const dy = -Math.cos(slope) * 0.19
        beam(a + dx, u.floor + dy, b + dx, v.floor + dy, 0.26, 0.19, trim)
        continue
      }
      if (u.top > u.ceil + 0.1) {
        solid(a, b, u.ceil, u.top, v.ceil, v.top)
        beam(a, u.top - 0.11, b, v.top - 0.11, 0.25, 0.2, edge)
        beam(a, u.ceil + 0.09, b, v.ceil + 0.09, 0.24, 0.16, trim)
      }
      if (u.isle) {
        solid(a, b, u.low, u.high, v.low, v.high)
        beam(a, u.high - 0.11, b, v.high - 0.11, 0.24, 0.18, edge)
        beam(a, u.low + 0.08, b, v.low + 0.08, 0.24, 0.15, trim)
      }
    }
  }
  // 船尾加固帶沿圓弧逐層縮短。
  for (let y = 2; y < roof - 1; y += steel ? 2.5 : 1.15) {
    const start = (w.stern * Math.asin((y + 0.3) / roof) * 2) / Math.PI
    beam(start, y, w.stern + 1.4, y, 0.27, 0.12, dark)
    disk(start + 0.35, y + 0.22, 0.34, 0.095, trim)
    disk(w.stern + 0.9, y + 0.22, 0.34, 0.095, trim)
  }
  // 後艙採光窗與通道標誌。
  const bridge = (w.stern + w.castle.len) / 2,
    width = w.castle.len - w.stern
  box(bridge, deck + w.castle.rise / 2, -5.9, width, w.castle.rise, 0.6, dark)
  for (let x = w.stern + 1; x < w.castle.len - 1; x += 1.7) {
    box(x, deck + w.castle.rise * 0.48, -5.45, 1.35, w.castle.rise * 0.58, 0.2, edge)
    box(x, deck + w.castle.rise * 0.48, -5.3, 1.08, w.castle.rise * 0.5, 0.14, 0x21576b)
  }
  for (const b of w.bulkheads)
    for (const y of [w.hull + b.low, level + b.up]) {
      for (const dx of [-0.36, 0.36]) box(b.s + dx, y + 0.32, 0.3, 0.21, 0.54, 0.12, trim, -0.45)
      disk(b.s, y + 0.66, 0.32, 0.16, 0x99fff1)
    }
  for (const h of w.hatches) {
    for (const sign of [-1, 1]) {
      const x = h.s + sign * (h.w + 0.4)
      box(x, deck + 0.16, -2.9, 0.76, 0.32, 6, trim)
      disk(x, deck + 0.43, 0.22, 0.3, 0x9cfff2)
    }
  }
  for (let x = end; x < len - 1; x += 1.65) {
    const y = 1 + (len - x) * (0.35 + rand() * 0.6)
    beam(x, 1, x + 0.8, y, -4, 0.42, frame)
    beam(x + 0.8, y, x + 1.6, y + 0.4, -4, 0.23, edge)
  }
  // 貨輪的煙囪、鏽蝕吊臂和成組貨櫃，帆船的破帆、支索與箍桶。
  if (steel) {
    box(bridge, roof + 3.6, -4, 4.8, 8, 3, 0xa74830, -0.12)
    for (const [h, color] of [
      [5, 0xe5c889],
      [7.5, dark],
    ] as const)
      box(bridge + h * 0.12, roof + h, -4, 5, 1.25, 3.2, color, -0.12)
    for (const h of w.hatches) {
      const x = h.s - h.w - 3
      beam(x, deck, x + 1, deck + 8, -4, 0.85, frame)
      beam(x + 1, deck + 8, x + 10, deck + 12, -4, 0.68, trim)
      beam(x, deck + 4, x + 6, deck + 10, -4, 0.28, frame)
      beam(x + 10, deck + 12, x + 10, deck + 5, -4, 0.09, dark)
    }
  } else {
    for (const [x, h] of [
      [bridge, 11],
      [w.castle.len + 4, 18],
      [end - 5, 10],
    ] as const) {
      const y = x === bridge ? roof : deck,
        top = x - h * 0.23
      beam(x, y - 0.4, top, y + h, -4, 0.65, frame)
      beam(top - 6, y + h - 3, top + 6, y + h - 2, -4, 0.36, edge)
      beam(top, y + h, x + 9, y, -4, 0.09, dark)
      beam(top, y + h, x - 9, y, -4, 0.09, dark)
      for (let j = -5; j < 5; j++) {
        const t = y + h - 2.55 + j / 12
        slab(
          top + j,
          top + j + 1,
          t - 1 - rand() * h * 0.38,
          t,
          t - 1 - rand() * h * 0.28,
          t + 0.09,
          -4.4,
          0.09,
          0xc2ac83,
        )
      }
    }
  }
  for (let x = w.castle.len + 3; x < end - 3; x += 5) {
    if (rand() < 0.35 || w.hatches.some((h) => Math.abs(h.s - x) < h.w + 2)) continue
    if (steel) {
      box(x, 2.6, -4, 4, 3, 2.3, rand() < 0.5 ? 0x994932 : 0x316471)
      for (let j = -1.8; j < 2; j += 0.55) box(x + j, 2.6, -2.8, 0.1, 2.9, 0.1, frame)
    } else {
      add(new THREE.CylinderGeometry(0.8, 0.8, 2.1, 10).translate(x, 2, -3), frame)
      for (const y of [1.35, 2.65])
        add(new THREE.CylinderGeometry(0.84, 0.84, 0.18, 10).translate(x, y, -3), trim)
    }
  }
  // 沿後艙肋架生長的牡蠣與垂藻，避開前方的通行標記。
  for (let x = w.stern + 1; x < end; x += steel ? 4 : 3) {
    const base = 1.5 + rand() * (level - 2)
    for (let i = 0; i < 5; i++) {
      const shell = new THREE.IcosahedronGeometry(0.33 + rand() * 0.2, 0)
      shell
        .scale(1, 0.43, 0.7)
        .rotateZ(rand() - 0.5)
        .translate(x + rand() * 0.34, base + 0.24 * i, -5.52)
      add(shell, i % 2 ? 0x918465 : 0xc4b594)
    }
    if (rand() < 0.45) continue
    for (let i = 0; i < 3; i++) {
      const length = 0.6 + rand() * 1.8
      const ox = x + i * 0.24
      beam(ox, deck, ox + 0.19, deck - length, -5.44, 0.12, 0x63784b)
      beam(ox + 0.19, deck - length, ox - 0.08, deck - length * 1.55, -5.44, 0.08, 0x88985c)
    }
  }
  const profile = new THREE.BufferGeometry()
  profile.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  profile.computeVertexNormals()
  return { hull: mergeGeometries(parts)!, profile }
}

interface Built {
  group: THREE.Group
  profile: THREE.BufferGeometry
  mesh: THREE.Mesh
  chest: ChestView
  open: number
}
export class Wrecks {
  private built = new Map<number, Built>()
  chestsTaken: ReadonlySet<number> = new Set()
  chestsOpen: ReadonlyMap<number, number> = new Map()
  private time = 0
  private mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
    emissive: 0x090d11,
  })
  constructor(private scene: THREE.Scene) {
    clipUnderwater(this.mat)
  }
  private build(w: WreckDef) {
    const group = new THREE.Group(),
      { hull, profile } = buildHull(w),
      mask = new THREE.Mesh(profile, this.mat),
      mesh = new THREE.Mesh(hull, this.mat),
      chest = buildChest(w.kind)
    const c = wreckChest(w)
    chest.group.scale.setScalar(WRECK_CHEST_SCALE)
    chest.group.position.set(
      wreckS(w, c.x),
      c.y - wreckKeel(w, c.x) - 0.6 * WRECK_CHEST_SCALE,
      -1.4,
    )
    mask.layers.set(SOLID_LAYER)
    group.add(mesh, mask, chest.group)
    const dir = w.bowRight ? 1 : -1
    group.matrixAutoUpdate = false
    group.matrix.set(
      dir,
      0,
      0,
      wreckX(w, 0),
      (dir * (w.k1 - w.k0)) / (w.x1 - w.x0),
      1,
      0,
      w.bowRight ? w.k0 : w.k1,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
    )
    group.matrixWorldNeedsUpdate = true
    this.scene.add(group)
    this.built.set(w.seed, {
      group,
      mesh,
      profile,
      chest,
      open: this.chestsTaken.has(w.seed) ? 1 : 0,
    })
  }
  update(x: number, y: number, dt: number) {
    const near = wrecksIn(x - 760, x + 760).filter((w) => Math.abs(y - (w.k0 + w.k1) / 2) < 550)
    for (const [id, b] of this.built) if (!near.some((w) => w.seed === id)) this.remove(id, b)
    for (const w of near) if (!this.built.has(w.seed)) this.build(w)
    this.time += dt
    for (const [k, b] of this.built) {
      const taken = this.chestsTaken.has(k)
      b.open += ((taken || this.chestsOpen.has(k) ? 1 : 0) - b.open) * Math.min(1, dt * 6)
      b.chest.update(b.open, this.time, k % 97, !taken)
    }
  }
  private remove(id: number, b: Built) {
    this.scene.remove(b.group)
    b.profile.dispose()
    b.mesh.geometry.dispose()
    b.chest.dispose()
    this.built.delete(id)
  }
  reset() {
    for (const [id, b] of this.built) this.remove(id, b)
  }
  dispose() {
    this.reset()
    this.mat.dispose()
  }
}
