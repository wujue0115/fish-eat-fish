import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import { vaultsNear, type Vault, type Expedition } from '../sim/expedition'

function chamber() {
  const group = new THREE.Group()
  const stone = new THREE.DodecahedronGeometry(1)
  const basalt = new THREE.MeshStandardMaterial({ color: 0x45677a, roughness: 0.93 })
  const gold = new THREE.MeshBasicMaterial({ color: 0xffda78 })
  const door = new THREE.Group()
  group.add(door)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const block = new THREE.Mesh(stone, basalt)
      block.layers.enable(SOLID_LAYER)
      block.position.set(side * (4 - i * 0.25), i * 1.85 - 3, -1)
      block.scale.set(1.8, 1.6, 1.9)
      block.rotation.z = i * 1.7
      group.add(block)
    }
    const slab = new THREE.Mesh(stone, basalt)
    slab.layers.enable(SOLID_LAYER)
    slab.position.set(side * 1.3, -0.3, 0)
    slab.scale.set(2, 4, 1.5)
    door.add(slab)
  }
  const lintel = new THREE.Mesh(stone, basalt)
  lintel.scale.set(4.5, 1.6, 2)
  lintel.layers.enable(SOLID_LAYER)
  lintel.position.set(0, 3.8, -1)
  group.add(lintel)
  const seal = new THREE.Mesh(new THREE.OctahedronGeometry(0.83), gold)
  seal.position.z = 1.6
  door.add(seal)
  const pearl = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 16, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff8da, emissive: 0xb89262 }),
  )
  group.add(pearl)
  return { group, door, pearl }
}

export class VaultView {
  private pool: ReturnType<typeof chamber>[] = []
  private sites: Vault[] = []
  private center = Infinity
  private range = 0
  private owner?: Expedition
  constructor(private scene: THREE.Scene) {}
  update(e: Expedition, x: number, y: number, r: number, time: number) {
    if (this.owner !== e || Math.abs(x - this.center) + r > this.range) {
      this.center = x
      this.range = r + 80
      this.owner = e
      this.sites = vaultsNear(x, this.range)
    }
    let n = 0
    for (const s of this.sites) {
      if (Math.abs(s.y - y) > r + 10 || Math.abs(s.x - x) > r + 10) continue
      if (!this.pool[n]) {
        const v = chamber()
        this.scene.add(v.group)
        this.pool.push(v)
      }
      const v = this.pool[n++]!
      v.group.visible = true
      v.group.position.set(s.x, s.y, 0)
      v.door.visible = !e.opened.has(s.id)
      v.pearl.visible = !v.door.visible && !e.taken.has(s.id)
      v.pearl.position.y = Math.sin(time * 2) * 0.35
    }
    for (; n < this.pool.length; n++) this.pool[n]!.group.visible = false
  }
}
