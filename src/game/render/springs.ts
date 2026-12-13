import * as THREE from 'three'
import { springsIn, type Spring } from '../sim/oxygen'
import { haloTexture } from './style'

/**
 * 洞窟裡的湧流口：岩縫裡湧進新鮮的海水，冒出一串往上飄的氣泡，周圍一圈淡藍色的光。
 * 氣泡用一組循環的點：每顆從縫口出發，邊晃邊往上，飄到頂就回到縫口重來。
 */

const BUBBLES = 28
const RISE = 4.5
const RANGE = 90

interface Built {
  spring: Spring
  points: THREE.Points
  glow: THREE.Sprite
  pos: Float32Array
}

export class Springs {
  private readonly built = new Map<number, Built>()
  private time = 0
  private readonly bubbleMat = new THREE.PointsMaterial({
    map: haloTexture(),
    color: 0xd8f4ff,
    size: 0.32,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  private readonly glowMat = new THREE.SpriteMaterial({
    map: haloTexture(),
    color: 0x7ad8ff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  constructor(private readonly scene: THREE.Scene) {}

  reset(): void {
    for (const b of this.built.values()) this.drop(b)
    this.built.clear()
  }

  private drop(b: Built): void {
    this.scene.remove(b.points, b.glow)
    b.points.geometry.dispose()
    b.glow.material.dispose()
  }

  update(focusX: number, dt: number): void {
    const near = springsIn(focusX - RANGE, focusX + RANGE)
    const keep = new Set(near.map((s) => s.id))
    for (const [k, b] of this.built) {
      if (keep.has(k)) continue
      this.drop(b)
      this.built.delete(k)
    }
    for (const s of near) if (!this.built.has(s.id)) this.build(s)
    this.time += dt
    for (const b of this.built.values()) {
      const { x, y } = b.spring
      for (let i = 0; i < BUBBLES; i++) {
        // 每顆的相位不同，往上越飄越快、越晃越大
        const t = (this.time * 0.35 + i / BUBBLES + Math.sin(i * 12.9) * 0.1) % 1
        const sway = Math.sin(this.time * 3 + i * 1.7) * 0.25 * t
        b.pos[i * 3] = x + Math.sin(i * 7.3) * 0.35 + sway
        b.pos[i * 3 + 1] = y + t * t * RISE
        b.pos[i * 3 + 2] = Math.cos(i * 5.1) * 0.4
      }
      b.points.geometry.getAttribute('position').needsUpdate = true
      b.glow.material.opacity = 0.4 + Math.sin(this.time * 2 + x) * 0.12
    }
  }

  private build(s: Spring): void {
    const pos = new Float32Array(BUBBLES * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const points = new THREE.Points(geo, this.bubbleMat)
    points.frustumCulled = false
    const glow = new THREE.Sprite(this.glowMat.clone())
    glow.position.set(s.x, s.y + 0.6, -0.5)
    glow.scale.setScalar(4)
    this.scene.add(points, glow)
    this.built.set(s.id, { spring: s, points, glow, pos })
  }

  dispose(): void {
    this.reset()
    this.bubbleMat.dispose()
    this.glowMat.dispose()
  }
}
