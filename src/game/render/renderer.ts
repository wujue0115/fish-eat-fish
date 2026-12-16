import { WHALE_SIZE } from '../sim/placement'
import { TrawlerView } from './trawler'
import * as THREE from 'three'
import { boltX } from '../sim/weather'
import { clamp, smoothstep } from '../sim/math'
import { hasTrait, PLAYER_SPECIES, SPECIES, type Species } from '../sim/species'
import { caveDarkness, inCave, waterSpan } from '../sim/terrain'
import { threatOf } from '../sim/threat'
import {
  isAirborne,
  itemScale,
  landmarkScale,
  viewScale,
  type Fish,
  type HurtKind,
  type World,
} from '../sim/world'
import { Environment, type Focus } from './environment'
import { Effects } from './effects'
import { ItemView } from './items'
import { RelicView } from './relics'
import { relicsIn } from '../sim/relics'
import { VitalView } from './vitals'
import { vitalsIn } from '../sim/vitals'
import type { ItemKind } from '../sim/items'
import { Splashes } from './splash'
import { buildSpeciesGeometry, type FishBuildOptions } from './fishGeometry'
import { FishOutlinePass, fishMaskMaterial } from './outlinePass'
import { deformOf, poseOf } from './kinds'
import {
  BASE_FOV,
  CAMERA_TILT,
  DEFORMS,
  haloTexture,
  toonGradient,
  type StyleUniforms,
} from './style'

/** 鏡頭略微俯視，讓側視角也看得出立體感與魚尾擺動；太俯視的話沙地會佔掉大半個畫面。 */

interface Pose {
  yaw: number
  pitch: number
  /** 平滑過的實際移動速度（公尺／秒）。 */
  mvx: number
  mvy: number
}

/** 一般魚種一次最多畫幾隻；玩家另外算。 */
const CAPACITY = 240
/** 模擬一步的時間（秒）：px、py 是上一步的位置。 */
const SIM_STEP = 1 / 60

interface SpeciesMesh {
  mesh: THREE.InstancedMesh
  /** 畫進外框遮罩圖的剪影（共用幾何與 instanceMatrix）。 */
  mask: THREE.InstancedMesh
  phase: THREE.InstancedBufferAttribute
  capacity: number
  count: number
  /** 假光暈的顏色與強度；0 表示這種魚不發光。 */
  halo: THREE.Color
  haloStrength: number
}

/** 一般魚淺海時的外框顏色；玩家用奶油色。 */
const OUTLINE_DARK = new THREE.Color(0x0c1828)
const OUTLINE_PLAYER = new THREE.Color(0xfff1c2)
const HALO_CAP = 400
/** 一般與永久道具共用的顯示倍率，不影響拾取範圍。 */
const PICKUP_VISUAL_SCALE = 0.65
/** 鏡頭的拉近比例：小於 1 時畫面上的魚比較大。 */
const ZOOM = 0.62
/** 直立的手機螢幕比較窄，再拉近一點，魚才不會小到要瞇著眼睛看。 */
const PORTRAIT_ZOOM = 0.72
/**
 * 剛開局的小魚鏡頭再拉遠一點（魚在畫面上小一點，看得到更多周圍），
 * 長到 30 公分時平滑回到平常的比例。
 */
const START_ZOOM_OUT = 1.4
const startZoomOut = (size: number) => 1 + (START_ZOOM_OUT - 1) * (1 - smoothstep(0.2, 0.6, size))
/** 衝刺時視角多張開幾度。 */
const BOOST_FOV = 5

/** 危險標示的顏色。 */
const WARN_POISON = new THREE.Color(0xb04dff)
const WARN_HUNTER = new THREE.Color(0xffc21a)
const WARN_EATS_YOU = new THREE.Color(0xff2a2a)

/**
 * 光暈的顏色：只有會吃魚的掠食者分兩級（黃：會吃魚、紅：吃得下你），有毒的是紫色；
 * 一般的生物不發光。和雷達用同一套判斷（threatOf）。
 */
function warningOf(f: Fish, me: Fish | undefined): THREE.Color | null {
  const t = threatOf(f, me)
  return t === 'eats-you'
    ? WARN_EATS_YOU
    : t === 'poison'
      ? WARN_POISON
      : t === 'hunter'
        ? WARN_HUNTER
        : null
}

function createSpeciesMesh(
  sp: Species,
  capacity: number,
  u: StyleUniforms,
  isPlayer: boolean,
  opts: FishBuildOptions = {},
): SpeciesMesh {
  const geo = buildSpeciesGeometry(sp, opts)
  const deform = deformOf(sp)
  const phase = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1)
  geo.setAttribute('aPhase', phase)
  const mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    gradientMap: toonGradient(),
  })
  if (sp.body.kind === 'jelly') {
    mat.transparent = true
    mat.depthWrite = false
    mat.forceSinglePass = true
  }
  const glowColor = new THREE.Color(sp.fin).multiplyScalar(1.4)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uDeep = u.uDeep
    shader.uniforms.uGlowColor = { value: glowColor }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        attribute float aGlow;
        attribute float aLimb;
        varying float vGlow;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${DEFORMS[deform]}
        vGlow = aGlow;`,
      )
    // 發光部位在深海更亮
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGlowColor;
        uniform float uDeep;
        varying float vGlow;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlowColor * vGlow * (0.35 + uDeep * 1.1);`,
      )
  }
  mat.customProgramCacheKey = () => `creature-${deform}`
  const mesh = new THREE.InstancedMesh(geo, mat, capacity)
  mesh.frustumCulled = false
  mesh.count = 0

  // 外框顏色：淺海深色，越深越亮變成發光輪廓；玩家固定奶油色，一眼就找得到自己
  const deepOutline = isPlayer
    ? OUTLINE_PLAYER
    : sp.glow > 0
      ? new THREE.Color(sp.fin).multiplyScalar(1.2)
      : new THREE.Color(sp.color).lerp(new THREE.Color(0x7fd8ff), 0.6).multiplyScalar(0.8)
  const mask = new THREE.InstancedMesh(
    geo,
    fishMaskMaterial(u, isPlayer ? OUTLINE_PLAYER : OUTLINE_DARK, deepOutline, deform),
    capacity,
  )
  mask.instanceMatrix = mesh.instanceMatrix
  mask.frustumCulled = false
  mask.count = 0

  return {
    mesh,
    mask,
    phase,
    capacity,
    count: 0,
    halo: isPlayer ? OUTLINE_PLAYER.clone() : new THREE.Color(sp.fin),
    haloStrength: isPlayer ? 0.3 : sp.glow * 0.55,
  }
}

const ORIGIN = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

/** 沾上發光藻時玩家的光暈顏色。 */
const ALGAE_GLOW = new THREE.Color(0x5effd0)

/** 長大以後鏡頭多拉近幾成（2 公尺以上拉滿）：只改畫面，雷達和生成範圍不變。 */
const GROWN_ZOOM = 0.2

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  private trawler = new TrawlerView(this.scene)
  private whale = SPECIES.findIndex((s) => s.key === 'blue-whale')
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.15, 700)
  private readonly uniforms: StyleUniforms = {
    uTime: { value: 0 },
    uDeep: { value: 0 },
    uSun: { value: 0 },
  }
  private readonly env: Environment
  /** 每個物種的模型：第一次出現時才建立，三百多種不必一開始全部建好。 */
  private readonly meshes: (SpeciesMesh | undefined)[] = []
  /** 會膨脹的魚種另外一組膨脹後的模型。 */
  private readonly puffed = new Map<number, SpeciesMesh>()
  /** 玩家用的模型（外框顏色不同，和同種的魚分得出來），依形態的物種與是否鼓起來分開。 */
  private readonly playerMeshes = new Map<string, SpeciesMesh>()
  private readonly relics: RelicView
  private readonly vitals: VitalView
  private readonly effects: Effects
  private readonly items: ItemView
  private readonly allMeshes: SpeciesMesh[] = []
  private readonly halos: THREE.InstancedMesh
  /**
   * 危險標示的光暈：有毒的紫色、會攻擊的黃色（吃得下你時轉紅）。一般的生物沒有光暈。
   * 一般混色，淺海的亮背景上也看得出顏色。
   */
  private readonly lockHalos: THREE.InstancedMesh
  private readonly splashes: Splashes
  private alpha = 1
  private readonly outline: FishOutlinePass
  private readonly drawSize = new THREE.Vector2()
  private readonly col = new THREE.Color()
  private readonly phases = new Map<number, number>()
  private readonly poses = new Map<number, Pose>()
  private readonly camPos = new THREE.Vector3()
  private readonly camLook = new THREE.Vector3()
  private readonly lastFocus: Focus = { x: 0, y: -15, size: 1, vx: 0 }
  /** 目前畫面在遊玩平面上看得到的範圍（中心與半寬、半高），用來判斷魚有沒有出現在畫面上。 */
  readonly view = { x: 0, y: 0, halfW: 1, halfH: 1 }
  private camReady = false
  private lead = 0
  private readonly camSpan: [number, number] = [0, 0]
  private dist = 30
  /** 鏡頭跟隨的魚在洞窟裡的程度（平滑過渡，進出洞口時光線慢慢變化）。 */
  private cave = 0
  private cleanupTimer = 0
  private readonly m = new THREE.Matrix4()
  private readonly r = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly raycaster = new THREE.Raycaster()
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  private readonly ndc = new THREE.Vector2()

  constructor(canvas: HTMLCanvasElement, lowPower: boolean) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !lowPower,
      powerPreference: lowPower ? 'low-power' : 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 2))
    this.scene.background = new THREE.Color(0x1f6f9e)
    this.scene.fog = new THREE.Fog(0x1f6f9e, 30, 200)
    this.outline = new FishOutlinePass(lowPower)
    this.env = new Environment(this.scene, this.uniforms)
    this.meshFor(PLAYER_SPECIES)

    // 假發光：魚身後一張加法混合的光暈貼片。側視角下貼片直接面向鏡頭，不用 billboard 計算。
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: haloTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      HALO_CAP,
    )
    this.halos.frustumCulled = false
    this.halos.count = 0
    this.scene.add(this.halos)
    this.lockHalos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: haloTexture(),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        fog: false,
      }),
      HALO_CAP,
    )
    this.lockHalos.frustumCulled = false
    this.lockHalos.count = 0
    this.scene.add(this.lockHalos)
    this.splashes = new Splashes(this.scene)
    this.effects = new Effects(this.scene)
    this.items = new ItemView(this.scene)
    this.relics = new RelicView(this.scene)
    this.vitals = new VitalView(this.scene)
  }

  /** 這個物種的模型，第一次用到時才建立。 */
  private meshFor(species: number, inflated = false): SpeciesMesh | undefined {
    const sp = SPECIES[species]
    if (!sp) return undefined
    let sm = inflated ? this.puffed.get(species) : this.meshes[species]
    if (sm) return sm
    if (inflated && !hasTrait(sp, 'puff')) return undefined
    const isPlayer = species === PLAYER_SPECIES
    sm = createSpeciesMesh(sp, isPlayer ? 32 : CAPACITY, this.uniforms, isPlayer, { inflated })
    if (inflated) this.puffed.set(species, sm)
    else this.meshes[species] = sm
    this.allMeshes.push(sm)
    this.scene.add(sm.mesh)
    this.outline.maskScene.add(sm.mask)
    return sm
  }

  /** 玩家的模型：形態用的物種，外框是玩家的顏色。 */
  private playerMeshFor(species: number, inflated = false): SpeciesMesh | undefined {
    if (species === PLAYER_SPECIES && !inflated) return this.meshFor(species)
    const key = `${species}:${inflated ? 1 : 0}`
    let sm = this.playerMeshes.get(key)
    if (sm) return sm
    const sp = SPECIES[species]
    if (!sp || (inflated && !hasTrait(sp, 'puff'))) return undefined
    sm = createSpeciesMesh(sp, 4, this.uniforms, true, { inflated })
    this.playerMeshes.set(key, sm)
    this.allMeshes.push(sm)
    this.scene.add(sm.mesh)
    this.outline.maskScene.add(sm.mask)
    return sm
  }

  /** 噴墨。 */
  ink(x: number, y: number, size: number): void {
    this.effects.ink(x, y, size)
  }

  /** 電鰻放電的電光。 */
  /** 撿到道具：一圈道具顏色的光擴散開來。 */
  pickup(x: number, y: number, kind: ItemKind | 'relic'): void {
    const big = kind === 'relic' ? 3 : 1
    const r = 1.5 * big * viewScale(this.lastFocus.size)
    this.effects.ring(x, y, r, kind === 'relic' ? 0xffd76a : ItemView.color(kind), 0.6 * big)
    this.effects.ring(x, y, r * 0.6, 0xffffff, 0.35 * big)
  }

  shock(x: number, y: number, radius: number): void {
    this.effects.shock(x, y, radius)
  }

  /** 受傷時的衝擊圈。 */
  hurtFlash(x: number, y: number, size: number, kind: HurtKind): void {
    const color =
      kind === 'venom'
        ? 0xb46cff
        : kind === 'shock'
          ? 0x9ff3ff
          : kind === 'slime'
            ? 0xd8f0a0
            : kind === 'punch'
              ? 0xffb03a
              : 0xff5a5a
    this.effects.ring(x, y, size * 1.6 + 0.6, color, 0.4)
  }

  /** 魚衝出或落回水面時噴出水花。 */
  splash(x: number, size: number, speed: number): void {
    this.splashes.spawn(x, size, speed)
  }

  /** 兩個模擬步之間的插值位置；一步內跳太遠（傳送、重生）就不插值。 */
  private lerpX(f: Fish): number {
    return Math.abs(f.x - f.px) > 20 ? f.x : f.px + (f.x - f.px) * this.alpha
  }

  private lerpY(f: Fish): number {
    return Math.abs(f.y - f.py) > 20 ? f.y : f.py + (f.y - f.py) * this.alpha
  }

  /** 換了一片新的海：地形、造景重建，舊的魚的姿勢清掉，鏡頭直接跳到新的位置。 */
  resetWorld(): void {
    this.env.resetTerrain()
    this.poses.clear()
    this.phases.clear()
    this.camReady = false
  }

  setMobileRatio(limit: number): void {
    const ratio = Math.min(window.devicePixelRatio, limit)
    if (ratio === this.renderer.getPixelRatio()) return
    this.renderer.setPixelRatio(ratio)
    this.syncOutline()
  }

  private syncOutline(): void {
    this.renderer.getDrawingBufferSize(this.drawSize)
    this.outline.setSize(this.drawSize.x, this.drawSize.y, 2.5 * this.renderer.getPixelRatio())
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false)
    this.syncOutline()
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
  }

  /** 世界座標投影到畫面上（-1..1，往右、往上為正；超出 ±1 就在畫面外）。 */
  worldToNdc(x: number, y: number): { x: number; y: number } {
    this.v.set(x, y, 0).project(this.camera)
    return { x: this.v.x, y: this.v.y }
  }

  /** 螢幕座標投影到遊玩平面（z = 0）上的世界座標。 */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.v)
    return hit ? { x: hit.x, y: hit.y } : null
  }

  /**
   * @param alpha 目前時間落在上一個與這一個模擬步之間的比例（0..1），
   *   魚的位置用它插值，畫面更新率和 60 Hz 模擬不同步時也不會一頓一頓。
   */
  render(
    world: World,
    focusFish: Fish | undefined,
    dt: number,
    alpha = 1,
    /** 首頁時不畫玩家的魚，鏡頭仍跟著它，標題後面才不會有一條魚擋著。 */
    hideFocus = false,
  ): void {
    this.alpha = alpha
    this.uniforms.uTime.value += dt
    if (focusFish) {
      this.lastFocus.x = this.lerpX(focusFish)
      this.lastFocus.y = this.lerpY(focusFish)
      this.lastFocus.size = focusFish.size
      this.lastFocus.vx = (focusFish.x - focusFish.px) / SIM_STEP
      // 發光藻的光慢慢亮起、快用完時慢慢暗下
      const glow = Math.max(Math.min(1, focusFish.glowTime / 3), focusFish.mods?.lamp ?? 0)
      this.lastFocus.glow =
        (this.lastFocus.glow ?? 0) + (glow - (this.lastFocus.glow ?? 0)) * Math.min(1, dt * 3)
    }
    // 洞口附近還透著微光，越往裡越暗（微光區 → 全黑）
    const caveTarget = inCave(this.lastFocus.x, this.lastFocus.y)
      ? 0.35 + 0.65 * caveDarkness(this.lastFocus.x, this.lastFocus.y)
      : 0
    this.cave += (caveTarget - this.cave) * Math.min(1, dt * 1.5)
    // 洞窟裡和深海一樣暗，外框與發光部位也跟著亮起來
    // 夜裡淺海也暗下來，發光的生物在夜裡一樣顯眼
    this.uniforms.uDeep.value = Math.max(
      smoothstep(140, 480, -this.lastFocus.y),
      this.cave * 0.8,
      (1 - world.light) * 0.6,
    )
    this.updateFish(world, dt, hideFocus ? focusFish : undefined, focusFish)
    const [halfW, halfH] = this.updateCamera(dt)
    this.view.x = this.camLook.x
    this.view.y = this.camLook.y
    this.view.halfW = halfW
    this.view.halfH = halfH
    this.env.wrecks.chestsTaken = world.chestsTaken
    this.env.wrecks.chestsOpen = world.chestsOpen
    this.trawler.update(world.trawl)
    this.env.clams.taken = world.clamsTaken
    this.env.clams.opened = world.clamsOpen
    this.env.hoards.taken = world.hoardsTaken
    this.env.hoards.opened = world.hoardsOpen
    this.env.update(
      this.camera,
      this.lastFocus,
      this.dist,
      halfW,
      halfH,
      this.cave,
      world.phase,
      world.light,
      world.weather,
      world.lightning,
      boltX(world.time),
    )
    // 衝刺：尾巴冒泡、身旁掠過速度線，鏡頭視角稍微張開，有往前衝的感覺
    const boosting = !!focusFish && focusFish.alive && focusFish.boosting && !hideFocus
    if (boosting)
      this.effects.boostTrail(
        this.lastFocus.x,
        this.lastFocus.y,
        focusFish.vx,
        focusFish.vy,
        focusFish.size,
        dt,
      )
    const fov = BASE_FOV + (boosting ? BOOST_FOV : 0)
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 6)
      this.camera.updateProjectionMatrix()
    }
    this.splashes.update(dt)
    this.effects.update(dt)
    this.items.update(
      world.items,
      this.uniforms.uTime.value,
      itemScale(this.lastFocus.size) * PICKUP_VISUAL_SCALE,
    )
    this.vitals.update(
      vitalsIn(this.view.x - halfW * 1.6, this.view.x + halfW * 1.6),
      world.vitalsTaken,
      this.uniforms.uTime.value,
      landmarkScale(this.lastFocus.size) * PICKUP_VISUAL_SCALE,
    )
    this.relics.update(
      relicsIn(this.view.x - halfW * 1.6, this.view.x + halfW * 1.6),
      world.relicsTaken,
      this.uniforms.uTime.value,
      landmarkScale(this.lastFocus.size),
    )
    this.outline.render(this.renderer, this.scene, this.camera)
  }

  private updateFish(world: World, dt: number, hidden?: Fish, me?: Fish): void {
    for (const sm of this.allMeshes) sm.count = 0
    const time = this.uniforms.uTime.value
    const deep = this.uniforms.uDeep.value
    let haloN = 0
    let lockN = 0
    for (const f of world.fish) {
      // 河豚鼓到一半以上就換成刺球的模型
      if (f === hidden) continue
      const mine = f.playerId !== null
      const ball =
        f.puff >= 0.5
          ? mine
            ? this.playerMeshFor(f.species, true)
            : this.meshFor(f.species, true)
          : undefined
      const sm = ball ?? (mine ? this.playerMeshFor(f.species) : this.meshFor(f.species))
      if (!sm || sm.count >= sm.capacity) continue
      const i = sm.count++
      const style = poseOf(SPECIES[f.species]!)

      // 轉身時繞 y 軸轉半圈（先背對鏡頭再轉過來），看起來像真的掉頭；螃蟹永遠面向鏡頭橫著走
      let pose = this.poses.get(f.id)
      if (!pose) {
        pose = { yaw: f.vx < 0 && !style.front ? Math.PI : 0, pitch: 0, mvx: f.vx, mvy: f.vy }
        this.poses.set(f.id, pose)
      }
      // 掉頭要一點時間（小魚快一點，大魚慢慢轉）
      const turnRate = 1.5 + 2.5 / Math.sqrt(f.size)
      // 轉頭的門檻跟體型走：小魚在原地慢慢晃（每秒不到一個身長）也要看向游的方向，
      // 不然會一直盯著同一邊、甚至倒著游；水平速度太小時維持原本的朝向，避免來回抖
      const turnAt = Math.min(0.2, 0.01 + f.size * 0.15)
      const targetYaw = style.front ? 0 : f.vx > turnAt ? 0 : f.vx < -turnAt ? Math.PI : pose.yaw
      const dy = targetYaw - pose.yaw
      pose.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * turnRate)
      // 在空中時身體完全順著拋物線轉，水裡則限制在比較平的角度
      const air = f.playerId !== null && isAirborne(f)
      const maxPitch = air ? 1.45 : style.maxPitch
      // 抬頭低頭看的是這一步真的移動了多少：卡在岩壁的角落時，速度會在「往牆裡推」和
      // 「被牆擋住歸零」之間每一步來回跳，用速度算的話魚會一直抖
      // 沿著陡壁一步滑上去、一步被擋住時，實際的移動也是一頓一頓的：平滑大約 0.1 秒
      const ks = 1 - Math.exp(-dt * 10)
      pose.mvx += (clamp((f.x - f.px) / SIM_STEP, -40, 40) - pose.mvx) * ks
      pose.mvy += (clamp((f.y - f.py) / SIM_STEP, -40, 40) - pose.mvy) * ks
      const { mvx, mvy } = pose
      // 游得慢的時候身體不會跟著速度方向大角度抬頭低頭
      const spd = Math.hypot(mvx, mvy)
      const settle = air ? 1 : Math.min(1, spd / (0.3 + f.size * 1.5))
      const targetPitch =
        clamp(Math.atan2(mvy, Math.max(Math.abs(mvx), 0.05)), -maxPitch, maxPitch) * settle
      // 上下轉向有角速度上限：從朝上轉到朝下要將近一秒，不會一瞬間翻過去
      const pitchRate = air ? 8 : 1.2 + 0.8 / Math.sqrt(f.size)
      const dp = targetPitch - pose.pitch
      pose.pitch += Math.sign(dp) * Math.min(Math.abs(dp), dt * pitchRate, Math.abs(dp) * dt * 6)
      // 麻痺時全身抖動
      const pitch = pose.pitch + (f.stun > 0 ? Math.sin(time * 45 + f.id) * 0.3 : 0)
      const cp = Math.cos(pitch)
      this.v.set(Math.cos(pose.yaw) * cp, Math.sin(pitch), -Math.sin(pose.yaw) * cp)

      // lookAt 讓本地 +z 指向魚頭方向
      this.m.lookAt(this.v, ORIGIN, UP)
      // 魟、比目魚的背往鏡頭側過來，才看得到扁平的身體
      if (style.roll) this.m.multiply(this.r.makeRotationZ(style.roll * Math.cos(pose.yaw)))
      if (ball) this.m.scale(this.s.setScalar(f.size * (0.85 + 0.15 * f.puff)))
      else if (f.puff > 0) {
        const k = 1 + f.puff * 0.9
        this.m.scale(this.s.set(f.size * k, f.size * k, f.size))
      } else this.m.scale(this.s.setScalar(f.size))
      const x = this.lerpX(f)
      const y = this.lerpY(f)
      this.m.setPosition(x, y, 0)
      sm.mesh.setMatrixAt(i, this.m)

      // 危險的生物帶一圈光：有毒紫色、會攻擊黃色，吃得下你的轉紅並閃得更快
      const warn = f.playerId === null ? warningOf(f, me) : null
      if (warn && lockN < HALO_CAP) {
        const pulse = 0.85 + 0.15 * Math.sin(time * (warn === WARN_EATS_YOU ? 7 : 3) + f.id)
        const r = f.size * 2.8 * pulse + 0.6 * viewScale(me?.size ?? 0.6)
        this.m.makeScale(r, r, 1).setPosition(x, y, -f.size * 0.45)
        this.lockHalos.setMatrixAt(lockN, this.m)
        this.lockHalos.setColorAt(lockN, warn)
        lockN++
      }
      // 沾上發光藻的玩家在淺海也發出一圈綠光
      const algae =
        f.playerId !== null ? Math.max(Math.min(1, f.glowTime / 3), f.mods?.lamp ?? 0) : 0
      const strength = sm.haloStrength * deep + algae * 0.5
      if (strength > 0.02 && haloN < HALO_CAP) {
        const r = f.size * (f.playerId !== null ? 3.2 + algae * 2 : 2.4)
        this.m.makeScale(r, r, 1).setPosition(x, y, -f.size * 0.4)
        this.halos.setMatrixAt(haloN, this.m)
        this.col.copy(sm.halo)
        if (algae > 0) this.col.lerp(ALGAE_GLOW, algae)
        this.halos.setColorAt(haloN, this.col.multiplyScalar(strength))
        haloN++
      }

      // 擺尾的快慢也看真的移動的速度（卡在牆角時不會一下快一下慢）
      const speed = Math.hypot(pose.mvx, pose.mvy)
      const p =
        (this.phases.get(f.id) ?? Math.random() * 10) +
        (dt * (4 + speed * 1.6)) / Math.sqrt(Math.max(0.3, f.size))
      this.phases.set(f.id, p)
      sm.phase.setX(i, p)
    }
    const fall = world.expedition.fall
    if (fall && this.whale >= 0) {
      const sm = this.meshFor(this.whale)
      if (sm && sm.count < sm.capacity) {
        const i = sm.count++
        this.m
          .makeRotationZ(fall.angle ?? 0)
          .multiply(this.r.makeRotationY(Math.PI / 2))
          .multiply(this.r.makeRotationZ(Math.PI))
        this.m.scale(this.s.setScalar(WHALE_SIZE)).setPosition(fall.x, fall.y, 0)
        sm.mesh.setMatrixAt(i, this.m)
        sm.phase.setX(i, -1)
      }
    }
    for (const sm of this.allMeshes) {
      sm.mesh.count = sm.count
      sm.mask.count = sm.count
      sm.mesh.instanceMatrix.needsUpdate = true
      sm.phase.needsUpdate = true
    }
    this.halos.count = haloN
    this.halos.instanceMatrix.needsUpdate = true
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true
    this.lockHalos.count = lockN
    this.lockHalos.instanceMatrix.needsUpdate = true
    if (this.lockHalos.instanceColor) this.lockHalos.instanceColor.needsUpdate = true

    this.cleanupTimer -= dt
    if (this.cleanupTimer <= 0) {
      this.cleanupTimer = 2
      for (const id of this.poses.keys()) {
        if (!world.getFish(id)) {
          this.poses.delete(id)
          this.phases.delete(id)
        }
      }
    }
  }

  /** 側面跟隨鏡頭；距離依體型與螢幕比例調整。回傳遊玩平面上可見範圍的一半 [寬, 高]。 */
  private updateCamera(dt: number): [number, number] {
    const f = this.lastFocus
    const aspect = this.camera.aspect
    // 距離用基本視角算：衝刺時視角張開，畫面就會往外推一點
    const tanH = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2))
    const portrait = aspect < 1
    // 乘上 ZOOM：鏡頭拉近一點，魚在畫面上大一些
    // 看得到的範圍照 viewScale 平滑地跟著體型變大：魚在畫面上一直慢慢變大，
    // 不會在某個大小前後忽快忽慢（30 公分時和原本一樣）
    // 長到 30 公分以後鏡頭再慢慢拉近一些，到 2 公尺拉近兩成：長大了在畫面上看得出來變大
    const g =
      viewScale(f.size) * startZoomOut(f.size) * (1 - GROWN_ZOOM * smoothstep(0.6, 4, f.size))
    const needH = 4.76 * ZOOM * g
    const needW = (portrait ? 5.16 * PORTRAIT_ZOOM : 7.16) * ZOOM * g
    const targetDist = Math.max(needH / tanH, needW / (tanH * aspect))
    this.dist = this.camReady
      ? this.dist + (targetDist - this.dist) * Math.min(1, dt * 2)
      : targetDist
    const halfH = this.dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    const halfW = halfH * aspect

    // 往游動方向多看一點
    this.lead +=
      (clamp(f.vx * 0.5, -halfW * 0.35, halfW * 0.35) - this.lead) * Math.min(1, dt * 1.5)
    const tx = f.x + this.lead
    // 上下跟著魚：貼近海床或海面時稍微收住，但魚永遠在畫面中線上下各一成高度以內
    // （一成畫面高度 = 0.2 個 halfH）
    const band = halfH * 0.2
    let ty = f.y
    // 魚所在那一層的地板（多層的洞窟裡不是最底下那層）
    ty = Math.max(ty, waterSpan(tx, f.y, this.camSpan)[0] + halfH * 0.25)
    ty = Math.min(ty, -halfH * 0.3)
    ty = clamp(ty, f.y - band, f.y + band)

    const desired = this.s.set(tx, ty + this.dist * CAMERA_TILT, this.dist)
    const look = this.v.set(tx, ty, 0)
    if (!this.camReady) {
      this.camPos.copy(desired)
      this.camLook.copy(look)
      this.camReady = true
    } else {
      const k = 1 - Math.exp(-dt * 6)
      this.camPos.lerp(desired, k)
      this.camLook.lerp(look, k)
      // 平滑追趕時也不能讓魚跑出中間那條帶子（衝刺時鏡頭落後也一樣）
      const off = this.camLook.y - clamp(this.camLook.y, f.y - band, f.y + band)
      this.camLook.y -= off
      this.camPos.y -= off
    }
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camLook)
    return [halfW, halfH]
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat?.dispose()
    })
    this.outline.dispose()
    this.renderer.dispose()
  }
}
