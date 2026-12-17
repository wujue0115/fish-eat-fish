import * as THREE from 'three'
import type { FossilTrail, Site } from '../sim/fossils'
import type { Fish } from '../sim/world'

// Bake each mark once. Current chevrons point along the shaft.
function mark(kind: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  c.translate(128, 128)
  const gate = kind < 0
  const glow = c.createRadialGradient(0, 0, 8, 0, 0, 126)
  glow.addColorStop(0, gate ? '#192052' : '#ffb744')
  glow.addColorStop(0.58, gate ? '#20e9dc82' : '#ffb74465')
  glow.addColorStop(1, 'transparent')
  c.fillStyle = glow
  c.fillRect(-128, -128, 256, 256)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  if (gate) {
    c.shadowBlur = 12
    c.shadowColor = '#55ffe6'
    c.strokeStyle = '#99ffec'
    c.lineWidth = 6
    for (const y of [-42, 0, 42]) {
      c.beginPath()
      c.moveTo(-32, y - 10)
      c.lineTo(0, y + 10)
      c.lineTo(32, y - 10)
      c.stroke()
    }
    for (let i = 0; i < 48; i++) {
      c.fillStyle = '#dbfffe'
      c.fillRect(84 * Math.sin(i * 37), 106 * Math.cos(i * 17), (i % 4) + 1, (i % 4) + 1)
    }
  } else {
    c.fillStyle = '#614032'
    c.strokeStyle = '#ffda82'
    c.lineWidth = 6
    c.beginPath()
    for (let i = 0; i < 13; i++) {
      const a = (i * Math.PI * 2) / 13,
        r = 78 + 8 * Math.sin(i * 4)
      c.lineTo(r * Math.cos(a), 20 + r * Math.sin(a))
    }
    c.closePath()
    c.fill()
    c.stroke()
    c.translate(0, 20)
    c.strokeStyle = '#fff2c3'
    c.lineWidth = 9
    const paths = [
      'M0 -50 V50 M-45 -18 Q0 -90 45 -18 Z M-36 0 Q0 -12 36 0 M-31 18 Q0 6 31 18 M-22 35 H22',
      'M0 0 C24 -32 47 33 0 32 C-62 32 -48 -55 9 -48 Q56 -45 53 9 L34 3',
      'M-49 8 L-19 -31 L32 -39 L48 0 L9 26 L-36 21 Z M-35 39 L22 34 M-5 -11 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0',
      'M-45 -19 L-38 -42 Q0 -27 38 -42 L45 -19 L29 -20 Q19 26 -9 51 L-29 -20 Z',
      'M-39 -14 L-51 -35 L-22 -25 L0 -53 L22 -25 L51 -35 L39 -14 L25 33 Q0 52 -25 33 Z M-14 0 Q0 -29 14 0 Q0 19 -14 0',
      'M-34 20 Q-50 -23 -27 -26 Q4 -33 15 -42 M-12 28 Q-26 -9 -4 -16 L37 -32 M11 38 Q-2 7 19 -5 L48 -16 M-44 -29 L37 42',
      'M-34 31 Q-57 -12 -20 -32 L0 -47 L20 -32 Q57 -12 34 31 L0 47 Z M-32 -5 L0 10 L32 -5 M-28 14 L0 29 L28 14',
    ]
    c.stroke(new Path2D(paths[kind]!))
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
export class FossilView {
  private textures = new Map<number, THREE.CanvasTexture>()
  private pool: THREE.Sprite[] = []
  constructor(private scene: THREE.Scene) {}
  private ring?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private progressRing?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  marker(f: Fish | undefined, progress: number, time: number) {
    if (!f) {
      if (this.ring) this.ring.visible = false
      return
    }
    if (!this.ring) {
      const ring = (inner: number, color: number, opacity: number) =>
        new THREE.Mesh(
          new THREE.RingGeometry(inner, 1, 64, 1, Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            depthWrite: false,
            fog: false,
          }),
        )
      this.ring = ring(0.94, 0xffbf4d, 0.78)
      this.progressRing = ring(0.82, 0xfff4aa, 1)
      this.ring.add(this.progressRing)
      this.scene.add(this.ring)
    }
    this.ring.visible = true
    this.ring.position.set(f.x, f.y, 0.28)
    this.ring.scale.setScalar(Math.max(1.25, f.size * 0.85) + 0.06 * Math.sin(time * 4))
    this.progressRing!.geometry.setDrawRange(0, Math.floor(progress * 64) * 6)
  }
  update(t: FossilTrail, f: Fish | undefined, time: number, range: number, returning = false) {
    let count = 0
    const show = (s: Site) => {
      if (!f || Math.abs(s.x - f.x) > range + 10 || Math.abs(s.y - f.y) > range * 4 + 15) return
      let sprite = this.pool[count]
      if (!sprite) {
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, fog: false }))
        this.scene.add(sprite)
        this.pool.push(sprite)
      }
      count++
      let texture = this.textures.get(s.kind)
      if (!texture) {
        texture = mark(s.kind)
        this.textures.set(s.kind, texture)
      }
      sprite.material.map = texture
      sprite.material.rotation = s.angle
      sprite.visible = true
      const gate = s.kind < 0
      const size = gate ? 16 + 0.45 * Math.sin(time * 2) : 2.9 * (s.scale ?? 1)
      const h = gate ? 0 : 1.14 * (s.scale ?? 1)
      sprite.position.set(
        s.x - h * Math.sin(s.angle),
        s.y + h * Math.cos(s.angle),
        gate ? -1 : 0.25,
      )
      sprite.scale.setScalar(size)
    }
    if (f && f.size >= 8) for (const s of t.sites) if (!t.found.has(s.kind)) show(s)
    if (t.gate && f && (f.size >= 12 || t.passage)) {
      const up = t.passage
        ? (returning && f.y <= t.gate.y) || f.vy > 0
        : f.vy > 0 || !t.canEnter(f.size)
      const gate = t.gate
      if (t.passage && Math.abs(f.x - gate.x) < 200) {
        for (const side of [-1, 1]) {
          for (let y = -510; y <= -60; y += 50) {
            if (Math.abs(y - f.y) < range * 4 + 15)
              show({ ...gate, x: gate.x + side * 130, y, angle: returning ? 0 : Math.PI })
          }
        }
      }
      if (t.passage && f.y < -430) {
        for (const side of [-1, 1]) {
          for (const offset of [32, 75, 110, 130]) {
            const angle =
              (offset === 130 ? Math.PI : (side * Math.PI) / 2) + (returning ? Math.PI : 0)
            show({ ...gate, x: gate.x + side * offset, y: -560, angle })
          }
        }
      }
      const first = Math.max(t.passage ? -3 : 0, Math.ceil((f.y - range * 4 - 15 - gate.y) / 50))
      const last = Math.min(t.passage ? 1 : 68, Math.floor((f.y + range * 4 + 15 - gate.y) / 50))
      for (let i = first; i <= last; i++) {
        const y = gate.y + i * 50
        show({ ...gate, y, angle: up ? Math.PI : 0 })
      }
    }
    for (let i = count; i < this.pool.length; i++) this.pool[i]!.visible = false
  }
  dispose() {
    for (const texture of this.textures.values()) texture.dispose()
  }
}
