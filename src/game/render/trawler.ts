import * as THREE from 'three'
import { NET_LENGTH, NET_Y, netRadius, type Trawl } from '../sim/trawl'

// 網格畫在魚後方，只有繩索和浮球標出實際碰撞邊界。
function trawler() {
  const group = new THREE.Group()
  const steel = 0x18344a,
    white = 0xfff2d6,
    red = 0xcd4b31
  const materials = new Map<number, THREE.MeshStandardMaterial>()
  function part(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number) {
    let mat = materials.get(color)
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.75,
        emissive: new THREE.Color(color).multiplyScalar(0.18),
      })
      materials.set(color, mat)
    }
    const m = new THREE.Mesh(g, mat)
    m.position.set(x, y, z)
    group.add(m)
  }
  function bar(a: number, b: number, c: number, d: number, z: number, r: number, color: number) {
    part(
      new THREE.BoxGeometry(Math.hypot(c - a, d - b), r, r).rotateZ(Math.atan2(d - b, c - a)),
      (a + c) / 2,
      (b + d) / 2,
      z,
      color,
    )
  }
  const profile = new THREE.Shape()
  profile.moveTo(6, 1.6)
  profile.lineTo(6.6, -1.7)
  profile.lineTo(23, -1.7)
  profile.quadraticCurveTo(26, -1.6, 27, 2.5)
  profile.lineTo(21, 1.6)
  profile.closePath()
  part(
    new THREE.ExtrudeGeometry(profile, {
      depth: 3,
      bevelThickness: 0.09,
      bevelSize: 0.08,
      bevelSegments: 1,
    }),
    0,
    0,
    -1.5,
    red,
  )
  bar(6.2, 0.9, 26, 0.9, 1.63, 0.49, white)
  part(new THREE.BoxGeometry(6, 3.4, 3), 19, 3, -0.2, white)
  part(new THREE.BoxGeometry(7, 0.4, 3.6), 19, 4.8, -0.2, steel)
  for (let i = 0; i < 4; i++)
    part(new THREE.BoxGeometry(1.1, 1.1, 0.2), 16.9 + 1.4 * i, 3.5, 1.33, steel)
  bar(18, 4.9, 18, 8, 0, 0.17, steel)
  bar(17, 7, 19, 7, 0, 0.2, white)
  bar(10, 1.6, 5, 6, -0.7, 0.33, steel)
  bar(13, 1.6, 5, 6, -0.7, 0.22, steel)
  for (const side of [-1, 1]) {
    const y = NET_Y + side * netRadius(0)
    bar(5, 6, 3, 0, -0.8, 0.08, steel)
    bar(3, 0, 0, y, -0.8, 0.075, steel)
    bar(0, y, -NET_LENGTH, NET_Y + side * netRadius(-NET_LENGTH), 0, 0.17, white)
    for (let i = 0; i <= 6; i++) {
      const x = (-NET_LENGTH * i) / 6
      part(
        new THREE.SphereGeometry(i ? 0.23 : 0.51, 10, 8),
        x,
        NET_Y + side * netRadius(x),
        0,
        side > 0 ? 0xff922e : 0x234960,
      )
    }
  }
  bar(-NET_LENGTH, NET_Y - 2.5, -NET_LENGTH, NET_Y + 2.5, 0, 0.23, white)
  const lines: number[] = []
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 10; j++) {
      for (const d of [-1, 1]) {
        const x = (-NET_LENGTH * i) / 16,
          u = (-NET_LENGTH * (i + 1)) / 16
        lines.push(
          x,
          NET_Y + netRadius(x) * ((j + (d < 0 ? 1 : 0)) / 5 - 1),
          -2,
          u,
          NET_Y + netRadius(u) * ((j + (d > 0 ? 1 : 0)) / 5 - 1),
          -2,
        )
      }
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  group.add(
    new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x98e5cf,
        opacity: 0.48,
        transparent: true,
        depthWrite: false,
      }),
    ),
  )
  return group
}
export class TrawlerView {
  private model?: THREE.Group
  constructor(private scene: THREE.Scene) {}
  update(net: Trawl | undefined) {
    if (!net) {
      if (this.model) this.model.visible = false
      return
    }
    if (!this.model) {
      this.model = trawler()
      this.scene.add(this.model)
    }
    this.model.visible = true
    this.model.position.x = net.x
    this.model.scale.x = net.dir
  }
}
