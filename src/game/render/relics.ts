import { grounded } from './ground'
import * as THREE from 'three'
import type { Relic } from '../sim/relics'
import { haloTexture } from './style'

/** 同時最多畫幾塊石碑。 */
const CAP = 8

/** 還沒讀過的石碑：符文發金光；讀過的符文暗下來。 */
const RUNE_LIVE = 0xffd76a
const RUNE_DONE = 0x6a6458

/** 一塊上窄下寬、頂端圓圓的石碑。 */
function stoneGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.55, 0.8, 2.4, 6, 1)
  g.scale(1, 1, 0.45)
  g.translate(0, 1.2, 0)
  return g
}

/** 石碑正面的符文：一個圓環套著一道直線。 */
function runeGeometry(): THREE.BufferGeometry {
  const ring = new THREE.TorusGeometry(0.34, 0.06, 6, 20)
  const bar = new THREE.BoxGeometry(0.08, 0.9, 0.08)
  const pos: number[] = []
  for (const g of [ring, bar]) {
    const ng = g.index ? g.toNonIndexed() : g
    pos.push(...(ng.getAttribute('position').array as Float32Array))
    if (ng !== g) ng.dispose()
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.translate(0, 1.45, 0.4)
  return out
}

/** 海底的遠古石碑：石頭本體、會發光的符文，沒讀過的身後還有一圈慢慢呼吸的金光。 */
export class RelicView {
  private readonly stones: THREE.InstancedMesh
  private readonly runes: THREE.InstancedMesh
  private readonly halos: THREE.InstancedMesh
  private readonly colScale = new THREE.Vector3()
  private readonly m = new THREE.Matrix4()
  private readonly col = new THREE.Color()

  constructor(private readonly scene: THREE.Scene) {
    this.stones = new THREE.InstancedMesh(
      stoneGeometry(),
      new THREE.MeshLambertMaterial({ color: 0x4a4f58 }),
      CAP,
    )
    this.runes = new THREE.InstancedMesh(
      runeGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }),
      CAP,
    )
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: haloTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      CAP,
    )
    for (const mesh of [this.stones, this.runes, this.halos]) {
      mesh.frustumCulled = false
      mesh.count = 0
      scene.add(mesh)
    }
  }

  /** scale：鏡頭拉遠時石碑跟著畫大一點，才看得到。 */
  update(
    relics: readonly Relic[],
    taken: ReadonlySet<number>,
    time: number,
    requestedScale: number,
  ): void {
    let n = 0
    let h = 0
    for (const r of relics) {
      if (n >= CAP) break
      const done = taken.has(r.id)
      const site = grounded(r, 1.2, 0.8, 2.4, 1)
      const scale = Math.min(site.max, requestedScale)
      const angle = Math.atan(site.slope)
      const base = r.y - 1.2 + site.lift
      this.m.makeRotationZ(angle).scale(this.colScale.setScalar(scale)).setPosition(r.x, base, -0.1)
      this.stones.setMatrixAt(n, this.m)
      this.runes.setMatrixAt(n, this.m)
      const pulse = done ? 1 : 0.75 + 0.25 * Math.sin(time * 2 + r.id)
      this.runes.setColorAt(n, this.col.setHex(done ? RUNE_DONE : RUNE_LIVE).multiplyScalar(pulse))
      n++
      if (!done) {
        const s = 7 * scale * pulse
        this.m
          .makeScale(s, s, 1)
          .setPosition(
            r.x - Math.sin(angle) * 1.4 * scale,
            base + Math.cos(angle) * 1.4 * scale,
            -1,
          )
        this.halos.setMatrixAt(h, this.m)
        this.halos.setColorAt(h, this.col.setHex(RUNE_LIVE).multiplyScalar(0.55 * pulse))
        h++
      }
    }
    this.stones.count = this.runes.count = n
    this.halos.count = h
    for (const mesh of [this.stones, this.runes, this.halos]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  dispose(): void {
    for (const mesh of [this.stones, this.runes, this.halos]) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
  }
}
