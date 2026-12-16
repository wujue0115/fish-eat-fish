import * as THREE from 'three'
const WHITE = new THREE.Color(1, 1, 1)
/** 一種造景＝一個 InstancedMesh＋共用矩陣的外框。 */
export class PropKind {
  readonly mesh: THREE.InstancedMesh
  readonly outline: THREE.InstancedMesh | null
  private n = 0
  private readonly transforms: Float32Array
  private readonly colors: Float32Array
  private readonly bounds: THREE.Sphere[] = []
  private readonly visible: Int32Array

  constructor(
    scene: THREE.Scene,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    readonly capacity: number,
    outline: THREE.Material | null,
  ) {
    geo.computeBoundingSphere()
    geo.computeBoundingBox()
    this.transforms = new Float32Array(capacity * 16)
    this.colors = new Float32Array(capacity * 3)
    this.visible = new Int32Array(capacity)
    this.mesh = new THREE.InstancedMesh(geo, material, capacity)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
    if (outline) {
      this.outline = new THREE.InstancedMesh(geo, outline, capacity)
      this.outline.instanceMatrix = this.mesh.instanceMatrix
      this.outline.frustumCulled = false
      this.outline.count = 0
      scene.add(this.outline)
    } else {
      this.outline = null
    }
  }

  reset(): void {
    this.n = 0
  }

  add(m: THREE.Matrix4, color: THREE.Color = WHITE): void {
    if (this.n >= this.capacity) return
    const i = this.n++
    m.toArray(this.transforms, 16 * i)
    color.toArray(this.colors, 3 * i)
    const bound = (this.bounds[i] ??= new THREE.Sphere())
    bound.copy(this.mesh.geometry.boundingSphere!).applyMatrix4(m)
    // Room for sway and perspective correction near the surface.
    bound.radius += 1 + Math.abs(m.elements[14]!) * 0.13
  }

  // Keep the spatially stable source separate from the compact GPU instance list.
  commit(view: THREE.Frustum, force: boolean): void {
    let count = 0
    const matrix = this.mesh.instanceMatrix
    let changed = false
    for (let i = 0; i < this.n; i++) {
      if (!view.intersectsSphere(this.bounds[i]!)) continue
      if (force || this.visible[count] !== i || count >= this.mesh.count) {
        this.visible[count] = i
        matrix.array.set(this.transforms.subarray(16 * i, 16 * i + 16), 16 * count)
        if (!this.mesh.instanceColor) this.mesh.setColorAt(0, WHITE)
        this.mesh.instanceColor!.array.set(this.colors.subarray(3 * i, 3 * i + 3), 3 * count)
        changed = true
      }
      count++
    }
    this.mesh.count = count
    if (this.outline) this.outline.count = count
    if (changed) {
      matrix.clearUpdateRanges()
      matrix.addUpdateRange(0, count * 16)
      matrix.needsUpdate = true
      const tint = this.mesh.instanceColor!
      tint.clearUpdateRanges()
      tint.addUpdateRange(0, count * 3)
      tint.needsUpdate = true
    }
  }
}
