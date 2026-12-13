import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Item, ItemKind } from '../sim/items'
import { haloTexture, toonGradient } from './style'

/** 每種道具最多同時畫幾個。 */
const CAP = 24

/**
 * 道具的外觀。設計原則：
 * - 剪影一眼分得出來（圓球＋衛星、一串泡泡、扇形貝殼、彎彎的藻和亮亮的球），縮到很小也認得；
 * - 卡通明暗加一圈深色外框，和魚的畫風一致，在亮的淺海也不會糊進背景；
 * - 自己發一點光、身後一圈淡淡的光暈，在暗處當作「這裡可以撿」的提示，但不搶戲。
 */
const LOOK: Readonly<Record<ItemKind, { halo: number; outline: number; glow: number }>> = {
  nutrient: { halo: 0xb6ff5a, outline: 0x1f4a12, glow: 0.55 },
  bubbles: { halo: 0x9fe8ff, outline: 0x1a4a66, glow: 0 },
  shell: { halo: 0xffc48a, outline: 0x5a2a1a, glow: 0.15 },
  glowalgae: { halo: 0x3effc8, outline: 0x0c3a34, glow: 0.6 },
  air: { halo: 0x7ad8ff, outline: 0x1a4a66, glow: 0 },
}

/** 外框的厚度（道具本身的公尺數，跟著道具縮放）。 */
const OUTLINE = 0.045

/** 一塊幾何上色（頂點顏色），回傳非索引版本方便合併。 */
function paint(g: THREE.BufferGeometry, hex: number | ((y: number, x: number) => number)) {
  const ng = g.index ? g.toNonIndexed() : g
  if (ng !== g) g.dispose()
  ng.deleteAttribute('uv')
  const pos = ng.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    c.setHex(typeof hex === 'number' ? hex : hex(pos.getY(i), pos.getX(i)))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return ng
}

/** 外框用的殼：沿著法線往外推一點，只畫背面。 */
function hull(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.clone()
  out.deleteAttribute('color')
  const pos = out.getAttribute('position')
  const nor = out.getAttribute('normal')
  for (let i = 0; i < pos.count; i++)
    pos.setXYZ(
      i,
      pos.getX(i) + nor.getX(i) * OUTLINE,
      pos.getY(i) + nor.getY(i) * OUTLINE,
      pos.getZ(i) + nor.getZ(i) * OUTLINE,
    )
  return out
}

/** 營養團：一顆亮黃綠色的浮游生物球，外面一層半透明的膠質感，三顆小孢子繞著它。 */
function nutrient(): THREE.BufferGeometry[] {
  // 本體：上半亮、下半深，像一顆發光的果凍球；正面一個小亮點
  const parts = [
    paint(new THREE.IcosahedronGeometry(0.28, 2), (y, x) =>
      y > 0.08 && x < 0.05 ? 0xfaffc8 : y > -0.1 ? 0xd6fa6a : 0x9ed83a,
    ),
  ]
  const spot = new THREE.IcosahedronGeometry(0.06, 1)
  spot.translate(-0.1, 0.12, 0.24)
  parts.push(paint(spot, 0xffffff))
  // 四顆大小不一的孢子散在旁邊，不貼著本體
  const spores: [number, number, number][] = [
    [0.46, 0.22, 0.08],
    [-0.42, 0.3, 0.06],
    [0.34, -0.38, 0.06],
    [-0.5, -0.18, 0.045],
  ]
  for (const [x, y, r] of spores) {
    const g = new THREE.IcosahedronGeometry(r, 1)
    g.translate(x, y, 0)
    parts.push(paint(g, 0xeaff9a))
  }
  return parts
}

/** 空貝殼：扇貝的形狀，扇面一道道放射狀的肋，底下兩隻小耳朵。 */
function shell(): THREE.BufferGeometry[] {
  const s = new THREE.Shape()
  const R = 0.5
  const ribs = 9
  // 扇形從左下繞到右下，外緣一道道小波浪
  s.moveTo(-0.12, -0.32)
  for (let i = 0; i <= ribs * 6; i++) {
    const t = i / (ribs * 6)
    const a = Math.PI * (0.92 - 0.84 * t)
    const r = R * (1 + 0.05 * Math.cos(t * ribs * Math.PI * 2))
    s.lineTo(Math.cos(a) * r, Math.sin(a) * r - 0.22)
  }
  s.lineTo(0.12, -0.32)
  // 兩隻耳朵
  s.lineTo(0.22, -0.3)
  s.lineTo(0.2, -0.42)
  s.lineTo(-0.2, -0.42)
  s.lineTo(-0.22, -0.3)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.06,
    bevelSegments: 2,
  })
  g.translate(0, 0.08, -0.04)
  g.computeVertexNormals()
  // 肋：照角度一條深一條淺
  return [
    paint(g, (y, x) => {
      const a = Math.atan2(y + 0.14, x)
      const k = Math.floor(((a - 0.25) / (Math.PI - 0.5)) * ribs * 2)
      return y < -0.25 ? 0xe89a7a : k % 2 ? 0xffd2b0 : 0xf4a888
    }),
  ]
}

/** 發光藻：一根彎彎的藻莖，分出兩根小枝，末端是三顆會發光的小球。 */
function glowalgae(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  const stalk = (pts: [number, number][], r: number): THREE.Vector3 => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)))
    parts.push(paint(new THREE.TubeGeometry(curve, 10, r, 6), 0x1f9a86))
    return curve.getPoint(1)
  }
  const tips = [
    stalk(
      [
        [0, -0.5],
        [0.08, -0.15],
        [-0.04, 0.2],
        [0.06, 0.45],
      ],
      0.045,
    ),
    stalk(
      [
        [0.06, -0.15],
        [0.22, 0],
        [0.3, 0.18],
      ],
      0.035,
    ),
    stalk(
      [
        [-0.02, 0.05],
        [-0.2, 0.14],
        [-0.3, 0.3],
      ],
      0.035,
    ),
  ]
  tips.forEach((p, i) => {
    const g = new THREE.IcosahedronGeometry(i === 0 ? 0.13 : 0.1, 2)
    g.translate(p.x, p.y, p.z)
    parts.push(paint(g, (y) => (y > p.y + 0.03 ? 0xd8fff4 : 0x5effd0)))
  })
  return parts
}

/** 氣泡：中間透明、邊緣一圈亮，左上角一個小反光，像漫畫裡畫的泡泡。 */
function bubbleTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 14, 32, 32, 30)
    g.addColorStop(0, 'rgba(190,240,255,0.12)')
    g.addColorStop(0.75, 'rgba(200,245,255,0.35)')
    g.addColorStop(0.92, 'rgba(255,255,255,0.95)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(32, 32, 31, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(26,74,102,0.8)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(32, 32, 29, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,0.95)'
    ctx.beginPath()
    ctx.ellipse(22, 21, 7, 4.5, -0.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(31, 15, 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 氣泡串：大中小三顆斜斜往上。 */
function bubbleGeometry(): THREE.BufferGeometry {
  const parts = [
    [0, -0.25, 0.3],
    [0.22, 0.12, 0.21],
    [0.06, 0.42, 0.14],
  ].map(([x, y, r]) => {
    const g = new THREE.PlaneGeometry(r! * 2, r! * 2)
    g.translate(x!, y!, 0)
    return g
  })
  return mergeGeometries(parts)!
}

/** 氣穴：一顆晃動的大氣泡，旁邊黏著兩顆小的。 */
function airGeometry(): THREE.BufferGeometry {
  const parts = [
    [0, 0, 0.5],
    [-0.42, -0.3, 0.12],
    [0.38, 0.36, 0.09],
  ].map(([x, y, r]) => {
    const g = new THREE.PlaneGeometry(r! * 2, r! * 2)
    g.translate(x!, y!, 0)
    return g
  })
  return mergeGeometries(parts)!
}

type Solid = { body: THREE.InstancedMesh; outline: THREE.InstancedMesh }

/** 海裡的道具：本體輕輕上下漂、左右擺，身後一圈光暈，遠遠就看得到。 */
export class ItemView {
  private readonly solids = new Map<ItemKind, Solid>()
  private readonly bubbles: THREE.InstancedMesh
  private readonly airs: THREE.InstancedMesh
  private readonly halos: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly e = new THREE.Euler()
  private readonly col = new THREE.Color()

  constructor(private readonly scene: THREE.Scene) {
    const build: Record<Exclude<ItemKind, 'bubbles' | 'air'>, () => THREE.BufferGeometry[]> = {
      nutrient,
      shell,
      glowalgae,
    }
    for (const [kind, make] of Object.entries(build) as [
      ItemKind,
      () => THREE.BufferGeometry[],
    ][]) {
      const parts = make()
      const geo = mergeGeometries(parts)!
      const hullGeo = mergeGeometries(parts.map(hull))!
      for (const p of parts) p.dispose()
      const look = LOOK[kind]
      const body = new THREE.InstancedMesh(
        geo,
        new THREE.MeshToonMaterial({
          vertexColors: true,
          gradientMap: toonGradient(),
          emissive: new THREE.Color(look.halo).multiplyScalar(look.glow),
        }),
        CAP,
      )
      const outline = new THREE.InstancedMesh(
        hullGeo,
        new THREE.MeshBasicMaterial({ color: look.outline, side: THREE.BackSide }),
        CAP,
      )
      for (const mesh of [body, outline]) {
        mesh.frustumCulled = false
        mesh.count = 0
        scene.add(mesh)
      }
      this.solids.set(kind, { body, outline })
    }
    this.bubbles = new THREE.InstancedMesh(
      bubbleGeometry(),
      new THREE.MeshBasicMaterial({
        map: bubbleTexture(),
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
      CAP,
    )
    this.airs = new THREE.InstancedMesh(
      airGeometry(),
      new THREE.MeshBasicMaterial({
        map: bubbleTexture(),
        color: 0xd6f4ff,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
      CAP,
    )
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: haloTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      CAP * 4,
    )
    for (const mesh of [this.bubbles, this.airs, this.halos]) {
      mesh.frustumCulled = false
      mesh.count = 0
      scene.add(mesh)
    }
  }

  /** scale 是畫面大小的倍率：玩家長大、鏡頭拉遠時道具也跟著畫大一點，才看得到。 */
  update(items: readonly Item[], time: number, scale: number): void {
    const counts = new Map<ItemKind, number>()
    let haloN = 0
    for (const it of items) {
      if (!it.alive) continue
      const n = counts.get(it.kind) ?? 0
      if (n >= CAP) continue
      counts.set(it.kind, n + 1)
      const shellLike = it.kind === 'shell'
      const bob = shellLike ? 0 : Math.sin(time * 1.6 + it.id) * 0.15 * scale
      const y = it.y + bob
      if (it.kind === 'bubbles') {
        // 泡泡永遠正對鏡頭，只是一直往上晃
        const wob = Math.sin(time * 2.4 + it.id) * 0.06 * scale
        this.m.makeScale(scale, scale, 1).setPosition(it.x + wob, y, 0)
        this.bubbles.setMatrixAt(n, this.m)
      } else if (it.kind === 'air') {
        // 一團空氣：被水壓得一下扁一下圓，慢慢晃
        const squash = Math.sin(time * 2.1 + it.id) * 0.1
        this.m.makeScale(scale * (1 + squash), scale * (1 - squash), 1).setPosition(it.x, y, 0)
        this.airs.setMatrixAt(n, this.m)
      } else {
        // 正面大致朝著鏡頭，左右輕輕擺，看得出是立體的但剪影不會變
        const sway = shellLike ? 0.25 : Math.sin(time * 0.9 + it.id) * 0.5
        const roll = it.kind === 'glowalgae' ? Math.sin(time * 1.3 + it.id) * 0.15 : 0
        const spin = it.kind === 'nutrient' ? time * 0.8 + it.id : 0
        this.q.setFromEuler(this.e.set(0, sway, roll + spin))
        this.m.compose(this.v.set(it.x, y, 0), this.q, this.s.setScalar(scale))
        const solid = this.solids.get(it.kind)!
        solid.body.setMatrixAt(n, this.m)
        solid.outline.setMatrixAt(n, this.m)
      }
      const pulse = 0.8 + 0.2 * Math.sin(time * 3 + it.id * 1.3)
      const r = 1.9 * scale * pulse
      this.m.makeScale(r, r, 1).setPosition(it.x, y, -0.3)
      this.halos.setMatrixAt(haloN, this.m)
      this.halos.setColorAt(haloN, this.col.setHex(LOOK[it.kind].halo).multiplyScalar(0.5))
      haloN++
    }
    for (const [kind, solid] of this.solids) {
      solid.body.count = solid.outline.count = counts.get(kind) ?? 0
      solid.body.instanceMatrix.needsUpdate = true
      solid.outline.instanceMatrix.needsUpdate = true
    }
    this.bubbles.count = counts.get('bubbles') ?? 0
    this.bubbles.instanceMatrix.needsUpdate = true
    this.airs.count = counts.get('air') ?? 0
    this.airs.instanceMatrix.needsUpdate = true
    this.halos.count = haloN
    this.halos.instanceMatrix.needsUpdate = true
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true
  }

  /** 道具的代表色（撿到時的光圈）。 */
  static color(kind: ItemKind): number {
    return LOOK[kind].halo
  }

  dispose(): void {
    const meshes = [this.bubbles, this.airs, this.halos]
    for (const s of this.solids.values()) meshes.push(s.body, s.outline)
    for (const mesh of meshes) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      const mat = mesh.material as THREE.MeshBasicMaterial
      mat.map?.dispose()
      mat.dispose()
    }
  }
}
