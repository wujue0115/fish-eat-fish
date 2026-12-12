import * as THREE from 'three'
import type { Item, ItemKind } from '../sim/items'
import { haloTexture } from './style'

/** 每種道具最多同時畫幾個。 */
const CAP = 24

/** 道具的顏色：本體與身後的光暈。 */
const LOOK: Readonly<Record<ItemKind, { body: number; halo: number }>> = {
  nutrient: { body: 0xd8ff6a, halo: 0x9dff4a },
  bubbles: { body: 0xe6fbff, halo: 0x8fe6ff },
  shell: { body: 0xffe3c2, halo: 0xffc48a },
  glowalgae: { body: 0x5effd0, halo: 0x2effb0 },
}

/** 營養團：一團小光點；氣泡串：上下一串泡泡；貝殼：扇形；發光藻：幾片細長的葉。 */
function geometryOf(kind: ItemKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const at = (g: THREE.BufferGeometry, x: number, y: number, z = 0): void => {
    g.translate(x, y, z)
    parts.push(g)
  }
  if (kind === 'nutrient') {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      const d = i === 0 ? 0 : 0.28
      at(new THREE.IcosahedronGeometry(i === 0 ? 0.2 : 0.12, 0), Math.cos(a) * d, Math.sin(a) * d)
    }
  } else if (kind === 'bubbles') {
    for (let i = 0; i < 5; i++)
      at(new THREE.IcosahedronGeometry(0.1 + i * 0.03, 1), Math.sin(i * 1.7) * 0.12, i * 0.32 - 0.6)
  } else if (kind === 'shell') {
    const g = new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)
    g.scale(1, 0.55, 0.8)
    at(g, 0, -0.05)
  } else {
    for (let i = 0; i < 4; i++) {
      const g = new THREE.ConeGeometry(0.07, 0.8 + (i % 2) * 0.3, 4)
      g.rotateZ((i - 1.5) * 0.3)
      at(g, (i - 1.5) * 0.14, 0.3)
    }
  }
  const merged = mergeAll(parts)
  for (const p of parts) p.dispose()
  return merged
}

/** 把幾塊幾何體合成一塊（只需要位置與法線）。 */
function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p
    pos.push(...(g.getAttribute('position').array as Float32Array))
    nor.push(...(g.getAttribute('normal').array as Float32Array))
    if (g !== p) g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  return out
}

/** 海裡的道具：本體輕輕上下漂、慢慢轉，身後一圈光暈，遠遠就看得到。 */
export class ItemView {
  private readonly bodies = new Map<ItemKind, THREE.InstancedMesh>()
  private readonly halos: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly e = new THREE.Euler()
  private readonly col = new THREE.Color()

  constructor(private readonly scene: THREE.Scene) {
    for (const kind of Object.keys(LOOK) as ItemKind[]) {
      const mesh = new THREE.InstancedMesh(
        geometryOf(kind),
        new THREE.MeshBasicMaterial({
          color: LOOK[kind].body,
          transparent: kind === 'bubbles',
          opacity: kind === 'bubbles' ? 0.75 : 1,
          fog: false,
        }),
        CAP,
      )
      mesh.frustumCulled = false
      mesh.count = 0
      scene.add(mesh)
      this.bodies.set(kind, mesh)
    }
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: haloTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      CAP * 4,
    )
    this.halos.frustumCulled = false
    this.halos.count = 0
    scene.add(this.halos)
  }

  /** scale 是畫面大小的倍率：玩家長大、鏡頭拉遠時道具也跟著畫大一點，才看得到。 */
  update(items: readonly Item[], time: number, scale: number): void {
    const counts = new Map<ItemKind, number>()
    let haloN = 0
    for (const it of items) {
      if (!it.alive) continue
      const mesh = this.bodies.get(it.kind)!
      const n = counts.get(it.kind) ?? 0
      if (n >= CAP) continue
      counts.set(it.kind, n + 1)
      const bob = it.kind === 'shell' ? 0 : Math.sin(time * 1.6 + it.id) * 0.15 * scale
      const spin = it.kind === 'shell' ? 0.4 : time * 0.8 + it.id
      this.q.setFromEuler(
        this.e.set(0, spin, it.kind === 'glowalgae' ? Math.sin(time + it.id) * 0.2 : 0),
      )
      this.m.compose(this.v.set(it.x, it.y + bob, 0), this.q, this.s.setScalar(scale))
      mesh.setMatrixAt(n, this.m)
      const pulse = 0.75 + 0.25 * Math.sin(time * 3 + it.id * 1.3)
      const r = 2.2 * scale * pulse
      this.m.makeScale(r, r, 1).setPosition(it.x, it.y + bob, -0.3)
      this.halos.setMatrixAt(haloN, this.m)
      this.halos.setColorAt(haloN, this.col.setHex(LOOK[it.kind].halo).multiplyScalar(0.7))
      haloN++
    }
    for (const [kind, mesh] of this.bodies) {
      mesh.count = counts.get(kind) ?? 0
      mesh.instanceMatrix.needsUpdate = true
    }
    this.halos.count = haloN
    this.halos.instanceMatrix.needsUpdate = true
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true
  }

  /** 道具的代表色（撿到時的光圈）。 */
  static color(kind: ItemKind): number {
    return LOOK[kind].halo
  }

  dispose(): void {
    for (const mesh of this.bodies.values()) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    this.scene.remove(this.halos)
    this.halos.geometry.dispose()
    ;(this.halos.material as THREE.Material).dispose()
  }
}
