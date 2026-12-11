import * as THREE from 'three'
import { fbm2, hash2, lerp, smoothstep } from '../sim/math'
import { backdropFloorY, floorY, WORLD_HALF } from '../sim/terrain'
import { Backdrop } from './backdrop'
import {
  anemoneGeometry,
  brainCoralGeometry,
  branchCoralGeometry,
  kelpGeometry,
  rockGeometry,
  tableCoralGeometry,
  tubeWormGeometry,
} from './props'
import { WaterSurface } from './surface'
import {
  haloTexture,
  outlineMaterial,
  propMaterial,
  rayTexture,
  silhouetteMaterial,
  toonGradient,
  type StyleUniforms,
} from './style'

/** 水色隨深度變化：淺海是飽和的卡通藍，深處轉為靛藍到近黑，讓螢光更突出。 */
const WATER_STOPS: [number, THREE.Color][] = [
  [0, new THREE.Color(0x4cc9f0)],
  [60, new THREE.Color(0x2196d3)],
  [150, new THREE.Color(0x12508f)],
  [300, new THREE.Color(0x0c2160)],
  [500, new THREE.Color(0x070b2e)],
  [800, new THREE.Color(0x030312)],
]

function waterColor(depth: number, out: THREE.Color): THREE.Color {
  for (let i = 1; i < WATER_STOPS.length; i++) {
    const [d1, c1] = WATER_STOPS[i]!
    if (depth <= d1) {
      const [d0, c0] = WATER_STOPS[i - 1]!
      return out.lerpColors(c0, c1, smoothstep(d0, d1, depth))
    }
  }
  return out.copy(WATER_STOPS[WATER_STOPS.length - 1]![1])
}

const SNOW_COUNT = 1400
const RAY_COUNT = 7
/** 造景以「聚落」為單位擺放，每格一個主題，比隨機撒更有構圖感。 */
const CLUSTER = 28
const PROP_RANGE = 230

const CORAL_COLORS = [0xff6f91, 0xff9a4a, 0xb57aff, 0xffd24a, 0x4fd6c8, 0xff5d73].map(
  (h) => new THREE.Color(h),
)
const MUTED_CORAL = [0xc98b6b, 0x8c7aa8, 0x9a6f7f].map((h) => new THREE.Color(h))
const GLOW_CORAL = [0x5ffbf1, 0xff5ad1, 0x7dff9b, 0x8f7bff].map((h) => new THREE.Color(h))
const ANEMONE_COLORS = [0xff8fc7, 0xffb347, 0xa78bfa].map((h) => new THREE.Color(h))
const WHITE = new THREE.Color(1, 1, 1)

export interface Focus {
  x: number
  y: number
  size: number
  vx: number
}

/** 一種造景＝一個 InstancedMesh＋共用矩陣的外框。 */
class PropKind {
  readonly mesh: THREE.InstancedMesh
  readonly outline: THREE.InstancedMesh | null
  private n = 0

  constructor(
    scene: THREE.Scene,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    readonly capacity: number,
    outline: THREE.Material | null,
  ) {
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
    this.mesh.setMatrixAt(this.n, m)
    this.mesh.setColorAt(this.n, color)
    this.n++
  }

  commit(): void {
    this.mesh.count = this.n
    if (this.outline) this.outline.count = this.n
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}

export class Environment {
  private readonly hemi = new THREE.HemisphereLight(0xdff6ff, 0x24405a, 1.3)
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.6)
  private readonly lamp = new THREE.PointLight(0xcfeeff, 0, 40, 0)
  private readonly snowBase = new Float32Array(SNOW_COUNT * 3)
  private readonly snow: THREE.Points
  private readonly snowMat: THREE.PointsMaterial
  private readonly snowShallow = new THREE.Color(0xe8f6ff)
  private readonly snowDeep = new THREE.Color(0x5ffbf1)
  private readonly rays: THREE.InstancedMesh
  private readonly backdrop: Backdrop
  private readonly surface: WaterSurface
  private readonly fogColor = new THREE.Color()
  private readonly kinds: Record<string, PropKind>
  private readonly fgRock: PropKind
  private readonly fgKelp: PropKind
  private readonly fgMats: THREE.MeshBasicMaterial[]
  private lastCell = Number.NaN

  constructor(
    private readonly scene: THREE.Scene,
    private readonly u: StyleUniforms,
  ) {
    scene.add(this.hemi, this.sun, this.sun.target, this.lamp)
    scene.add(this.buildFloor())
    this.backdrop = new Backdrop(scene, u)
    this.surface = new WaterSurface(scene, u)

    for (let i = 0; i < this.snowBase.length; i++) this.snowBase[i] = Math.random()
    const snowGeo = new THREE.BufferGeometry()
    snowGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(new Float32Array(SNOW_COUNT * 3), 3),
    )
    // 淺海是白色懸浮微粒，深海變成會發光的浮游生物
    this.snowMat = new THREE.PointsMaterial({
      color: this.snowShallow.clone(),
      map: haloTexture(),
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
    this.snow = new THREE.Points(snowGeo, this.snowMat)
    this.snow.frustumCulled = false
    scene.add(this.snow)

    this.rays = this.buildRays()
    scene.add(this.rays)

    // 卡通立體造景：外框淺海是深色，深海時只微微變亮（發光留給生物和發光珊瑚）
    const dark = new THREE.Color(0x0a1626)
    const deepDim = new THREE.Color(0x14245a)
    const kind = (
      geo: THREE.BufferGeometry,
      cap: number,
      sway = 0,
      thick: [number, number] = [0.035, 0.045],
      glow = deepDim,
    ) =>
      new PropKind(
        scene,
        geo,
        propMaterial(u, sway),
        cap,
        outlineMaterial(u, {
          dark,
          glow,
          deform: sway > 0 ? 'sway' : 'none',
          thickness: thick,
          sway,
        }),
      )
    this.kinds = {
      kelpS: kind(kelpGeometry(7, 11), 120, 0.05, [0.03, 0.04]),
      kelpM: kind(kelpGeometry(13, 23), 120, 0.05, [0.03, 0.04]),
      kelpL: kind(kelpGeometry(20, 37), 80, 0.05, [0.03, 0.04]),
      branch: kind(branchCoralGeometry(5, false), 160),
      branchGlow: kind(
        branchCoralGeometry(9, true),
        160,
        0,
        [0.035, 0.05],
        new THREE.Color(0x2a6a8a),
      ),
      table: kind(tableCoralGeometry(3), 100),
      brain: kind(brainCoralGeometry(7), 100),
      rockMossy: kind(rockGeometry(2, true), 160, 0, [0.03, 0.04]),
      rockPlain: kind(rockGeometry(4, false), 200, 0, [0.03, 0.04]),
      tubeWorm: kind(tubeWormGeometry(6), 80),
      anemone: kind(anemoneGeometry(8), 120, 0.25),
    }

    // 前景剪影：靠近鏡頭的深色石頭和海草，框住畫面下緣
    const fgRockMat = silhouetteMaterial(u)
    const fgKelpMat = silhouetteMaterial(u, 0.05)
    this.fgMats = [fgRockMat, fgKelpMat]
    this.fgRock = new PropKind(scene, this.kinds.rockPlain!.mesh.geometry, fgRockMat, 40, null)
    this.fgKelp = new PropKind(scene, this.kinds.kelpS!.mesh.geometry, fgKelpMat, 60, null)
  }

  /** 遊玩平面附近的海床帶（更遠的地形交給剪影層），前方往鏡頭方向下斜。 */
  private buildFloor(): THREE.Mesh {
    const zMin = -50
    const zMax = 420
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, zMax - zMin, 1200, 48)
    geo.rotateX(-Math.PI / 2)
    geo.translate(0, 0, (zMin + zMax) / 2)
    const pos = geo.getAttribute('position')
    const colors = new Float32Array(pos.count * 3)
    const sand = new THREE.Color(0xf0d9a0)
    const mud = new THREE.Color(0x6f8a96)
    const deep = new THREE.Color(0x1c2240)
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const y = backdropFloorY(x, z)
      pos.setY(i, y)
      const d = -y
      if (d < 250) c.lerpColors(sand, mud, smoothstep(70, 250, d))
      else c.lerpColors(mud, deep, smoothstep(250, 550, d))
      // 沙紋：卡通風的條紋明暗
      c.multiplyScalar(0.94 + Math.sin(x * 0.6 + fbm2(x * 0.05, z * 0.05, 2, 91) * 6) * 0.04)
      colors.set([c.r, c.g, c.b], i * 3)
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    return new THREE.Mesh(
      geo,
      new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }),
    )
  }

  /** 淺海從海面斜射下來的光束，加法混合，越深越淡、到暮光層就消失。 */
  private buildRays(): THREE.InstancedMesh {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0)
    const mat = new THREE.MeshBasicMaterial({
      map: rayTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      color: 0xbff4ff,
      opacity: 0.12,
    })
    const mesh = new THREE.InstancedMesh(geo, mat, RAY_COUNT)
    mesh.frustumCulled = false
    return mesh
  }

  private updateRays(focus: Focus, depth: number, halfW: number): void {
    const strength = 1 - smoothstep(20, 130, depth)
    this.rays.visible = strength > 0.01
    if (!this.rays.visible) return
    ;(this.rays.material as THREE.MeshBasicMaterial).opacity = 0.12 * strength
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const p = new THREE.Vector3()
    const sc = new THREE.Vector3()
    const t = this.u.uTime.value
    const spacing = Math.max(14, halfW * 0.6)
    const base = Math.floor(focus.x / spacing)
    for (let i = 0; i < RAY_COUNT; i++) {
      const cell = base + i - Math.floor(RAY_COUNT / 2)
      const x = (cell + hash2(cell, 0, 301)) * spacing
      const z = lerp(-35, -6, hash2(cell, 0, 302))
      const w = (2 + hash2(cell, 0, 303) * 5) * (1 + Math.sin(t * 0.4 + cell) * 0.25)
      q.setFromEuler(e.set(0, 0, 0.32 + Math.sin(t * 0.15 + cell * 1.7) * 0.05))
      m.compose(p.set(x, 0, z), q, sc.set(w, 80 + hash2(cell, 0, 304) * 60, 1))
      this.rays.setMatrixAt(i, m)
    }
    this.rays.instanceMatrix.needsUpdate = true
  }

  /**
   * 依深度挑主題擺放造景聚落：
   * 淺海是海草林＋珊瑚花園，暮光層是大石頭與暗色珊瑚，深海是熱泉管蟲與發光珊瑚。
   * 位置由格子座標決定，所以每次回來都一樣。
   */
  private refreshProps(focusX: number): void {
    const cell = Math.floor(focusX / CLUSTER)
    if (cell === this.lastCell) return
    this.lastCell = cell

    const k = this.kinds
    for (const kd of Object.values(k)) kd.reset()
    this.fgRock.reset()
    this.fgKelp.reset()

    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    const span = Math.ceil(PROP_RANGE / CLUSTER)
    const place = (
      kind: PropKind,
      x: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      sink = 0,
      rotY = 0,
    ) => {
      const y = backdropFloorY(x, z) - sink
      q.setFromEuler(e.set(0, rotY, 0))
      m.compose(p.set(x, y, z), q, scale)
      kind.add(m, color)
    }

    for (let cx = cell - span; cx <= cell + span; cx++) {
      const r = (i: number) => hash2(cx, i, 500)
      const x0 = (cx + 0.5) * CLUSTER
      const depth = -floorY(x0)

      if (depth < 130) {
        // 海草林：依可用水深挑高度
        if (r(1) < 0.6) {
          const n = 3 + Math.floor(r(2) * 5)
          for (let i = 0; i < n; i++) {
            const x = x0 + (r(10 + i) - 0.5) * 18
            const z = lerp(-26, -3, r(20 + i))
            const room = -backdropFloorY(x, z) - 2
            const sc = 0.85 + r(30 + i) * 0.3
            const pick = r(40 + i)
            const kind =
              room > 20 * sc && pick < 0.4
                ? k.kelpL!
                : room > 13 * sc && pick < 0.75
                  ? k.kelpM!
                  : room > 7 * sc
                    ? k.kelpS!
                    : null
            if (kind) place(kind, x, z, s.setScalar(sc), undefined, 0.2, r(50 + i) * 6.28)
          }
        }
        // 珊瑚花園
        if (r(3) < 0.7) {
          const n = 2 + Math.floor(r(4) * 4)
          for (let i = 0; i < n; i++) {
            const x = x0 + (r(60 + i) - 0.5) * 16
            const z = lerp(-12, -2, r(70 + i))
            const t = r(80 + i)
            const color = CORAL_COLORS[Math.floor(r(90 + i) * CORAL_COLORS.length)]!
            const sc = 0.9 + r(100 + i) * 1.1
            const kind = t < 0.45 ? k.branch! : t < 0.75 ? k.table! : k.brain!
            place(kind, x, z, s.setScalar(sc), color, 0.05, r(110 + i) * 6.28)
          }
          if (r(5) < 0.6) {
            const color = ANEMONE_COLORS[Math.floor(r(123) * ANEMONE_COLORS.length)]!
            place(
              k.anemone!,
              x0 + (r(120) - 0.5) * 14,
              lerp(-8, -2, r(121)),
              s.setScalar(0.9 + r(122) * 0.8),
              color,
            )
          }
        }
        if (r(6) < 0.55) {
          const sc = 1 + r(130) * 2.2
          const x = x0 + (r(131) - 0.5) * 18
          place(
            k.rockMossy!,
            x,
            lerp(-16, -3, r(132)),
            s.set(sc * (1 + r(133) * 0.5), sc * 0.8, sc),
            undefined,
            sc * 0.15,
            r(134) * 6.28,
          )
        }
      } else if (depth < 350) {
        // 暮光層：大石頭、暗色珊瑚、零星海葵
        const n = 1 + Math.floor(r(1) * 3)
        for (let i = 0; i < n; i++) {
          const sc = 1.5 + r(10 + i) * 4
          col.setScalar(0.75 + r(20 + i) * 0.2)
          const x = x0 + (r(30 + i) - 0.5) * 20
          place(
            k.rockPlain!,
            x,
            lerp(-22, -3, r(40 + i)),
            s.set(sc * (1 + r(50 + i) * 0.6), sc * 0.75, sc),
            col,
            sc * 0.15,
            r(60 + i) * 6.28,
          )
        }
        if (r(2) < 0.5) {
          const color = MUTED_CORAL[Math.floor(r(70) * MUTED_CORAL.length)]!
          place(
            k.branch!,
            x0 + (r(71) - 0.5) * 14,
            lerp(-10, -2, r(72)),
            s.setScalar(1 + r(73)),
            color,
            0.05,
            r(74) * 6.28,
          )
        }
        if (r(3) < 0.3) {
          place(
            k.anemone!,
            x0 + (r(80) - 0.5) * 14,
            lerp(-8, -2, r(81)),
            s.setScalar(0.8 + r(82) * 0.6),
            MUTED_CORAL[1]!,
          )
        }
      } else {
        // 深海：暗色岩石＋熱泉管蟲＋發光珊瑚
        if (r(1) < 0.7) {
          const sc = 1.5 + r(10) * 5
          col.setScalar(0.4 + r(11) * 0.15)
          const x = x0 + (r(12) - 0.5) * 20
          place(
            k.rockPlain!,
            x,
            lerp(-22, -3, r(13)),
            s.set(sc * (1 + r(14) * 0.6), sc * 0.8, sc),
            col,
            sc * 0.15,
            r(15) * 6.28,
          )
        }
        if (r(2) < 0.5) {
          const n = 1 + Math.floor(r(20) * 3)
          for (let i = 0; i < n; i++) {
            const x = x0 + (r(30 + i) - 0.5) * 10
            place(
              k.tubeWorm!,
              x,
              lerp(-10, -2, r(40 + i)),
              s.setScalar(0.9 + r(50 + i) * 0.8),
              undefined,
              0,
              r(60 + i) * 6.28,
            )
          }
        }
        if (r(3) < 0.65) {
          const n = 1 + Math.floor(r(70) * 3)
          for (let i = 0; i < n; i++) {
            const color = GLOW_CORAL[Math.floor(r(80 + i) * GLOW_CORAL.length)]!
            const x = x0 + (r(90 + i) - 0.5) * 16
            place(
              k.branchGlow!,
              x,
              lerp(-12, -2, r(100 + i)),
              s.setScalar(0.9 + r(110 + i) * 1.2),
              color,
              0.05,
              r(120 + i) * 6.28,
            )
          }
        }
      }

      // 前景剪影：偶爾在鏡頭前方擺一塊石頭或一小叢海草
      if (r(200) < 0.22) {
        const x = x0 + (r(201) - 0.5) * CLUSTER
        const z = lerp(5, 10, r(202))
        if (r(203) < 0.5 || depth > 140) {
          const sc = 1.2 + r(204) * 1.8
          place(
            this.fgRock,
            x,
            z,
            s.set(sc * 1.4, sc * 0.7, sc),
            undefined,
            sc * 0.2,
            r(205) * 6.28,
          )
        } else {
          for (let i = 0; i < 3; i++) {
            place(
              this.fgKelp,
              x + i * 0.8,
              z + i * 0.3,
              s.setScalar(0.45 + r(206 + i) * 0.2),
              undefined,
              0.2,
              r(210 + i) * 6.28,
            )
          }
        }
      }
    }
    for (const kd of Object.values(k)) kd.commit()
    this.fgRock.commit()
    this.fgKelp.commit()
  }

  /** dist：鏡頭到遊玩平面的距離；halfW/halfH：遊玩平面上可見範圍的一半。 */
  update(camera: THREE.Camera, focus: Focus, dist: number, halfW: number, halfH: number): void {
    const depth = Math.max(0, -focus.y)
    const deep = this.u.uDeep.value
    waterColor(depth, this.fogColor)
    const fog = this.scene.fog as THREE.Fog
    fog.color.copy(this.fogColor)
    fog.near = dist * 0.85
    fog.far = dist + lerp(150, 70, smoothstep(0, 500, depth))
    ;(this.scene.background as THREE.Color).copy(this.fogColor)

    this.hemi.intensity = lerp(1.4, 0.06, smoothstep(0, 450, depth))
    this.sun.intensity = lerp(1.7, 0, smoothstep(0, 320, depth))
    this.sun.position.set(focus.x + 20, 0, 60)
    this.sun.target.position.set(focus.x, focus.y - 100, 0)

    // 深處靠自己身上的光看清周圍
    this.lamp.intensity = smoothstep(60, 350, depth) * 2.4
    this.lamp.distance = 25 + focus.size * 6
    this.lamp.position.set(focus.x, focus.y + focus.size * 0.8, focus.size * 1.5)

    // 海中懸浮微粒：在鏡頭與遊玩平面之間的盒子裡循環，不會跑到水面上
    const cp = camera.position
    const box = [Math.max(60, halfW * 2.6), Math.max(40, halfH * 2.6), dist + 40]
    const center = [cp.x, cp.y, (dist - 40) / 2]
    const drift = [0, -this.u.uTime.value * 0.15, 0]
    const arr = (this.snow.geometry.getAttribute('position') as THREE.BufferAttribute)
      .array as Float32Array
    for (let i = 0; i < SNOW_COUNT; i++) {
      for (let k = 0; k < 3; k++) {
        const size = box[k]!
        const v =
          ((((this.snowBase[i * 3 + k]! * size + drift[k]! - center[k]!) % size) + size) % size) -
          size / 2
        arr[i * 3 + k] = v + center[k]!
      }
      if (arr[i * 3 + 1]! > -0.5) arr[i * 3 + 1] = -1000
    }
    this.snow.geometry.getAttribute('position').needsUpdate = true
    this.snowMat.color.lerpColors(this.snowShallow, this.snowDeep, deep)
    this.snowMat.size = lerp(0.16, 0.26, deep)
    this.snowMat.opacity = lerp(0.55, 0.85, deep)

    // 前景剪影比最近的背景層更暗
    for (const mat of this.fgMats)
      mat.color.copy(this.fogColor).multiplyScalar(lerp(0.35, 0.15, deep))

    this.backdrop.update(this.fogColor, deep, focus.x)
    this.surface.update(dist)
    this.updateRays(focus, depth, halfW)
    this.refreshProps(focus.x)
  }
}
