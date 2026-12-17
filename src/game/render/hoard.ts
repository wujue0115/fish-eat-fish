import * as THREE from 'three'
import { HOARD_SCALE, hoardsIn, type Hoard } from '../sim/hoards'
import { buildChest, type ChestView } from './chest'
import { softGradient } from './style'

/**
 * 洞窟深處的遠古寶藏：一座長滿青苔的石台，上面擺著一只古老的寶箱。
 * 寶箱沿用沉船寶箱的模型（關著時蓋縫透出金光，打開時蓋子往後掀）。
 */

const HOARD_Z = -0.15
const RANGE = 120
/** 石台的高度。 */
const PLINTH_H = 0.45

interface Built {
  group: THREE.Group
  chest: ChestView
  open: number
}

export class Hoards {
  private readonly built = new Map<number, Built>()
  taken: ReadonlySet<number> = new Set()
  /** 撞開了、寶物還沒拿的寶藏。 */
  opened: ReadonlyMap<number, number> = new Map()
  private time = 0
  private readonly plinthGeo = (() => {
    const g = new THREE.CylinderGeometry(1.15, 1.3, PLINTH_H, 7)
    g.translate(0, PLINTH_H / 2, 0)
    return g
  })()
  private readonly plinthMat = new THREE.MeshToonMaterial({
    color: 0x5a6a5c,
    gradientMap: softGradient(),
  })

  constructor(private readonly scene: THREE.Scene) {}

  reset(): void {
    for (const b of this.built.values()) this.drop(b)
    this.built.clear()
  }

  private drop(b: Built): void {
    this.scene.remove(b.group)
    b.chest.dispose()
  }

  update(focusX: number, dt: number): void {
    const near = hoardsIn(focusX - RANGE, focusX + RANGE)
    const keep = new Set(near.map((h) => h.id))
    for (const [k, b] of this.built) {
      if (keep.has(k)) continue
      this.drop(b)
      this.built.delete(k)
    }
    for (const h of near) if (!this.built.has(h.id)) this.build(h)
    this.time += dt
    for (const [k, b] of this.built) {
      const taken = this.taken.has(k)
      const want = taken || this.opened.has(k) ? 1 : 0
      b.open += (want - b.open) * Math.min(1, dt * 6)
      b.chest.update(b.open, this.time, k % 97, !taken)
    }
  }

  private build(h: Hoard): void {
    const group = new THREE.Group()
    const plinth = new THREE.Mesh(this.plinthGeo, this.plinthMat)
    const chest = buildChest('galleon')
    chest.group.position.y = PLINTH_H
    chest.group.scale.setScalar(HOARD_SCALE)
    group.add(plinth, chest.group)
    group.rotation.z = Math.atan(h.slope)
    group.position.set(h.x, h.y + h.lift, HOARD_Z)
    this.scene.add(group)
    this.built.set(h.id, { group, chest, open: this.taken.has(h.id) ? 1 : 0 })
  }

  dispose(): void {
    this.reset()
    this.plinthGeo.dispose()
    this.plinthMat.dispose()
  }
}
