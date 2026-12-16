import { grounded } from './ground'
import * as THREE from 'three'
import type { Vital, VitalKind } from '../sim/vitals'
import { haloTexture } from './style'

// 珊瑚和紅心分開畫，心跳時底座不跟著縮放。
function artwork(part: 'coral' | 'heart' | 'current') {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  c.scale(2, 2)
  c.lineJoin = c.lineCap = 'round'
  function fill(
    d: string,
    color: string | CanvasGradient,
    edge?: string | CanvasGradient,
    width = 4,
  ) {
    const p = new Path2D(d)
    c.fillStyle = color
    c.fill(p)
    if (edge) {
      c.strokeStyle = edge
      c.lineWidth = width
      c.stroke(p)
    }
  }
  function shade(...colors: string[]) {
    const g = c.createLinearGradient(0, 12, 0, 115)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const gold = shade('#fffbd6', '#ffde72', '#ff9b3c')
  if (part === 'coral') {
    const branches = new Path2D(
      'M64 114 Q64 95 40 89 Q16 84 17 56 M25 80 Q35 78 31 65 M18 68 L9 61 M64 114 Q64 95 88 89 Q112 84 111 56 M103 80 Q93 78 97 65 M110 68 L119 61',
    )
    for (const [width, color] of [
      [14, '#621736'],
      [9, shade('#fff6b5', '#ff9263', '#e82d62')],
    ] as const) {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke(branches)
    }
    fill('M64 90 L76 104 L64 120 L52 104 Z', gold, '#842448', 3)
    fill('M64 98 L69 104 L64 111 L59 104 Z', '#fff6c9')
  } else if (part === 'heart') {
    const gem =
      'M64 112 C52 100 10 76 10 43 C10 12 46 4 64 27 C82 4 118 12 118 43 C118 76 76 100 64 112Z'
    fill(gem, shade('#ff96a3', '#ff274f', '#990d54'), '#661338', 12)
    fill(gem, shade('#ff96a3', '#ff274f', '#990d54'), gold, 6)
    fill('M16 49 L40 66 L64 103 L25 68 Z M112 46 L86 65 L64 103 L100 68 Z', '#c81352')
    fill('M40 66 L86 65 L64 103Z', '#ff4a67')
    fill('M64 34 L82 22 L98 29 L86 44Z', '#ffb3b9')
    fill('M21 43 Q24 20 44 24 Q50 27 42 32 Q32 33 28 44 Q23 49 21 43', '#fff6e7')
    fill('M87 39 Q89 53 101 54 Q89 55 87 69 Q85 55 73 54 Q85 53 87 39', '#fff')
  } else {
    const gem = 'M64 6 L101 45 L91 88 L64 120 L37 88 L27 45Z'
    fill(gem, shade('#ddffff', '#00d9ef', '#3946d9'), '#102c65', 11)
    fill('M27 45 L64 6 L46 48Z', '#eaffff')
    fill('M46 48 L64 6 L81 40Z', '#82fff7')
    fill('M81 40 L64 6 L101 45Z', '#18afea')
    fill('M46 48 L81 40 L78 84 L64 120 L46 87Z', '#1477db')
    fill('M101 45 L78 84 L64 120 L91 88Z', '#4932ae')
    fill('M27 45 L46 87 L64 120 L37 88Z', '#275fde')
    fill('M64 6 L101 45 L91 88 L64 120 L37 88 L27 45Z', 'transparent', gold, 5)
    fill('M77 26 L43 68 L61 68 L51 98 L87 54 L68 54Z', '#fffbb0', '#163990', 3)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, fog: false })
}

// 水流由細到粗，繞過晶石背面時由深度測試遮住。
function currentArc() {
  const points: THREE.Vector3[] = []
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 1.65
    points.push(new THREE.Vector3(0.8 * Math.cos(a), 0, 0.8 * Math.sin(a)))
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.05, 8)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const t = g.getAttribute('uv').getX(i)
    pos.setY(i, pos.getY(i) * (0.15 + 1.25 * t))
  }
  return g
}

interface Shown {
  group: THREE.Group
  moving: THREE.Mesh
  halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  kind: VitalKind
}

export class VitalView {
  private readonly plane = new THREE.PlaneGeometry()
  private readonly arc = currentArc()
  private readonly water = new THREE.MeshBasicMaterial({ color: 0xcaffff, fog: false })
  private readonly art = {
    heart: artwork('heart'),
    coral: artwork('coral'),
    current: artwork('current'),
  }
  private readonly haloTex = haloTexture()
  private readonly shown = new Map<number, Shown>()
  constructor(private readonly scene: THREE.Scene) {}

  private build(v: Vital): Shown {
    const group = new THREE.Group()
    const heart = v.kind === 'heart'
    const base = new THREE.Mesh(this.plane, heart ? this.art.coral : this.art.current)
    base.position.y = 0.82
    base.scale.setScalar(1.65)
    const moving = heart
      ? new THREE.Mesh(this.plane, this.art.heart)
      : new THREE.Mesh(this.arc, this.water)
    moving.position.set(0, heart ? 1.1 : 0.78, heart ? 0.06 : 0)
    if (!heart) moving.rotation.z = 0.35
    const halo = new THREE.Mesh(
      this.plane,
      new THREE.MeshBasicMaterial({
        map: this.haloTex,
        color: heart ? 0xff4a64 : 0x4ae8ff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    )
    halo.position.set(0, 0.9, -0.6)
    group.add(base, moving, halo)
    this.scene.add(group)
    return { group, moving, halo, kind: v.kind }
  }
  update(
    vitals: readonly Vital[],
    taken: ReadonlySet<number>,
    time: number,
    requestedScale: number,
  ): void {
    const keep = new Set<number>()
    for (const v of vitals) {
      if (taken.has(v.id)) continue
      keep.add(v.id)
      let s = this.shown.get(v.id)
      if (!s) {
        s = this.build(v)
        this.shown.set(v.id, s)
      }
      const site = grounded(v, 0.9, 0.9, 1.85, 0.65)
      const scale = Math.min(site.max, requestedScale)
      s.group.position.set(v.x, v.y - 0.9 + site.lift - 0.06 * scale, -0.08)
      s.group.rotation.order = 'ZYX'
      s.group.rotation.z = Math.atan(site.slope)
      s.group.scale.setScalar(scale)
      s.group.rotation.y = Math.sin(time * 0.7 + v.id) * 0.35
      if (s.kind === 'heart') {
        // 心跳：快快縮兩下，停一下
        const t = (time * 1.1 + v.id * 0.1) % 1
        const beat =
          1 +
          0.12 * Math.exp(-((t - 0.1) ** 2) / 0.002) +
          0.08 * Math.exp(-((t - 0.3) ** 2) / 0.002)
        s.moving.scale.setScalar(1.27 * beat)
      } else s.moving.rotation.y = time * 1.8
      const halo = s.halo
      const pulse = 0.8 + 0.2 * Math.sin(time * 2.4 + v.id)
      halo.scale.setScalar(5 * pulse)
      halo.material.opacity = 0.75 * pulse
    }
    for (const [id, s] of this.shown) {
      if (keep.has(id)) continue
      this.disposeShown(s)
      this.shown.delete(id)
    }
  }

  private disposeShown(s: Shown) {
    this.scene.remove(s.group)
    s.halo.material.dispose()
  }
  reset() {
    for (const s of this.shown.values()) this.disposeShown(s)
    this.shown.clear()
  }
  dispose() {
    this.reset()
    this.plane.dispose()
    this.arc.dispose()
    this.water.dispose()
    for (const mat of Object.values(this.art)) {
      mat.map?.dispose()
      mat.dispose()
    }
    this.haloTex.dispose()
  }
}
