import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import { clamsIn, type Clam } from '../sim/clams'
import { lerp } from '../sim/math'
import { seabedY } from '../sim/terrain'
import { haloTexture, softGradient } from './style'

/**
 * 海底的巨蚌。參考巨硨磲：殼上有幾道粗的放射肋，開口那一圈是大波浪；
 * 側面看過去，鉸合在左邊，上殼往上掀開，露出鮮豔的外套膜和一顆發光的珍珠。
 * 關著的時候殼縫透出一點呼吸的光，讓玩家注意到它。
 */

/** 殼的半寬、半高（單殼）、半深（公尺，再乘上每顆的大小）。 */
const SX = 0.8
const SY = 0.32
const SZ = 0.55
/** 放射肋的數目。 */
const RIBS = 6
/** 巨蚌在遊玩平面後面一點，魚游過去時在殼的前面。 */
const CLAM_Z = -0.6
/** 多遠以內才建出來。 */
const RANGE = 140
/** 掀開的角度（弧度）；平常就微張，露出外套膜。 */
const OPEN_ANGLE = 0.95
const AJAR = 0.16

const SHELLS = [0xf0e6d0, 0xe6dcea, 0xdfe8dc, 0xf2dcc6] as const
const MANTLES = [0x2a7cff, 0x18c8b8, 0x8a4cff, 0x30d070] as const

/**
 * 一片殼：半個橢球，加上放射肋；開口那一圈上下起伏成波浪，兩片殼的波浪剛好咬合。
 * 鉸合在 x = 0，殼往 +x 長出去，所以繞 z 軸轉就是開合。
 */
function valveGeometry(top: boolean): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i)
    let y = p.getY(i)
    let z = p.getZ(i)
    const a = Math.atan2(z, x)
    // 放射肋：越靠近開口越明顯
    const rim = 1 - Math.abs(y)
    const rib = 1 + 0.09 * Math.abs(Math.cos(a * RIBS)) * rim
    x *= rib
    z *= rib
    // 開口那一圈的波浪：兩片殼在開口處一起起伏，剛好咬在一起
    y += Math.cos(a * RIBS) * 0.22 * rim ** 3
    p.setXYZ(i, (x + 1) * SX, y * SY, z * SZ)
    // 肋的溝比較暗、肋上比較亮；靠開口那一圈帶一點粉紫，像真的硨磲殼緣
    const k = 0.62 + 0.38 * Math.abs(Math.cos(a * RIBS)) ** 0.6
    const edge = rim ** 4
    colors.set([k * (1 - edge * 0.1), k * (1 - edge * 0.25), k * (1 + edge * 0.05)], i * 3)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

interface Built {
  group: THREE.Group
  lid: THREE.Group
  pearl: THREE.Mesh
  glow: THREE.Sprite
  open: number
  phase: number
}

export class Clams {
  private readonly built = new Map<number, Built>()
  /** 這一局撞開過的巨蚌。 */
  taken: ReadonlySet<number> = new Set()
  /** 撞開了、珍珠還沒拿的巨蚌。 */
  opened: ReadonlyMap<number, number> = new Map()
  private time = 0
  private readonly topGeo = valveGeometry(true)
  private readonly bottomGeo = valveGeometry(false)
  private readonly mantleGeo = (() => {
    // 外套膜：塞在兩片殼之間，比殼稍微大一點，殼微張時從波浪狀的縫裡鼓出來
    const g = new THREE.SphereGeometry(1, 32, 8)
    g.scale(SX * 0.98, SY * 0.42, SZ * 0.96)
    g.translate(SX, 0.02, 0)
    return g
  })()
  private readonly pearlGeo = new THREE.SphereGeometry(0.13, 16, 12)
  private readonly shellMats = SHELLS.map(
    (c) =>
      new THREE.MeshToonMaterial({
        color: c,
        gradientMap: softGradient(),
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
  )
  private readonly mantleMats = MANTLES.map(
    (c) =>
      new THREE.MeshToonMaterial({
        color: c,
        gradientMap: softGradient(),
        emissive: new THREE.Color(c).multiplyScalar(0.35),
      }),
  )
  private readonly pearlMat = new THREE.MeshToonMaterial({
    color: 0xfff8f0,
    gradientMap: softGradient(),
    emissive: new THREE.Color(0x6a6070),
  })
  private readonly glowMat = new THREE.SpriteMaterial({
    map: haloTexture(),
    color: 0xf0e8ff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  constructor(private readonly scene: THREE.Scene) {}

  reset(): void {
    for (const b of this.built.values()) this.drop(b)
    this.built.clear()
  }

  private drop(b: Built): void {
    this.scene.remove(b.group)
    b.glow.material.dispose()
  }

  update(focusX: number, dt: number): void {
    const near = clamsIn(focusX - RANGE, focusX + RANGE)
    const keep = new Set(near.map((c) => c.id))
    for (const [k, b] of this.built) {
      if (keep.has(k)) continue
      this.drop(b)
      this.built.delete(k)
    }
    for (const c of near) if (!this.built.has(c.id)) this.build(c)
    this.time += dt
    for (const [k, b] of this.built) {
      const taken = this.taken.has(k)
      const want = taken || this.opened.has(k) ? 1 : 0
      // 撞開的時候啪一下打開，露出裡面的珍珠
      b.open += (want - b.open) * Math.min(1, dt * 8)
      b.lid.rotation.z = lerp(AJAR, OPEN_ANGLE, b.open)
      // 珍珠拿走了才消失；關著時殼縫透出呼吸的光，打開了珍珠整顆亮起來
      b.pearl.visible = !taken
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.8 + b.phase)
      b.glow.material.opacity = taken ? 0 : want ? 0.6 + pulse * 0.4 : 0.25 + pulse * 0.35
    }
  }

  private build(c: Clam): void {
    const size = 0.7 + c.look * 0.35
    const kind = Math.floor(c.look * 97) % 4
    const shellMat = this.shellMats[kind]!
    const group = new THREE.Group()
    const bottom = new THREE.Mesh(this.bottomGeo, shellMat)
    const mantle = new THREE.Mesh(this.mantleGeo, this.mantleMats[(kind + 1) % 4]!)
    const pearl = new THREE.Mesh(this.pearlGeo, this.pearlMat)
    pearl.position.set(SX * 1.1, SY * 0.25, 0.1)
    const lid = new THREE.Group()
    lid.add(new THREE.Mesh(this.topGeo, shellMat))
    const glow = new THREE.Sprite(this.glowMat.clone())
    glow.position.set(SX, 0.05, 0.3)
    glow.scale.setScalar(1.6)
    group.add(bottom, mantle, pearl, lid, glow)
    for (const m of [bottom, mantle, lid.children[0]!]) m.layers.enable(SOLID_LAYER)
    // 鉸合在左右其中一邊，殼的中心對準撞擊點
    const flip = c.look > 0.5 ? -1 : 1
    group.scale.set(size * flip, size, size)
    group.position.set(c.x - SX * size * flip, c.y + SY * size * 0.6, CLAM_Z)
    const slope = c.slope ?? (seabedY(c.x + 1) - seabedY(c.x - 1)) / 2
    group.rotation.z = Math.atan(slope) * flip
    this.scene.add(group)
    this.built.set(c.id, {
      group,
      lid,
      pearl,
      glow,
      open: this.taken.has(c.id) ? 1 : 0,
      phase: c.look * 6.28,
    })
  }

  dispose(): void {
    this.reset()
    this.topGeo.dispose()
    this.bottomGeo.dispose()
    this.mantleGeo.dispose()
    this.pearlGeo.dispose()
    for (const m of [...this.shellMats, ...this.mantleMats, this.pearlMat, this.glowMat])
      m.dispose()
  }
}
