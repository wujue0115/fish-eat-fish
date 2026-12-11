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

export class Effects {
  private readonly rings: Ring[] = []
  private next = 0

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
  }
}
