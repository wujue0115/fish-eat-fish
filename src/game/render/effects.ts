import * as THREE from 'three'

/**
 * 一閃即逝的特效：電鰻放電的電光圈、被刺到時的紅色衝擊圈。
 * 圈圈面向鏡頭、往外擴散並淡出；用一個小物件池重複使用。
 */
const CAP = 24

interface Ring {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  life: number
  radius: number
}

interface Blob {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  life: number
  radius: number
  vx: number
  vy: number
}

const INK_CAP = 40

export class Effects {
  private readonly rings: Ring[] = []
  private next = 0
  /** 墨汁雲：幾團深色的圓慢慢擴散、淡掉。 */
  private readonly blobs: Blob[] = []
  private nextBlob = 0

  constructor(scene: THREE.Scene) {
    const geo = new THREE.RingGeometry(0.94, 1, 64)
    for (let i = 0; i < CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      scene.add(mesh)
      this.rings.push({ mesh, mat, age: 0, life: 1, radius: 1 })
    }
    const disc = new THREE.CircleGeometry(1, 20)
    for (let i = 0; i < INK_CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0c0a14,
        transparent: true,
        depthWrite: false,
        fog: false,
      })
      const mesh = new THREE.Mesh(disc, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      scene.add(mesh)
      this.blobs.push({ mesh, mat, age: 0, life: 1, radius: 1, vx: 0, vy: 0 })
    }
  }

  /** 噴墨：在 (x, y) 冒出一團墨汁雲，遮住後面的東西。 */
  ink(x: number, y: number, size: number): void {
    for (let i = 0; i < 6; i++) {
      const b = this.blobs[this.nextBlob]!
      this.nextBlob = (this.nextBlob + 1) % INK_CAP
      const a = Math.random() * Math.PI * 2
      const d = Math.random() * size * 0.6
      b.mesh.position.set(x + Math.cos(a) * d, y + Math.sin(a) * d, 1 + i * 0.01)
      b.vx = Math.cos(a) * size * 0.4
      b.vy = Math.sin(a) * size * 0.4 + 0.2
      b.age = 0
      b.life = 2.2 + Math.random()
      b.radius = size * (1.2 + Math.random() * 0.8)
      b.mesh.visible = true
    }
  }

  /** 在 (x, y) 放一個擴散到 radius 的光圈。 */
  ring(x: number, y: number, radius: number, color: number, life = 0.45): void {
    const r = this.rings[this.next]!
    this.next = (this.next + 1) % CAP
    r.mesh.position.set(x, y, 0.5)
    r.mat.color.setHex(color)
    r.age = 0
    r.life = life
    r.radius = radius
    r.mesh.visible = true
  }

  /** 放電：幾圈電光接連擴散。 */
  shock(x: number, y: number, radius: number): void {
    this.ring(x, y, radius, 0x7fe9ff, 0.5)
    this.ring(x, y, radius * 0.7, 0xd8fbff, 0.35)
    this.ring(x, y, radius * 1.15, 0x3ab8ff, 0.65)
  }

  update(dt: number): void {
    for (const r of this.rings) {
      if (!r.mesh.visible) continue
      r.age += dt
      const u = r.age / r.life
      if (u >= 1) {
        r.mesh.visible = false
        continue
      }
      const s = r.radius * (0.2 + 0.8 * Math.sqrt(u))
      r.mesh.scale.set(s, s, 1)
      r.mat.opacity = (1 - u) * (1 - u) * 0.7
    }
    for (const b of this.blobs) {
      if (!b.mesh.visible) continue
      b.age += dt
      const u = b.age / b.life
      if (u >= 1) {
        b.mesh.visible = false
        continue
      }
      b.mesh.position.x += b.vx * dt
      b.mesh.position.y += b.vy * dt
      const s = b.radius * (0.3 + 0.7 * Math.sqrt(u))
      b.mesh.scale.set(s, s, 1)
      b.mat.opacity = Math.min(1, u * 8) * (1 - u) * 0.85
    }
  }
}
