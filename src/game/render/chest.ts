import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { haloTexture, rayTexture, softGradient } from './style'

/**
 * 沉船寶箱。照風格化寶箱常見的做法：比例誇張一點（矮胖的箱身、圓鼓鼓的蓋子），
 * 木板一條條分開、四角包金屬、正面一塊大鎖片，讓剪影一看就是「寶箱」；
 * 蓋子和箱身分開，打開時蓋子往後掀、裡面堆滿金幣、往上冒出金光。
 * 船艙很暗，所以金屬和縫隙會自己發一點光，身後還有一圈呼吸的光暈。
 */

/** 箱身的寬、高、深（公尺）；蓋子是半圓筒，半徑是深度的一半。 */
const W = 1.5
const H = 0.72
const D = 0.92
const R = D / 2

const WOOD = { galleon: [0x7a4a26, 0x8e5a30], freighter: [0x4e5a60, 0x5e6a70] } as const
const METAL = { galleon: 0xe0b04a, freighter: 0xc8a050 } as const
const GOLD = 0xffd04a

function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  if (ng !== g) g.dispose()
  ng.deleteAttribute('uv')
  const n = ng.getAttribute('position').count
  const c = new THREE.Color(hex)
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return ng
}

function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: number) {
  const g = new THREE.BoxGeometry(sx, sy, sz)
  g.translate(x, y, z)
  return paint(g, hex)
}

/** 箱身：三條木板疊起來（深淺交錯），四角的包角、上下兩道金屬箍、正面的鎖片。 */
function bodyGeometry(wood: readonly [number, number], metal: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const plank = H / 3
  for (let i = 0; i < 3; i++)
    parts.push(box(0, plank * (i + 0.5), 0, W, plank - 0.03, D, wood[i % 2]!))
  // 木板之間的縫：往內縮一點的深色條，讓木板分得開
  parts.push(box(0, H / 2, 0, W - 0.02, H, D - 0.02, 0x2a1a10))
  // 包角
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.push(box(sx * (W / 2 - 0.06), H / 2, sz * (D / 2 - 0.06), 0.16, H + 0.04, 0.16, metal))
  // 左右兩道直的金屬箍
  for (const sx of [-1, 1])
    parts.push(box(sx * W * 0.28, H / 2, 0, 0.12, H + 0.02, D + 0.04, metal))
  // 底座的一圈邊
  parts.push(box(0, 0.04, 0, W + 0.06, 0.08, D + 0.06, metal))
  // 鎖片和黑色的鑰匙孔
  parts.push(box(0, H - 0.12, D / 2 + 0.03, 0.3, 0.34, 0.05, metal))
  parts.push(box(0, H - 0.14, D / 2 + 0.06, 0.06, 0.12, 0.02, 0x140c06))
  return mergeGeometries(parts)!
}

/** 蓋子：半圓筒，轉軸在後上緣（原點），兩道彎的金屬箍、前緣一條金屬邊。 */
function lidGeometry(wood: readonly [number, number], metal: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  // 圓筒的軸轉成 x 方向、圓鼓的那半邊朝上
  const dome = new THREE.CylinderGeometry(R, R, W, 16, 1, false, 0, Math.PI)
  dome.rotateZ(Math.PI / 2)
  parts.push(paint(dome, wood[1]))
  for (const x of [-W * 0.28, W * 0.28, -(W / 2 - 0.06), W / 2 - 0.06]) {
    const band = new THREE.TorusGeometry(R + 0.015, 0.045, 6, 16, Math.PI)
    band.rotateY(Math.PI / 2)
    band.translate(x, 0, 0)
    parts.push(paint(band, metal))
  }
  parts.push(box(0, 0.03, R, W + 0.04, 0.07, 0.06, metal))
  // 鎖扣
  parts.push(box(0, -0.04, R + 0.03, 0.18, 0.14, 0.05, metal))
  const g = mergeGeometries(parts)!
  // 轉軸在後緣：整個往前移半個深度
  g.translate(0, 0, R)
  return g
}

/** 打開後看得到的金幣堆：一座扁扁的金山，上面散著幾枚立起來的金幣和一顆寶石。 */
function treasureGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const pile = new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  pile.scale(1.35, 0.42, 0.8)
  parts.push(paint(pile, GOLD))
  const coins: [number, number, number, number][] = [
    [-0.35, 0.12, 0.15, 0.6],
    [0.2, 0.17, -0.1, -0.4],
    [0.45, 0.08, 0.2, 1.1],
    [-0.1, 0.2, 0.05, 0.2],
  ]
  for (const [x, y, z, a] of coins) {
    const c = new THREE.CylinderGeometry(0.1, 0.1, 0.025, 12)
    c.rotateX(Math.PI / 2 - 0.3)
    c.rotateZ(a)
    c.translate(x, y, z)
    parts.push(paint(c, 0xffe27a))
  }
  const gem = new THREE.OctahedronGeometry(0.1, 0)
  gem.scale(1, 1.4, 1)
  gem.translate(0.05, 0.24, 0.12)
  parts.push(paint(gem, 0xff4a6a))
  const g = mergeGeometries(parts)!
  g.translate(0, H - 0.02, 0)
  return g
}

export interface ChestView {
  readonly group: THREE.Group
  /** open 是蓋子打開的程度（0..1），time 是秒數；full 是裡面的寶物還沒被拿走。 */
  update(open: number, time: number, seed: number, full?: boolean): void
  dispose(): void
}

export function buildChest(kind: 'galleon' | 'freighter'): ChestView {
  const wood = WOOD[kind]
  const metal = METAL[kind]
  const mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
    // 船艙很暗：整個寶箱帶一點底光，金屬才看得出是金色的
    emissive: new THREE.Color(0x3a2a14),
  })
  // 蓋子是開口的半圓筒，打開時看得到內面，所以兩面都畫
  const lidMat = mat.clone()
  lidMat.side = THREE.DoubleSide
  const goldMat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
    emissive: new THREE.Color(0x8a5a10),
  })
  const body = new THREE.Mesh(bodyGeometry(wood, metal), mat)
  const lid = new THREE.Mesh(lidGeometry(wood, metal), lidMat)
  body.layers.enable(SOLID_LAYER)
  lid.layers.enable(SOLID_LAYER)
  lid.position.set(0, H, -R)
  const treasure = new THREE.Mesh(treasureGeometry(), goldMat)
  // 蓋縫透出來的金光（關著的時候才看得到）
  const seamMat = new THREE.MeshBasicMaterial({ color: GOLD, fog: false })
  const seam = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.035, 0.02), seamMat)
  seam.position.set(0, H + 0.01, R + 0.01)
  // 往上冒的光柱（打開以後）
  const rayMat = new THREE.MeshBasicMaterial({
    map: rayTexture(),
    color: GOLD,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  })
  const rays = new THREE.Group()
  for (const a of [-0.35, 0, 0.35]) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3), rayMat)
    // 光柱貼圖是上亮下暗，翻過來變成從箱口往上淡出
    ray.rotation.z = Math.PI + a
    ray.position.set(-Math.sin(a) * 1.5, H + 1.5, 0.1)
    rays.add(ray)
  }
  // 身後一圈呼吸的金色光暈：在暗暗的船艙裡遠遠就看得到
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTexture(),
    color: GOLD,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), haloMat)
  halo.position.set(0, H * 0.8, -R - 0.3)
  const group = new THREE.Group()
  group.add(body, lid, treasure, seam, rays, halo)

  return {
    group,
    update(open, time, seed, full = false) {
      lid.rotation.x = -open * 1.3
      const pulse = 0.75 + 0.25 * Math.sin(time * 2.5 + seed)
      seam.visible = open < 0.05
      seamMat.color.setHex(GOLD).multiplyScalar(pulse)
      // 撞開了、寶物還在：金光柱特別亮，等著被拿走；拿走之後只剩一點點
      treasure.visible = open > 0.02 && full
      rayMat.opacity = open * (full ? 0.55 + 0.3 * pulse : 0.12 + 0.08 * pulse)
      haloMat.color.setHex(GOLD).multiplyScalar((open > 0.5 ? 0.25 : 0.45) * pulse)
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const m of [mat, lidMat, goldMat, seamMat, rayMat, haloMat]) m.dispose()
      rayMat.map?.dispose()
      haloMat.map?.dispose()
    },
  }
}
