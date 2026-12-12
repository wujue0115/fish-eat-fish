import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lerp, mulberry32, smoothstep } from '../sim/math'
import {
  CAVE_ROOF_BACK_Z,
  CAVE_ROOF_FRONT_Z,
  WRECK_BACK_Z,
  wreckAt,
  wreckChest,
  wreckDeckTop,
  wreckKeel,
  wrecksIn,
  wreckX,
  type WreckDef,
} from '../sim/terrain'
import { softGradient } from './style'

/**
 * 沉船的造景：碰撞與船艙的牆面、甲板由海床（seabed.ts）照地形畫出來，
 * 這裡補上靠鏡頭那一面的船殼（玩家游進船裡就淡出，像剖面的娃娃屋）、艙壁、肋骨、
 * 甲板上的駕駛台與桅杆，以及船艙裡的貨物。
 */

/** 鏡頭左右各保留這麼遠的沉船。 */
const RANGE = 760
/** 靠鏡頭那面船殼的 z：在洞頂岩面前面一點，蓋住整個船艙。 */
const PLATE_Z = CAVE_ROOF_FRONT_Z + 0.6
/** 游進船裡時船殼剩下的不透明度。 */
const INSIDE_OPACITY = 0.1
/** 船殼貼圖每公尺幾個像素。 */
const PX = 8

const DEEP = new THREE.Color(0x0c0e18)

/** 一個帶頂點顏色的方塊（已轉成非索引，方便合併）。 */
function box(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  color: THREE.Color,
  rot = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz)
  if (rot) g.rotateZ(rot)
  g.translate(cx, cy, cz)
  return paint(g, color)
}

/** 一根圓柱（桅杆、煙囪、木桶），底部在 (x, y, z)，往上長 h 公尺、往 x 方向傾斜 tilt 弧度。 */
function pole(
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  color: THREE.Color,
  tilt = 0,
  sides = 8,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r * 0.85, r, h, sides)
  g.translate(0, h / 2, 0)
  if (tilt) g.rotateZ(tilt)
  g.translate(x, y, z)
  return paint(g, color)
}

function paint(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  ng.deleteAttribute('uv')
  const n = ng.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([color.r, color.g, color.b], i * 3)
  ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return ng
}

/** 越深越暗（和海床、洞窟一樣）。 */
function shade(hex: number, depth: number): THREE.Color {
  return new THREE.Color(hex).lerp(DEEP, smoothstep(80, 900, depth) * 0.45)
}

/** 船艙裡的地板、上下層的高度。 */
function levels(w: WreckDef, x: number) {
  const keel = wreckKeel(w, x)
  const floor = keel + w.hull
  const ceil = wreckDeckTop(w, x) - w.deck
  const tweenBottom = floor + w.lower
  return { keel, floor, ceil, tweenBottom, tweenTop: tweenBottom + w.tween }
}

/** 艙壁、肋骨、甲板上的建築與船艙裡的貨物，合成一個網格。 */
function buildFittings(w: WreckDef): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const rand = mulberry32(w.seed * 31 + 7)
  const len = w.x1 - w.x0
  const freighter = w.kind === 'freighter'
  const depth = -wreckKeel(w, (w.x0 + w.x1) / 2)
  const hull = shade(freighter ? 0x5a3e30 : 0x4a3424, depth)
  const dark = shade(freighter ? 0x2a201c : 0x22180f, depth)
  const rust = shade(0x8a4422, depth)
  const start = w.stern + 1.5
  const bowEnd = len - w.breach
  const back = WRECK_BACK_Z
  const wallDepth = CAVE_ROOF_FRONT_Z - back
  const wallZ = (back + CAVE_ROOF_FRONT_Z) / 2
  /** 船身的傾斜角：放在地板上的東西跟著斜。 */
  const tilt = Math.atan2(w.k1 - w.k0, len)

  // 艙壁：上下兩層各一片，只在門的上面；門框深色
  for (const b of w.bulkheads) {
    const x = wreckX(w, b.s)
    const L = levels(w, x)
    const lowY = L.floor + b.low
    parts.push(
      box(x, (lowY + L.tweenBottom) / 2, wallZ, 1.2, L.tweenBottom - lowY, wallDepth, hull),
    )
    parts.push(box(x, lowY + 0.15, wallZ, 1.5, 0.3, wallDepth, dark))
    const upY = L.tweenTop + b.up
    if (L.ceil > upY)
      parts.push(box(x, (upY + L.ceil) / 2, wallZ, 1.2, L.ceil - upY, wallDepth, hull))
    parts.push(box(x, upY + 0.15, wallZ, 1.5, 0.3, wallDepth, dark))
  }

  // 肋骨：貼著背牆的一根根直肋；船頭斷口那一段長短不一，像斷掉的骨架
  for (let s = start + 1; s < len - 1; s += freighter ? 3 : 2.2) {
    const x = wreckX(w, s)
    const L = levels(w, x)
    const broken = s > bowEnd
    const top = broken ? L.floor + (L.ceil - L.floor) * (0.25 + rand() * 0.7) : L.ceil
    parts.push(box(x, (L.floor + top) / 2, back + 0.25, 0.35, top - L.floor, 0.5, dark))
  }

  // 甲板開口的邊框：高出甲板一點
  for (const o of w.hatches) {
    for (const side of [-1, 1]) {
      const x = wreckX(w, o.s + side * (o.w + 0.3))
      const top = wreckDeckTop(w, x)
      parts.push(
        box(
          x,
          top + 0.5,
          (CAVE_ROOF_BACK_Z + PLATE_Z) / 2,
          0.6,
          1,
          PLATE_Z - CAVE_ROOF_BACK_Z,
          dark,
        ),
      )
    }
  }

  // 甲板邊的欄杆：一根根短柱，有些斷了
  for (let s = w.stern + 1; s < bowEnd - 1; s += 2) {
    if (rand() < 0.3) continue
    if (w.hatches.some((o) => Math.abs(s - o.s) < o.w + 0.5)) continue
    const x = wreckX(w, s)
    parts.push(pole(x, wreckDeckTop(w, x), PLATE_Z - 0.3, 0.06, 0.6 + rand() * 0.6, rust, 0, 5))
  }

  const sternX = wreckX(w, w.stern + 2)
  const castleX = wreckX(w, w.castle.len - 3)
  const castleMid = (sternX + castleX) / 2
  const castleTop = wreckDeckTop(w, castleMid)
  const dir = w.bowRight ? 1 : -1
  if (freighter) {
    // 駕駛台：船尾樓上一棟方方的建築（在遊玩平面後面，不擋路），一排黑窗
    const bw = Math.abs(castleX - sternX) * 0.7
    const bh = 4.5
    parts.push(box(castleMid, castleTop + bh / 2, -7, bw, bh, 6, hull))
    for (let i = 0; i < Math.floor(bw / 2); i++) {
      const x = castleMid - bw / 2 + 1 + i * 2
      parts.push(box(x, castleTop + bh * 0.7, -3.95, 1.1, 0.8, 0.1, dark))
    }
    // 煙囪：微微歪向一邊
    parts.push(
      pole(castleMid - dir * bw * 0.25, castleTop + bh, -8, 1.1, 5, rust, (rand() - 0.5) * 0.3, 10),
    )
    // 吊桿：貨艙口旁邊歪斜的柱子
    for (const o of w.hatches) {
      const x = wreckX(w, o.s - o.w - 2)
      parts.push(pole(x, wreckDeckTop(w, x), -6, 0.35, 7 + rand() * 4, rust, (rand() - 0.5) * 0.6))
    }
    // 貨櫃：疊在貨艙地板上，靠背牆，有的歪掉
    const colors = [0x8a2a1e, 0x1e4a7a, 0x2a6a3a, 0x9a7a2a].map((h) => shade(h, depth))
    for (let s = w.castle.len + 3; s < bowEnd + w.breach * 0.6; s += 6.6) {
      if (rand() < 0.35) continue
      const x = wreckX(w, s)
      const L = levels(w, x)
      const stack = rand() < 0.4 ? 2 : 1
      for (let k = 0; k < stack; k++) {
        const c = colors[Math.floor(rand() * colors.length)]!
        const skew = k === 1 ? (rand() - 0.5) * 0.25 : 0
        parts.push(box(x, L.floor + 1.3 + k * 2.6, back + 1.6, 6, 2.5, 2.4, c, tilt + skew))
      }
    }
  } else {
    // 帆船：兩三根斷掉的桅杆
    for (const u of [0.35, 0.6, 0.82]) {
      if (rand() < 0.25) continue
      const x = wreckX(w, len * u)
      const h = 4 + rand() * 7
      parts.push(pole(x, wreckDeckTop(w, x), -5, 0.45, h, hull, (rand() - 0.5) * 0.7))
    }
    // 船尾燈籠
    const lx = wreckX(w, w.stern + 1)
    parts.push(pole(lx, wreckDeckTop(w, lx) + 0.4, -3, 0.35, 1.2, rust, 0, 6))
    // 木桶與木箱：兩層甲板都有
    for (let s = start + 2; s < bowEnd; s += 2.6) {
      if (rand() < 0.45) continue
      const x = wreckX(w, s)
      const L = levels(w, x)
      const floorY = rand() < 0.5 ? L.floor : L.tweenTop
      if (rand() < 0.6) parts.push(pole(x, floorY, back + 1.2, 0.55, 1.3, hull, 0, 10))
      else
        parts.push(box(x, floorY + 0.5, back + 1.2, 1.1, 1, 1.1, dark, tilt + (rand() - 0.5) * 0.3))
    }
  }
  return mergeGeometries(parts)!
}

/**
 * 靠鏡頭那面的船殼外形：沿著龍骨畫到船頭斷口（撕裂的鋸齒邊），再沿著甲板回到船尾。
 * 回傳外形與上面的洞（舷窗、砲門、破洞）。
 */
function plateShape(w: WreckDef): THREE.Shape {
  const rand = mulberry32(w.seed * 17 + 3)
  const len = w.x1 - w.x0
  const bowEnd = len - w.breach
  const pts: THREE.Vector2[] = []
  const at = (s: number, y: number) => new THREE.Vector2(wreckX(w, s), y)
  // 船底：沿著龍骨
  for (let s = 0; s <= bowEnd; s += 2) pts.push(at(s, wreckKeel(w, wreckX(w, s))))
  // 斷口：下半截船殼還在，上緣撕得參差不齊
  for (let s = bowEnd; s <= len; s += 1.5) {
    const L = levels(w, wreckX(w, s))
    pts.push(at(s, L.keel))
  }
  for (let s = len; s >= bowEnd; s -= 1.2) {
    const L = levels(w, wreckX(w, s))
    const k = (s - bowEnd) / w.breach
    const h = lerp(w.height * 0.9, 1.5, k) * (0.65 + rand() * 0.35)
    pts.push(at(s, L.keel + h))
  }
  // 甲板：船頭往船尾
  for (let s = bowEnd; s >= 0; s -= 1) {
    const x = wreckX(w, s)
    const top = wreckDeckTop(w, x)
    const keel = wreckKeel(w, x)
    pts.push(at(s, keel + (top - keel) * Math.sin((Math.min(1, s / w.stern) * Math.PI) / 2)))
  }
  // 船頭在左右邊時繞的方向相反；洞要和外形反方向
  const shape = new THREE.Shape(pts)
  const ccw = !THREE.ShapeUtils.isClockWise(pts)

  const hole = (make: (p: THREE.Path) => void) => {
    const p = new THREE.Path()
    make(p)
    const hp = p.getPoints(10)
    if (!THREE.ShapeUtils.isClockWise(hp) === ccw) hp.reverse()
    shape.holes.push(new THREE.Path(hp))
  }
  const freighter = w.kind === 'freighter'
  // 上層一排舷窗（貨輪是圓窗，帆船是方形的砲門）
  for (let s = w.stern + 3; s < bowEnd - 3; s += freighter ? 4 : 3.4) {
    if (w.bulkheads.some((b) => Math.abs(s - b.s) < 1.5)) continue
    const x = wreckX(w, s)
    const L = levels(w, x)
    const y = L.tweenTop + (L.ceil - L.tweenTop) * 0.55
    if (freighter) hole((p) => p.absarc(x, y, 0.4, 0, Math.PI * 2, false))
    else
      hole((p) => {
        p.moveTo(x - 0.45, y - 0.4)
        p.lineTo(x + 0.45, y - 0.4)
        p.lineTo(x + 0.45, y + 0.4)
        p.lineTo(x - 0.45, y + 0.4)
        p.closePath()
      })
  }
  // 下層幾個鏽穿、撞破的洞：從外面隱約看得到裡面
  const nHoles = freighter ? 3 : 2
  for (let i = 0; i < nHoles; i++) {
    const s = w.castle.len + 4 + rand() * (bowEnd - w.castle.len - 10)
    const x = wreckX(w, s)
    const L = levels(w, x)
    const y = L.floor + 1 + rand() * (L.tweenBottom - L.floor - 2.5)
    const r = 0.8 + rand() * 1.2
    hole((p) => {
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2
        const rr = r * (0.6 + rand() * 0.5)
        if (k === 0) p.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
        else p.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
      }
      p.closePath()
    })
  }
  return shape
}

/** 船殼貼圖：鋼板接縫與鏽痕、吃水線下的紅漆，或是一條條木板；底部長滿藤壺。 */
function plateTexture(w: WreckDef, y0: number, y1: number): THREE.CanvasTexture {
  const len = w.x1 - w.x0
  const W = Math.ceil(len * PX)
  const H = Math.ceil((y1 - y0) * PX)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const rand = mulberry32(w.seed * 13 + 5)
  // 畫布的 y 往下，世界的 y 往上
  const py = (y: number) => (y1 - y) * PX
  const mid = (w.k0 + w.k1) / 2
  if (w.kind === 'freighter') {
    g.fillStyle = '#5a4034'
    g.fillRect(0, 0, W, H)
    // 吃水線以下的紅色防污漆
    g.fillStyle = '#6e2a1e'
    g.fillRect(0, py(mid + w.height * 0.35), W, H)
    // 鋼板接縫
    g.strokeStyle = 'rgba(20,12,8,0.55)'
    g.lineWidth = 1
    for (let y = Math.floor(y0); y < y1; y += 1.6) {
      g.beginPath()
      g.moveTo(0, py(y))
      g.lineTo(W, py(y))
      g.stroke()
    }
    for (let x = 0; x < len; x += 3) {
      g.beginPath()
      g.moveTo(x * PX, 0)
      g.lineTo(x * PX, H)
      g.stroke()
    }
    // 一道道往下流的鏽痕
    for (let i = 0; i < len / 2.5; i++) {
      const x = rand() * W
      const y = rand() * H * 0.6
      const grad = g.createLinearGradient(0, y, 0, y + 40 + rand() * 80)
      grad.addColorStop(0, 'rgba(170,80,30,0.55)')
      grad.addColorStop(1, 'rgba(170,80,30,0)')
      g.fillStyle = grad
      g.fillRect(x, y, 3 + rand() * 6, 120)
    }
  } else {
    g.fillStyle = '#4e3826'
    g.fillRect(0, 0, W, H)
    // 木板：一條條橫的，接頭錯開
    for (let y = Math.floor(y0 / 0.45) * 0.45; y < y1; y += 0.45) {
      const yy = py(y)
      g.fillStyle = `rgba(${90 + rand() * 30},${62 + rand() * 20},${40 + rand() * 12},0.6)`
      g.fillRect(0, yy - 0.45 * PX, W, 0.45 * PX - 1)
      g.fillStyle = 'rgba(15,8,4,0.6)'
      g.fillRect(0, yy, W, 1)
      for (let x = rand() * 6; x < len; x += 4 + rand() * 4)
        g.fillRect(x * PX, yy - 0.45 * PX, 1, 0.45 * PX)
    }
    // 一圈船舷的飾帶
    g.fillStyle = '#2a1a10'
    g.fillRect(0, py(mid + w.height * 0.62), W, PX * 0.4)
  }
  // 底部的藤壺與泥沙
  for (let i = 0; i < len * 1.2; i++) {
    const x = rand() * W
    const y = py(mid + rand() * rand() * rand() * w.height * 0.4)
    g.fillStyle = `rgba(${170 + rand() * 50},${165 + rand() * 40},${140 + rand() * 30},${0.2 + rand() * 0.3})`
    g.beginPath()
    g.arc(x, y, 0.6 + rand() * 1.4, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildPlate(w: WreckDef): { geo: THREE.BufferGeometry; tex: THREE.CanvasTexture } {
  const geo = new THREE.ShapeGeometry(plateShape(w), 8)
  const pos = geo.getAttribute('position')
  let y0 = Infinity
  let y1 = -Infinity
  for (let i = 0; i < pos.count; i++) {
    y0 = Math.min(y0, pos.getY(i))
    y1 = Math.max(y1, pos.getY(i))
  }
  const uv = geo.getAttribute('uv')
  const len = w.x1 - w.x0
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - w.x0) / len, (pos.getY(i) - y0) / (y1 - y0))
    pos.setZ(i, PLATE_Z)
  }
  geo.computeVertexNormals()
  return { geo, tex: plateTexture(w, y0, y1) }
}

/** 寶箱在遊玩平面後面一點，魚游過去時在箱子前面。 */
const CHEST_Z = -1.4

/**
 * 寶箱：木頭箱身、金色的箍，蓋子的轉軸在後上緣。
 * 打開後蓋子掀起來，裡面的金光慢慢暗下去。
 */
function buildChest(kind: WreckDef['kind'], depth: number) {
  const wood = shade(kind === 'galleon' ? 0x6a4424 : 0x4a4e52, depth)
  const band = shade(0xc89a3a, depth)
  const group = new THREE.Group()
  const body = new THREE.Mesh(
    mergeGeometries([
      box(0, 0.4, 0, 1.6, 0.8, 1, wood),
      box(-0.55, 0.4, 0, 0.12, 0.82, 1.02, band),
      box(0.55, 0.4, 0, 0.12, 0.82, 1.02, band),
      box(0, 0.55, 0.51, 0.22, 0.26, 0.04, band),
    ])!,
    new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: softGradient() }),
  )
  // 蓋子：轉軸在後上緣（z = -0.5），往後掀開
  const lid = new THREE.Mesh(
    mergeGeometries([
      box(0, 0.17, 0.5, 1.64, 0.34, 1.04, wood),
      box(-0.55, 0.17, 0.5, 0.12, 0.36, 1.08, band),
      box(0.55, 0.17, 0.5, 0.12, 0.36, 1.08, band),
    ])!,
    body.material,
  )
  lid.position.set(0, 0.8, -0.5)
  // 箱子裡的金光（不受光照，深處也看得到）
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd76a })
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.8), glowMat)
  glow.position.set(0, 0.76, 0)
  group.add(body, lid, glow)
  return { group, lid, glowMat }
}

interface Built {
  fittings: THREE.Mesh
  chest: ReturnType<typeof buildChest>
  /** 蓋子打開的程度，0 關著、1 全開。 */
  open: number
  plate: THREE.Mesh
  plateMat: THREE.MeshToonMaterial
  tex: THREE.CanvasTexture
  opacity: number
}

export class Wrecks {
  private readonly built = new Map<number, Built>()
  /** 這一局打開過的寶箱（沉船編號）。 */
  chestsTaken: ReadonlySet<number> = new Set()
  private time = 0
  private readonly fittingMat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
  })

  constructor(private readonly scene: THREE.Scene) {}

  /** 換了地圖：丟掉全部，之後依新地形重建。 */
  reset(): void {
    for (const b of this.built.values()) this.disposeOne(b)
    this.built.clear()
  }

  /**
   * 生成鏡頭附近的沉船、丟掉太遠的；玩家在船殼裡的時候，靠鏡頭那面船殼慢慢淡出。
   */
  update(focusX: number, focusY: number, dt: number): void {
    const near = wrecksIn(focusX - RANGE, focusX + RANGE)
    const keep = new Set(near.map((w) => w.seed))
    for (const [k, b] of this.built) {
      if (keep.has(k)) continue
      this.disposeOne(b)
      this.built.delete(k)
    }
    for (const w of near) if (!this.built.has(w.seed)) this.build(w)

    this.time += dt
    const inside = wreckAt(focusX)
    for (const [k, b] of this.built) {
      // 寶箱：關著的時候蓋縫透出一閃一閃的金光；打開了蓋子往後掀、金光暗下去
      const want = this.chestsTaken.has(k) ? 1 : 0
      b.open += (want - b.open) * Math.min(1, dt * 3)
      b.chest.lid.rotation.x = -b.open * 1.25
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 3 + k)
      b.chest.glowMat.color.setRGB(1, 0.84, 0.42).multiplyScalar(pulse * (1 - b.open * 0.8))
      const w = inside && inside.seed === k ? inside : null
      const target =
        w && focusY < wreckDeckTop(w, focusX) + 0.5 && focusY > wreckKeel(w, focusX)
          ? INSIDE_OPACITY
          : 1
      b.opacity += (target - b.opacity) * Math.min(1, dt * 4)
      const solid = b.opacity > 0.98
      b.plateMat.opacity = b.opacity
      b.plateMat.transparent = !solid
      // 淡出時不寫深度：裡面的魚和外框才畫得出來
      b.plateMat.depthWrite = solid
    }
  }

  private build(w: WreckDef): void {
    const depth = -wreckKeel(w, (w.x0 + w.x1) / 2)
    const fittings = new THREE.Mesh(buildFittings(w), this.fittingMat)
    fittings.frustumCulled = false
    const { geo, tex } = buildPlate(w)
    const plateMat = new THREE.MeshToonMaterial({
      map: tex,
      gradientMap: softGradient(),
      color: new THREE.Color(1, 1, 1).lerp(DEEP, smoothstep(80, 900, depth) * 0.45),
    })
    const plate = new THREE.Mesh(geo, plateMat)
    plate.frustumCulled = false
    const chest = buildChest(w.kind, depth)
    const c = wreckChest(w)
    chest.group.position.set(c.x, c.y - 0.6, CHEST_Z)
    // 跟著船身一起歪
    chest.group.rotation.z = Math.atan2(wreckKeel(w, c.x + 1) - wreckKeel(w, c.x - 1), 2)
    const open = this.chestsTaken.has(w.seed) ? 1 : 0
    this.scene.add(fittings, plate, chest.group)
    this.built.set(w.seed, { fittings, chest, open, plate, plateMat, tex, opacity: 1 })
  }

  private disposeOne(b: Built): void {
    this.scene.remove(b.fittings, b.plate, b.chest.group)
    b.chest.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    ;(b.chest.lid.material as THREE.Material).dispose()
    b.chest.glowMat.dispose()
    b.fittings.geometry.dispose()
    b.plate.geometry.dispose()
    b.plateMat.dispose()
    b.tex.dispose()
  }

  dispose(): void {
    this.reset()
    this.fittingMat.dispose()
  }
}
