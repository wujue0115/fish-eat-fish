import * as THREE from 'three'
import { hash2, smoothstep } from '../sim/math'
import { getMapSeed } from '../sim/terrain'

// One continuous contour. The long trailing filaments flex more than the crown.
function silhouette() {
  const s = new THREE.Shape()
  s.moveTo(1, 0)
  s.bezierCurveTo(0.96, 0.13, 0.8, 0.18, 0.62, 0.16)
  s.bezierCurveTo(0.48, 0.17, 0.29, 0.4, 0.08, 0.36)
  s.bezierCurveTo(0.32, 0.29, 0.27, 0.14, 0.13, 0.11)
  s.bezierCurveTo(-0.22, 0.07, -0.34, 0.26, -0.87, 0.19)
  s.bezierCurveTo(-0.38, 0.2, -0.29, 0.02, -0.05, 0.04)
  s.bezierCurveTo(-0.49, 0, -0.62, 0.13, -1.24, -0.06)
  s.bezierCurveTo(-0.67, 0.05, -0.43, -0.08, -0.09, -0.05)
  s.bezierCurveTo(-0.44, -0.1, -0.53, -0.33, -1.07, -0.21)
  s.bezierCurveTo(-0.56, -0.4, -0.27, -0.09, 0.23, -0.12)
  s.bezierCurveTo(0.16, -0.18, 0, -0.29, -0.26, -0.33)
  s.bezierCurveTo(0.14, -0.33, 0.28, -0.2, 0.52, -0.18)
  s.bezierCurveTo(0.69, -0.15, 0.76, -0.17, 0.93, -0.07)
  s.quadraticCurveTo(1, -0.04, 1, 0)
  return new THREE.ShapeGeometry(s, 20)
}

export class Leviathan {
  readonly mesh = new THREE.Mesh(
    silhouette(),
    new THREE.MeshBasicMaterial({
      color: 0x010311,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  )
  private readonly rest = this.mesh.geometry.attributes.position!.array.slice()
  private last = 0
  private elapsed = 0
  private encounter = 0
  private wait = 45 + hash2(getMapSeed(), 0, 810) * 75
  private direction = 1
  private origin = 0
  private span = 0

  constructor(scene: THREE.Scene) {
    this.mesh.visible = false
    this.mesh.material.forceSinglePass = true
    scene.add(this.mesh)
  }

  reset() {
    this.mesh.visible = false
    this.encounter = 0
    this.wait = 45 + hash2(getMapSeed(), 0, 810) * 75
  }

  update(
    time: number,
    x: number,
    y: number,
    cave: number,
    halfW: number,
    halfH: number,
    dist: number,
  ) {
    const dt = Math.max(0, time - this.last)
    this.last = time
    const m = this.mesh
    const visibility = smoothstep(90, 180, -y) * (1 - smoothstep(0, 0.3, cave))
    if (this.wait > 0) {
      this.wait -= dt * visibility
      if (this.wait > 0) return
      const seed = getMapSeed()
      this.direction = hash2(seed, this.encounter, 811) < 0.5 ? -1 : 1
      this.origin = x
      const perspective = (dist + 115) / dist
      const scale = Math.max(halfW * 1.25, halfH * 1.05) * perspective
      this.span = halfW * perspective + scale * 1.25
      m.scale.set(scale * this.direction, scale, 1)
      m.position.set(x, Math.min(-scale * 0.4, y + halfH * perspective * 0.32), -115)
      this.elapsed = 0
    }
    this.elapsed += dt
    const t = this.elapsed / 26
    if (t >= 1) {
      m.visible = false
      this.wait = 180 + hash2(getMapSeed(), ++this.encounter, 812) * 240
      return
    }
    m.material.opacity = visibility * 0.57 * smoothstep(0, 0.26, t) * (1 - smoothstep(0.74, 1, t))
    m.visible = m.material.opacity > 0.001
    if (!m.visible) return
    m.position.x = this.origin + this.direction * (2 * t - 1) * this.span
    m.rotation.z = this.direction * (0.065 + Math.sin(t * 9) * 0.04)
    const pos = m.geometry.attributes.position!
    for (let i = 0; i < pos.count; i++) {
      const u = 1 - pos.getX(i)
      pos.setY(i, this.rest[i * 3 + 1]! + 0.024 * u * u * Math.sin(t * 12 - u * 3))
    }
    pos.needsUpdate = true
  }
}
