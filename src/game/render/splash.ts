import * as THREE from 'three'
import { haloTexture } from './style'

const CAP = 400
const GRAVITY = 22

/** 水花：一團往上噴、受重力落下的白色水滴，落回水面就消失。 */
export class Splashes {
  private readonly pos = new Float32Array(CAP * 3)
  private readonly vel = new Float32Array(CAP * 3)
  private readonly life = new Float32Array(CAP)
  private readonly points: THREE.Points
  private readonly mat: THREE.PointsMaterial
  private next = 0
  private alive = 0

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.mat = new THREE.PointsMaterial({
      color: 0xf2fbff,
      map: haloTexture(),
      size: 0.5,
      transparent: true,
      depthWrite: false,
      fog: false,
    })
    this.points = new THREE.Points(geo, this.mat)
    this.points.frustumCulled = false
    scene.add(this.points)
    for (let i = 0; i < CAP; i++) this.pos[i * 3 + 1] = -1e4
  }

  /** speed：出入水面時的垂直速度，越快、魚越大，水花越多越高。 */
  spawn(x: number, size: number, speed: number): void {
    const n = Math.min(80, Math.round(10 + speed * size * 1.5))
    const up = 2 + Math.min(speed, 30) * 0.45
    for (let k = 0; k < n; k++) {
      const i = this.next
      this.next = (this.next + 1) % CAP
      const a = Math.random() * Math.PI * 2
      const spread = (0.6 + Math.random()) * (1.5 + size * 0.8)
      this.pos.set(
        [x + (Math.random() - 0.5) * size * 0.8, 0.1, (Math.random() - 0.5) * size],
        i * 3,
      )
      this.vel.set(
        [Math.cos(a) * spread, up * (0.5 + Math.random() * 0.7), Math.sin(a) * spread * 0.5],
        i * 3,
      )
      this.life[i] = 1
    }
    this.alive = CAP
    this.mat.size = Math.max(0.5, 0.35 + size * 0.15)
  }

  update(dt: number): void {
    if (this.alive === 0) return
    let n = 0
    for (let i = 0; i < CAP; i++) {
      if (this.life[i]! <= 0) continue
      const j = i * 3
      this.vel[j + 1]! -= GRAVITY * dt
      this.pos[j]! += this.vel[j]! * dt
      this.pos[j + 1]! += this.vel[j + 1]! * dt
      this.pos[j + 2]! += this.vel[j + 2]! * dt
      if (this.pos[j + 1]! < -0.3) {
        this.life[i] = 0
        this.pos[j + 1] = -1e4
      } else n++
    }
    this.alive = n
    this.points.geometry.getAttribute('position').needsUpdate = true
  }
}
