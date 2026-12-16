import { grounded, floatingScale } from './ground'
import * as THREE from 'three'
import { ITEM_KINDS, type Item, type ItemKind } from '../sim/items'
import { haloTexture } from './style'

const CAP = 24
const COLORS: Record<ItemKind, number> = {
  nutrient: 0xcaff52,
  shell: 0xffaa79,
  glowalgae: 0x39ffd0,
  bubbles: 0xffca39,
  air: 0x65dcff,
}

// 在 128 × 128 的座標中繪製，保留透明邊界供縮小取樣。
function itemTexture(kind: ItemKind) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  c.scale(2, 2)
  c.lineJoin = c.lineCap = 'round'
  function gradient(top: number, bottom: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, top, 0, bottom)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  function shape(path: string, fill: string | CanvasGradient, edge?: string, width = 4) {
    const p = new Path2D(path)
    c.fillStyle = fill
    c.fill(p)
    if (edge) {
      c.strokeStyle = edge
      c.lineWidth = width
      c.stroke(p)
    }
  }
  function dot(x: number, y: number, r: number, color: string) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  function pearl(x: number, y: number, r: number, bubble = false) {
    c.save()
    c.translate(x, y)
    c.scale(r / 40, r / 40)
    const g = c.createRadialGradient(-8, -9, 4, 0, 0, 40)
    const colors = bubble
      ? ['#65cfff30', '#477fe680', '#77efffdd', '#f5ffff']
      : ['#ffffa2', '#dfff40', '#88d828', '#42b853']
    colors.forEach((color, i) => g.addColorStop([0, 0.64, 0.91, 1][i]!, color))
    c.beginPath()
    c.arc(0, 0, 40, 0, Math.PI * 2)
    c.fillStyle = g
    c.fill()
    c.strokeStyle = bubble ? '#12486c' : '#28562f'
    c.lineWidth = 4
    c.stroke()
    shape('M-29 -12 Q-24 -29 -7 -30 Q1 -29 -6 -23 Q-18 -19 -22 -10 Q-29 -5 -29 -12', '#fff')
    dot(4, -28, 3, 'white')
    shape('M-8 32 Q17 39 30 12 Q14 30 -8 32', bubble ? '#e2dcff' : '#fffb95')
    c.restore()
  }
  switch (kind) {
    case 'shell':
      shape('M35 96 L93 96 L89 111 Q64 105 39 111 Z', '#ff9976', '#78394b')
      // 每瓣共用同一個扇心，先描整圈外緣，再疊上有明暗的殼肋。
      for (const border of [true, false]) {
        for (let i = -3; i <= 3; i++) {
          c.save()
          c.translate(64, 102)
          c.rotate(i * 0.272)
          c.scale(1, 1 - i * i * 0.041)
          const rib = 'M0 0 Q-11 -38 -12 -70 C-14 -93 14 -93 12 -70 Q11 -38 0 0'
          shape(
            rib,
            gradient(-88, 0, '#fff9d6', '#ffbb86', '#f77773', '#b74363'),
            border ? '#713345' : '#cc5860',
            border ? 7 : 1.6,
          )
          if (!border) shape('M-7 -70 Q-7 -83 3 -81 Q-3 -76 -3 -63 L-2 -31 Z', '#fff6cf')
          c.restore()
        }
      }
      break
    case 'nutrient':
      pearl(64, 67, 39)
      pearl(26, 34, 15)
      pearl(99, 28, 11)
      pearl(103, 94, 13)
      dot(28, 102, 5, '#faff91')
      break
    case 'glowalgae':
      for (const [x, y, angle, length] of [
        [55, 107, -0.89, 0.68],
        [55, 108, 0.88, 0.78],
        [54, 112, 0.06, 1],
      ] as const) {
        c.save()
        c.translate(x, y)
        c.rotate(angle)
        c.scale(1, length)
        shape(
          'M0 0 C16 -36 -36 -50 5 -97 C-1 -66 43 -48 0 0',
          gradient(-97, 0, '#faffb3', '#45ffbb', '#00b99d', '#176a86'),
          '#074459',
          5,
        )
        shape('M0 -6 C15 -43 -9 -47 1 -80 C-3 -48 23 -42 0 -6', '#caffcd')
        c.restore()
      }
      dot(89, 28, 6, '#edffac')
      dot(29, 41, 4, '#9affe2')
      break
    case 'bubbles':
      // 沿用存檔中的 bubbles 代號。兩道金色箭紋代表加速。
      shape('M10 49 L38 46 L44 53 Z M4 66 L47 60 L47 70 Z M13 83 L42 76 L36 84 Z', '#fffab7')
      for (const x of [31, 72]) {
        c.save()
        c.translate(x, 64)
        shape(
          'M0 -36 Q-3 -42 5 -40 L18 -37 Q22 -36 25 -33 L48 -4 Q51 0 48 4 L17 35 L-4 40 Q-10 41 -6 35 L18 0 Z',
          gradient(-40, 40, '#fffde0', '#ffdf41', '#ff8f18'),
          '#693614',
          5,
        )
        shape('M5 -34 L17 -31 L41 -2 L30 -6 Z', '#fffce1')
        c.restore()
      }
      break
    case 'air':
      pearl(47, 85, 29, true)
      pearl(84, 45, 22, true)
      pearl(47, 21, 11, true)
      break
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class ItemView {
  private readonly sprites = new Map<ItemKind, THREE.InstancedMesh>()
  private readonly halos: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly col = new THREE.Color()
  private readonly scale = new THREE.Vector3()

  constructor(private readonly scene: THREE.Scene) {
    const batch = (map: THREE.Texture, capacity: number, halo = false) => {
      const mesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          depthWrite: false,
          fog: false,
          blending: halo ? THREE.AdditiveBlending : THREE.NormalBlending,
        }),
        capacity,
      )
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.renderOrder = halo ? -1 : 0
      scene.add(mesh)
      return mesh
    }
    this.halos = batch(haloTexture(), CAP * ITEM_KINDS.length, true)
    for (const kind of ITEM_KINDS) this.sprites.set(kind, batch(itemTexture(kind), CAP))
  }

  update(items: readonly Item[], time: number, requestedScale: number): void {
    for (const mesh of this.sprites.values()) mesh.count = 0
    this.halos.count = 0
    for (const it of items) {
      if (!it.alive) continue
      const mesh = this.sprites.get(it.kind)!
      if (mesh.count >= CAP) continue
      const wave = Math.sin(time * 1.6 + it.id)
      const shell = it.kind === 'shell'
      const site = shell ? grounded(it, 0.3, 0.65, 1.15, 0.7) : null
      const scale = site ? Math.min(requestedScale, site.max) : floatingScale(it, requestedScale)
      const y = site
        ? it.y - 0.3 + site.lift + 0.55 * scale * Math.hypot(1, site.slope)
        : it.y + wave * 0.1 * scale
      const size = 1.45 * scale
      const squash = it.kind === 'air' ? wave * 0.06 : 0
      const roll = site
        ? Math.atan(site.slope)
        : Math.sin(time + it.id) * (it.kind === 'glowalgae' ? 0.18 : 0.09)
      this.m
        .makeRotationZ(roll)
        .scale(this.scale.set(size * (1 + squash), size * (1 - squash), 1))
        .setPosition(it.x, y, 0)
      mesh.setMatrixAt(mesh.count++, this.m)
      const r = (2.3 + wave * 0.15) * scale
      this.m.makeScale(r, r, 1).setPosition(it.x, y, -0.3)
      this.halos.setMatrixAt(this.halos.count, this.m)
      this.halos.setColorAt(
        this.halos.count++,
        this.col.setHex(COLORS[it.kind]).multiplyScalar(0.32),
      )
    }
    for (const mesh of this.sprites.values()) mesh.instanceMatrix.needsUpdate = true
    this.halos.instanceMatrix.needsUpdate = true
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true
  }

  static color(kind: ItemKind): number {
    return COLORS[kind]
  }

  dispose(): void {
    for (const mesh of [this.halos, ...this.sprites.values()]) {
      this.scene.remove(mesh)
      mesh.dispose()
      mesh.geometry.dispose()
      const mat = mesh.material as THREE.MeshBasicMaterial
      mat.map?.dispose()
      mat.dispose()
    }
  }
}
