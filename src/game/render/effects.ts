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
/** 衝刺尾跡：泡泡與速度線（加法混合，靠顏色深淺淡出）。 */
const BUBBLE_CAP = 160
const STREAK_CAP = 60

interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  /** 速度線的方向角。 */
  angle: number
}

export class Effects {
  private readonly rings: Ring[] = []
  private next = 0
  /** 墨汁雲：幾團深色的圓慢慢擴散、淡掉。 */
  private readonly blobs: Blob[] = []
  private nextBlob = 0
  private readonly bubbles: THREE.InstancedMesh
  private readonly bubbleData: Particle[] = []
  private nextBubble = 0
  private readonly streaks: THREE.InstancedMesh
  private readonly streakData: Particle[] = []
  private nextStreak = 0
  private bubbleDebt = 0
  private streakDebt = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly sc = new THREE.Vector3()
  private readonly col = new THREE.Color()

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
    const additive = () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      })
    const dead = (): Particle => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      age: 1,
      life: 1,
      size: 0,
      angle: 0,
    })
    this.bubbles = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.7, 1, 16),
      additive(),
      BUBBLE_CAP,
    )
    this.streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), additive(), STREAK_CAP)
    for (let i = 0; i < BUBBLE_CAP; i++) this.bubbleData.push(dead())
    for (let i = 0; i < STREAK_CAP; i++) this.streakData.push(dead())
    for (const mesh of [this.bubbles, this.streaks]) {
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.setColorAt(0, this.col.setScalar(0))
      scene.add(mesh)
    }
  }

  /**
   * 衝刺中的魚：從尾巴冒出一串泡泡，身旁掠過幾條速度線。每幀呼叫一次。
   * (vx, vy) 是魚的速度，泡泡從反方向的尾端冒出來。
   */
  boostTrail(x: number, y: number, vx: number, vy: number, size: number, dt: number): void {
    const speed = Math.hypot(vx, vy) || 1
    const ux = vx / speed
    const uy = vy / speed
    this.bubbleDebt += dt * 45
    while (this.bubbleDebt >= 1) {
      this.bubbleDebt--
      const b = this.bubbleData[this.nextBubble]!
      this.nextBubble = (this.nextBubble + 1) % BUBBLE_CAP
      const back = size * (0.5 + Math.random() * 0.3)
      const side = (Math.random() - 0.5) * size * 0.5
      b.x = x - ux * back - uy * side
      b.y = y - uy * back + ux * side
      b.z = 0.3
      b.vx = -ux * speed * 0.15 + (Math.random() - 0.5) * 0.6
      b.vy = -uy * speed * 0.15 + 0.6 + Math.random() * 0.8
      b.age = 0
      b.life = 0.6 + Math.random() * 0.5
      b.size = size * (0.05 + Math.random() * 0.07)
    }
    this.streakDebt += dt * 14
    while (this.streakDebt >= 1) {
      this.streakDebt--
      const s = this.streakData[this.nextStreak]!
      this.nextStreak = (this.nextStreak + 1) % STREAK_CAP
      const ahead = size * (Math.random() * 2.5 - 0.5)
      const side = (Math.random() < 0.5 ? -1 : 1) * size * (0.5 + Math.random() * 1.4)
      s.x = x + ux * ahead - uy * side
      s.y = y + uy * ahead + ux * side
      s.z = 0.4
      s.vx = -ux * speed * 0.6
      s.vy = -uy * speed * 0.6
      s.age = 0
      s.life = 0.25 + Math.random() * 0.15
      s.size = size * (1.2 + Math.random() * 1.4)
      s.angle = Math.atan2(uy, ux)
    }
  }

  private updateParticles(
    mesh: THREE.InstancedMesh,
    list: Particle[],
    dt: number,
    streak: boolean,
  ): void {
    let n = 0
    for (const pt of list) {
      if (pt.age >= pt.life) continue
      pt.age += dt
      const u = pt.age / pt.life
      if (u >= 1) continue
      pt.x += pt.vx * dt
      pt.y += pt.vy * dt
      if (streak) {
        this.q.setFromEuler(this.e.set(0, 0, pt.angle))
        this.sc.set(pt.size * (0.6 + u * 0.6), pt.size * 0.025, 1)
        this.col.setRGB(0.75, 0.95, 1).multiplyScalar(Math.sin(u * Math.PI) * 0.5)
      } else {
        this.q.identity()
        const r = pt.size * (0.7 + u * 0.6)
        this.sc.set(r, r, 1)
        this.col.setRGB(0.85, 0.97, 1).multiplyScalar((1 - u) * 0.75)
      }
      this.m.compose(this.p.set(pt.x, pt.y, pt.z), this.q, this.sc)
      mesh.setMatrixAt(n, this.m)
      mesh.setColorAt(n, this.col)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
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
    this.updateParticles(this.bubbles, this.bubbleData, dt, false)
    this.updateParticles(this.streaks, this.streakData, dt, true)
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
