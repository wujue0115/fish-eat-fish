import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Vital, VitalKind } from '../sim/vitals'
import { haloTexture, toonGradient } from './style'

/**
 * 永久道具的造型。和一般道具一樣講究剪影：
 * - 赤心珊瑚：一顆大大的心長在一叢紅珊瑚上，一看就知道和「血」有關，還會像心跳一樣一縮一放；
 * - 海流結晶：一根高高的青色水晶，旁邊兩根小的，外面繞著一圈會轉的水流。
 * 兩種都比一般道具大、光暈也大，罕見的東西要遠遠就看得出來不一樣。
 */

const OUTLINE = 0.05

function paint(g: THREE.BufferGeometry, hex: number | ((y: number) => number)) {
  const ng = g.index ? g.toNonIndexed() : g
  if (ng !== g) g.dispose()
  ng.deleteAttribute('uv')
  const pos = ng.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    c.setHex(typeof hex === 'number' ? hex : hex(pos.getY(i)))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return ng
}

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

/** 心形：兩個圓弧加一個尖，擠出厚度、邊緣倒圓角。 */
function heartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(0, -0.5)
  s.bezierCurveTo(-0.15, -0.32, -0.55, -0.12, -0.55, 0.16)
  s.bezierCurveTo(-0.55, 0.42, -0.3, 0.55, -0.14, 0.48)
  s.bezierCurveTo(-0.06, 0.45, -0.02, 0.4, 0, 0.34)
  s.bezierCurveTo(0.02, 0.4, 0.06, 0.45, 0.14, 0.48)
  s.bezierCurveTo(0.3, 0.55, 0.55, 0.42, 0.55, 0.16)
  s.bezierCurveTo(0.55, -0.12, 0.15, -0.32, 0, -0.5)
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSize: 0.1,
    bevelThickness: 0.12,
    bevelSegments: 4,
    curveSegments: 16,
  })
  g.translate(0, 0, -0.06)
  g.computeVertexNormals()
  return g
}

/** 赤心珊瑚：底下一叢分岔的紅珊瑚，上面托著一顆心。 */
function heartParts(): { solid: THREE.BufferGeometry[]; beat: THREE.BufferGeometry[] } {
  const coral: THREE.BufferGeometry[] = []
  const branch = (pts: [number, number][], r: number): void => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)))
    coral.push(paint(new THREE.TubeGeometry(curve, 10, r, 7), 0xc8303e))
    const tip = curve.getPoint(1)
    const knob = new THREE.IcosahedronGeometry(r * 1.3, 1)
    knob.translate(tip.x, tip.y, tip.z)
    coral.push(paint(knob, 0xff7a84))
  }
  branch(
    [
      [0, 0],
      [0.02, 0.3],
      [0, 0.55],
    ],
    0.08,
  )
  branch(
    [
      [0.01, 0.15],
      [0.22, 0.28],
      [0.36, 0.5],
    ],
    0.055,
  )
  branch(
    [
      [0.01, 0.2],
      [-0.2, 0.3],
      [-0.34, 0.46],
    ],
    0.055,
  )
  branch(
    [
      [0.18, 0.25],
      [0.32, 0.26],
      [0.44, 0.34],
    ],
    0.04,
  )
  const heart = heartGeometry()
  heart.scale(0.75, 0.75, 0.75)
  heart.translate(0, 1.05, 0)
  // 心：上半亮紅、下半深紅，左上一塊亮面
  const shine = new THREE.IcosahedronGeometry(0.08, 1)
  shine.scale(1.3, 0.8, 0.5)
  shine.translate(-0.2, 1.3, 0.2)
  return {
    solid: coral,
    beat: [paint(heart, (y) => (y > 1.15 ? 0xff5a6a : 0xe02a44)), paint(shine, 0xffd0d6)],
  }
}

/** 海流結晶：一根主水晶兩根小水晶，上半段透著白光。 */
function currentParts(): { solid: THREE.BufferGeometry[]; ring: THREE.BufferGeometry } {
  const solid: THREE.BufferGeometry[] = []
  const crystal = (x: number, h: number, r: number, tilt: number): void => {
    const g = new THREE.CylinderGeometry(0, r, h * 0.35, 6)
    g.translate(0, h * 0.825, 0)
    const body = new THREE.CylinderGeometry(r, r * 0.85, h * 0.65, 6)
    body.translate(0, h * 0.325, 0)
    const m = mergeGeometries([g.toNonIndexed(), body.toNonIndexed()])!
    g.dispose()
    body.dispose()
    m.rotateZ(tilt)
    m.translate(x, 0, 0)
    m.computeVertexNormals()
    solid.push(paint(m, (y) => (y > h * 0.55 ? 0xd8fbff : 0x3fd4ee)))
  }
  crystal(0, 1.5, 0.22, 0)
  crystal(0.26, 0.8, 0.13, -0.45)
  crystal(-0.24, 0.65, 0.11, 0.5)
  // 底座的岩塊
  const rock = new THREE.DodecahedronGeometry(0.3, 0)
  rock.scale(1.4, 0.5, 0.9)
  solid.push(paint(rock, 0x2a3a4a))
  // 一圈斜斜的水流：細細的環，一段亮一段暗
  const ring = new THREE.TorusGeometry(0.62, 0.035, 6, 40, Math.PI * 1.6)
  ring.rotateX(Math.PI / 2 - 0.35)
  ring.translate(0, 0.8, 0)
  return { solid, ring: paint(ring, 0xbff8ff) }
}

interface Template {
  body: THREE.BufferGeometry
  outline: THREE.BufferGeometry
  /** 會動的部分：心（一縮一放）或水流環（一直轉）。 */
  moving: THREE.BufferGeometry
  movingOutline: THREE.BufferGeometry | null
  halo: number
  glow: number
}

function template(kind: VitalKind): Template {
  if (kind === 'heart') {
    const { solid, beat } = heartParts()
    const t = {
      body: mergeGeometries(solid)!,
      outline: mergeGeometries(solid.map(hull))!,
      moving: mergeGeometries(beat)!,
      // 亮面不描邊，不然看起來像一隻眼睛
      movingOutline: hull(beat[0]!),
      halo: 0xff4a64,
      glow: 0x5a0a14,
    }
    for (const g of [...solid, ...beat]) g.dispose()
    return t
  }
  const { solid, ring } = currentParts()
  const t = {
    body: mergeGeometries(solid)!,
    // 水晶的稜角描邊會變成一條條黑縫，只描底下的岩塊
    outline: hull(solid[solid.length - 1]!),
    moving: ring,
    movingOutline: null,
    halo: 0x4ae8ff,
    glow: 0x0a4a5a,
  }
  for (const g of solid) g.dispose()
  return t
}

interface Shown {
  group: THREE.Group
  moving: THREE.Group
  kind: VitalKind
}

/** 海裡的永久道具：每個都是一小組網格，畫面附近最多也只有一兩個。 */
export class VitalView {
  private readonly templates: Record<VitalKind, Template>
  private readonly mats: Record<VitalKind, THREE.MeshToonMaterial>
  private readonly outlineMat = new THREE.MeshBasicMaterial({
    color: 0x1a0c10,
    side: THREE.BackSide,
  })
  private readonly haloTex = haloTexture()
  private readonly shown = new Map<number, Shown>()

  constructor(private readonly scene: THREE.Scene) {
    this.templates = { heart: template('heart'), current: template('current') }
    const mat = (kind: VitalKind) =>
      new THREE.MeshToonMaterial({
        vertexColors: true,
        gradientMap: toonGradient(),
        emissive: new THREE.Color(this.templates[kind].glow),
      })
    this.mats = { heart: mat('heart'), current: mat('current') }
  }

  private build(v: Vital): Shown {
    const t = this.templates[v.kind]
    const mat = this.mats[v.kind]
    const group = new THREE.Group()
    group.add(new THREE.Mesh(t.body, mat), new THREE.Mesh(t.outline, this.outlineMat))
    const moving = new THREE.Group()
    moving.add(new THREE.Mesh(t.moving, mat))
    if (t.movingOutline) moving.add(new THREE.Mesh(t.movingOutline, this.outlineMat))
    if (v.kind === 'heart') moving.position.set(0, 1.05, 0)
    // 心的網格原本就擺在 y = 1.05，移到原點才能以中心縮放
    if (v.kind === 'heart') for (const c of moving.children) c.position.y = -1.05
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.haloTex,
        color: t.halo,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    )
    halo.name = 'halo'
    halo.position.set(0, 0.9, -0.6)
    group.add(moving, halo)
    this.scene.add(group)
    return { group, moving, kind: v.kind }
  }

  update(vitals: readonly Vital[], taken: ReadonlySet<number>, time: number, scale: number): void {
    const keep = new Set<number>()
    for (const v of vitals) {
      if (taken.has(v.id)) continue
      keep.add(v.id)
      let s = this.shown.get(v.id)
      if (!s) {
        s = this.build(v)
        this.shown.set(v.id, s)
      }
      const bob = Math.sin(time * 1.2 + v.id) * 0.08
      s.group.position.set(v.x, v.y - 0.9 + bob, -0.6)
      s.group.scale.setScalar(scale)
      s.group.rotation.y = Math.sin(time * 0.7 + v.id) * 0.35
      if (s.kind === 'heart') {
        // 心跳：快快縮兩下，停一下
        const t = (time * 1.1 + v.id * 0.1) % 1
        const beat =
          1 +
          0.12 * Math.exp(-((t - 0.1) ** 2) / 0.002) +
          0.08 * Math.exp(-((t - 0.3) ** 2) / 0.002)
        s.moving.scale.setScalar(beat)
      } else s.moving.rotation.y = time * 1.8
      const halo = s.group.getObjectByName('halo') as THREE.Mesh
      const pulse = 0.8 + 0.2 * Math.sin(time * 2.4 + v.id)
      halo.scale.setScalar(5 * pulse)
      ;(halo.material as THREE.MeshBasicMaterial).opacity = 0.75 * pulse
    }
    for (const [id, s] of this.shown) {
      if (keep.has(id)) continue
      this.disposeShown(s)
      this.shown.delete(id)
    }
  }

  private disposeShown(s: Shown): void {
    this.scene.remove(s.group)
    const halo = s.group.getObjectByName('halo') as THREE.Mesh
    halo.geometry.dispose()
    ;(halo.material as THREE.Material).dispose()
  }

  /** 換了地圖：位置都變了，全部丟掉重建。 */
  reset(): void {
    for (const s of this.shown.values()) this.disposeShown(s)
    this.shown.clear()
  }

  dispose(): void {
    this.reset()
    for (const t of Object.values(this.templates)) {
      t.body.dispose()
      t.outline.dispose()
      t.moving.dispose()
      t.movingOutline?.dispose()
    }
    for (const m of Object.values(this.mats)) m.dispose()
    this.outlineMat.dispose()
    this.haloTex.dispose()
  }
}
