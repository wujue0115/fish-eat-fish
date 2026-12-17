import { faultAt, FAULT_DEPTH, SHAFT_X, SHAFT_DEPTH } from '../sim/fault'
import { fossilGeometry, lostGarden } from './lostGardens'
import { regionBlend, regionWidth } from '../sim/lostSea'
import { PropKind } from './propKind'
import { garden, apron } from './gardens'
import {
  glassVase,
  shelfAnchors,
  laceFan,
  shingle,
  buttons,
  scrollCoral,
  mazeCoral,
  bulbAnemone,
  shelfRock,
  flutedSponge,
  plumeWorms,
  smokers,
} from './colonies'
import { patches } from '../sim/habitats'
import { MOUND_CELL, moundIn } from '../sim/mounds'
import { Leviathan } from './leviathan'
import { CLUSTER, kelpBank, kelpHeight } from '../sim/kelp'
import { openingLight, type Opening } from './caveLight'
import { floorFit } from '../sim/placement'
import { GeoRock } from './geoRock'
import * as THREE from 'three'
import { SNOW_TEMP, type Weather } from '../sim/weather'
import { clamp, hash2, lerp, smoothstep } from '../sim/math'
import {
  backdropFloorY,
  biomeAt,
  caveBackZ,
  CAVE_ROOF_BACK_Z,
  CAVE_ROOF_FRONT_Z,
  column,
  newColumn,
  hasRoof,
  caveBiomeAt,
  cavePinchAt,
  type CaveBiome,
  biomeHere,
  surfaceTemp,
  waterBiomeAt,
  whaleFallAt,
  ancientSea,
  getMapSeed,
  type Column,
  GEO_BACK_Z,
  inCave,
  waterSpan,
  wreckAt,
} from '../sim/terrain'
import { geoMouthFloor, systemAt, type CaveSystem } from '../sim/geo'
import { Backdrop } from './backdrop'
import {
  caveCrystalGeometry,
  cavePillarGeometry,
  caveMushroomGeometry,
  caveTuftGeometry,
  speleothemGeometry,
  seaPenGeometry,
  shellGeometry,
  bellStoneGeometry,
  starfishGeometry,
  urchinGeometry,
  gardenEelGeometry,
  bacterialMatGeometry,
  ROOT_DEPTH,
  mangroveCrown,
  mangroveBank,
  mangroveLitter,
  breathingRoots,
  mangroveGeometry,
  musselBedGeometry,
  sargassumGeometry,
  whaleSkeletonGeometry,
} from './props'
import { BIOME_LOOKS, LookBlend } from './biomeLook'
import {
  moundGeometry,
  fingerCoralGeometry,
  ribbonGrassGeometry,
  ribbonKelpGeometry,
  softCoralGeometry,
  withTip,
} from './plants'
import { Seabed, faceZ, apronY } from './seabed'
import { Clams } from './clam'
import { Springs } from './springs'
import { Hoards } from './hoard'
import { Wrecks } from './wreck'
import { WaterSurface } from './surface'
import {
  BASE_FOV,
  CAMERA_TILT,
  haloTexture,
  outlineMaterial,
  propMaterial,
  rayTexture,
  softPlantMaterial,
  type StyleUniforms,
  WATER_CLIP_CAM,
} from './style'

/** 造景的擺放跟著地圖種子變：每一局的珊瑚、海草、沉船位置都不一樣。 */
const mapSalt = () => getMapSeed() * 7919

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

/** 夜裡的淺海：深藍近黑；黃昏時水面附近帶一點橘光。 */
const lostWater = [0x29c9ae, 0x226966, 0x167ec3, 0x152a62].map((c) => new THREE.Color(c))
const lostSun = [1.03, 0.76, 1.12, 0.54]
const lostLight = [0xffedbc, 0xc4e5bd, 0xaff7ff, 0x98b5ff].map((c) => new THREE.Color(c))
const NIGHT_WATER = new THREE.Color(0x0a1838)
const DUSK_WATER = new THREE.Color(0xd9885a)
const SUN_DAY = new THREE.Color(0xffffff)
const SUN_DUSK = new THREE.Color(0xffb27a)
const MOON = new THREE.Color(0x9fb8ff)

const SNOW_COUNT = 1400
const RAY_COUNT = 7

const PROP_RANGE = 230
const FOSSIL_CAP = (2 * Math.ceil(PROP_RANGE / CLUSTER) + 1) * 18

const CORAL_COLORS = [0xf65e59, 0xff9743, 0xd886af, 0xffbf51, 0x53b8ad, 0xca604a].map(
  (h) => new THREE.Color(h),
)
const MUTED_CORAL = [0xc98b6b, 0x8c7aa8, 0x9a6f7f].map((h) => new THREE.Color(h))
const GLOW_CORAL = [0x73d9d2, 0xab94bf, 0x91c9ab, 0x7a9bc5].map((h) => new THREE.Color(h))
const ANEMONE_COLORS = [0xd68683, 0xe0a76a, 0xa18dad].map((h) => new THREE.Color(h))
const FAN_COLORS = [0xc36554, 0xe29364, 0xbc8285, 0xe0bb8b].map((h) => new THREE.Color(h))
const DEEP_FAN_COLORS = [0xd9485f, 0xe07a3f, 0xb5838d, 0xf2e8cf].map((h) => new THREE.Color(h))
const SPONGE_COLORS = [0xd3a759, 0xc57942, 0x9282a5, 0xba767a, 0x6eacb4].map(
  (h) => new THREE.Color(h),
)
const STAR_COLORS = [0xc76d47, 0xbe5143, 0xe3b875, 0x98748c, 0x668daa].map(
  (h) => new THREE.Color(h),
)
const SHELL_COLORS = [0xffe5d9, 0xffcad4, 0xf4d6a0, 0xffffff].map((h) => new THREE.Color(h))
const CRYSTAL_COLORS = [0x83cfdb, 0x98a6d8, 0x69c4bd, 0xb39bc9].map((h) => new THREE.Color(h))
const MUSHROOM_COLORS = [0xa9dd75, 0x63deda, 0xe0bf78, 0x8dbcdc].map((h) => new THREE.Color(h))
/** 冰洞的冰柱與冰晶：白到淡藍。 */
const ICE_COLORS = [0xffffff, 0xd8f4ff, 0xa8e2ff].map((h) => new THREE.Color(h))
/** 發光洞的發光蕈與晶體：青綠、藍綠。 */
const GLOW_COLORS = [0x5effd0, 0x3ee6ff, 0x9dff7a].map((h) => new THREE.Color(h))

/** 洞窟裡同時亮著的發光造景光源數。 */
const CAVE_LIGHTS = 3

type CaveProp =
  | 'bell'
  | 'stalactite'
  | 'stalagmite'
  | 'crystal'
  | 'mushroom'
  | 'tuft'
  | 'rock'
  | 'none'
/** 新洞窟系統裡，一個區塊試著放幾個造景（有的位置不合適會跳過）。 */
const GEO_PROPS_PER_CLUSTER = 40
/** 每種洞窟一個區塊裡最多放幾個造景。 */
const CAVE_PROP_COUNT: Readonly<Record<CaveBiome, number>> = {
  cave: 23,
  crystal: 30,
  cavern: 22,
  undersea: 18,
  lavatube: 14,
  icecave: 24,
  seacave: 17,
  glowcave: 30,
  wreckhold: 0,
}
/** 每種洞窟的造景組成（t 是 0..1 的亂數）。 */
const CAVE_PROP_MIX: Readonly<Record<CaveBiome, (t: number) => CaveProp>> = {
  // 石灰岩溶洞：滴水石為主，角落有一叢叢發光絲和少數發光蕈
  cave: (t) =>
    t < 0.07
      ? 'bell'
      : t < 0.42
        ? 'stalactite'
        : t < 0.72
          ? 'stalagmite'
          : t < 0.88
            ? 'tuft'
            : t < 0.94
              ? 'mushroom'
              : 'crystal',
  crystal: (t) => (t < 0.12 ? 'stalactite' : t < 0.32 ? 'rock' : 'crystal'),
  cavern: (t) =>
    t < 0.14 ? 'stalactite' : t < 0.54 ? 'stalagmite' : t < 0.65 ? 'mushroom' : 'tuft',
  undersea: (t) =>
    t < 0.06
      ? 'bell'
      : t < 0.15
        ? 'stalactite'
        : t < 0.34
          ? 'stalagmite'
          : t < 0.65
            ? 'rock'
            : t < 0.82
              ? 'tuft'
              : 'mushroom',
  lavatube: (t) => (t < 0.74 ? 'rock' : 'stalagmite'),
  icecave: (t) => (t < 0.58 ? 'stalactite' : t < 0.72 ? 'stalagmite' : 'crystal'),
  seacave: (t) => (t < 0.3 ? 'stalactite' : t < 0.6 ? 'rock' : t < 0.8 ? 'tuft' : 'none'),
  glowcave: (t) =>
    t < 0.2
      ? 'stalactite'
      : t < 0.3
        ? 'stalagmite'
        : t < 0.48
          ? 'crystal'
          : t < 0.58
            ? 'mushroom'
            : 'tuft',
  wreckhold: () => 'none',
}
/** 冷水珊瑚（如 Lophelia）：白色、奶油色與橘色。 */
const COLD_CORAL = [0xf5f0e6, 0xffd9b8, 0xff8a5c, 0xffb38a].map((h) => new THREE.Color(h))
/** 洞窟裡的水色：幾乎全黑，只剩一點藍。 */
const CAVE_WATER = new THREE.Color(0x04060e)

export interface Focus {
  x: number
  y: number
  size: number
  vx: number
  /** 沾上發光藻的亮度 0..1。 */
  glow?: number
}

/** 石頭模型前後方向的半徑（每一單位縮放）。 */
const ROCK_DEPTH = 1.45
/** 石頭前緣至少離遊玩平面這麼遠。 */
const ROCK_GAP = 1

const weatherTmp = new THREE.Color()
const FAULT_WATER = new THREE.Color(0x040e21)
const FLASH_WATER = new THREE.Color(0xb8d4ff)

interface LostProp {
  kind: PropKind
  transform: THREE.Matrix4
  tint: THREE.Color
  shadow: number
}

export class Environment {
  private readonly lostCells = new Map<number, LostProp[]>()

  private readonly hemi = new THREE.HemisphereLight(0xdff6ff, 0x24405a, 1.3)
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.6)
  private readonly lamp = new THREE.PointLight(0xcfeeff, 0, 40, 0)
  /**
   * 洞窟裡的光源：會發光的晶簇、發光蕈。數量固定（改光源數目要重新編譯所有材質），
   * 每一幀掛到離玩家最近的幾處發光造景上。
   */
  private readonly caveLights = Array.from(
    { length: CAVE_LIGHTS },
    () => new THREE.PointLight(0xffffff, 0, 14, 0),
  )
  /** 目前造景裡會發光的位置（重建造景時重算）。 */
  private readonly glowSpots: { x: number; y: number; z: number; color: THREE.Color }[] = []
  private readonly snowBase = new Float32Array(SNOW_COUNT * 3)
  private readonly snow: THREE.Points
  private readonly snowMat: THREE.PointsMaterial
  private readonly snowShallow = new THREE.Color(0xe8f6ff)
  private readonly snowDeep = new THREE.Color(0x5ffbf1)
  private readonly nearestGlow = new Int32Array(CAVE_LIGHTS)
  private readonly glowDistance = new Float64Array(CAVE_LIGHTS)
  private opening: Opening | null = null
  private sampleX = Infinity
  private sampleY = Infinity
  private readonly rays: THREE.InstancedMesh
  private readonly giant: Leviathan
  private readonly backdrop: Backdrop
  private readonly surface: WaterSurface
  private readonly fogColor = new THREE.Color()
  private readonly anchors: ReturnType<typeof shelfAnchors>
  private readonly kinds: Record<string, PropKind>
  private readonly seabed: Seabed
  private readonly geoRock: GeoRock
  readonly wrecks: Wrecks
  readonly clams: Clams
  private readonly springs: Springs
  readonly hoards: Hoards
  private readonly col: Column = newColumn()
  private lastCell = Number.NaN

  constructor(
    private readonly scene: THREE.Scene,
    private readonly u: StyleUniforms,
  ) {
    scene.add(this.hemi, this.sun, this.sun.target, this.lamp, ...this.caveLights)
    this.seabed = new Seabed(scene, u)
    this.geoRock = new GeoRock(scene)
    this.wrecks = new Wrecks(scene)
    this.clams = new Clams(scene)
    this.springs = new Springs(scene)
    this.hoards = new Hoards(scene)
    this.giant = new Leviathan(scene)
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
    const dark = new THREE.Color(0x0c1828)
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
    // 植物與珊瑚：柔和漸層光、不畫外框
    const plant = (geo: THREE.BufferGeometry, cap: number, sway = 0) =>
      new PropKind(scene, geo, softPlantMaterial(u, sway), cap, null)
    const tree = (geo: THREE.BufferGeometry, tip: number) =>
      new PropKind(scene, withTip(geo, tip), softPlantMaterial(u, 0, true), 80, null)
    this.kinds = {
      archaeocyath: plant(fossilGeometry(0), FOSSIL_CAP),
      layerReef: plant(fossilGeometry(1), FOSSIL_CAP),
      saucer: plant(fossilGeometry(2), FOSSIL_CAP),
      rudist: plant(fossilGeometry(3), FOSSIL_CAP),
      colony: plant(softCoralGeometry(39, { colony: true }), 180),
      mound: plant(moundGeometry(), 64),
      kelpS: plant(ribbonKelpGeometry(7, 11), 360, 0.05),
      kelpM: plant(ribbonKelpGeometry(13, 23), 360, 0.05),
      kelpL: plant(ribbonKelpGeometry(20, 37), 120, 0.05),
      seagrass: plant(ribbonGrassGeometry(5), 780, 0.12),
      eelgrass: plant(ribbonGrassGeometry(47, 0.61, 0.27), 850, 0.14),
      broadGrass: plant(ribbonGrassGeometry(71, 1.55, -0.18), 780, 0.09),
      ledge: plant(shelfRock(13, false), 360),
      ridge: plant(shelfRock(8, false), 48),
      gravel: plant(shingle(21), 760),
      buttons: plant(buttons(35), 270),
      branch: plant(softCoralGeometry(5, { depth: 5, flat: 0.6 }), 360),
      branchGlow: plant(softCoralGeometry(9, { depth: 5, flat: 0.6, glowTips: true }), 160),
      table: plant(scrollCoral(3), 360),
      brain: plant(mazeCoral(7), 360),
      pillar: plant(fingerCoralGeometry(4), 360),
      fan: plant(laceFan(6), 360, 0.02),
      barrel: plant(flutedSponge(2, true), 360),
      tubeSponge: plant(flutedSponge(8), 360),
      rockMossy: plant(shelfRock(2, true), 360),
      rockPlain: plant(shelfRock(4, false), 260),
      tubeWorm: plant(plumeWorms(6), 360),
      anemone: plant(bulbAnemone(8), 360, 0.25),
      starfish: plant(withTip(starfishGeometry(), 0.2), 200),
      shell: plant(withTip(shellGeometry(), 0.2), 360),
      urchin: plant(withTip(urchinGeometry(3), 0.15), 360),
      seaPen: plant(withTip(seaPenGeometry(5), 0.25), 360, 0.03),
      crystal: plant(withTip(caveCrystalGeometry(7), 0.15), 400),
      crystal2: plant(withTip(caveCrystalGeometry(23), 0.15), 300),
      mushroom: plant(withTip(caveMushroomGeometry(3), 0.05), 300),
      mushroom2: plant(withTip(caveMushroomGeometry(11), 0.05), 300),
      tuft: plant(withTip(caveTuftGeometry(5), 0.1), 400, 0.15),
      pillarBack: plant(withTip(cavePillarGeometry(), 0), 64),
      stalactite: plant(withTip(speleothemGeometry(4, true), 0.03), 220),
      stalactite2: plant(withTip(speleothemGeometry(15, true), 0.03), 220),
      bell: plant(withTip(bellStoneGeometry(12), 0.1), 80),
      stalagmite: plant(withTip(speleothemGeometry(9, false), 0.04), 160),
      stalagmite2: plant(withTip(speleothemGeometry(21, false), 0.04), 160),
      pneumatophores: plant(withTip(breathingRoots(), 0.025), 360),
      bank: tree(mangroveBank(), 0),
      bankB: tree(mangroveBank(234), 0),
      leafLitter: plant(withTip(mangroveLitter(), 0.025), 360),
      crownA: tree(mangroveCrown(3), 0.045),
      crownB: tree(mangroveCrown(28), 0.045),
      mangroveA: tree(mangroveGeometry(3), 0.015),
      mangroveB: tree(mangroveGeometry(28), 0.015),
      sargassum: plant(withTip(sargassumGeometry(5), 0.25), 220, 0.06),
      mussels: plant(withTip(musselBedGeometry(4), 0.15), 360),
      bacterialMat: plant(withTip(bacterialMatGeometry(6), 0.15), 90),
      gardenEel: kind(gardenEelGeometry(3), 500, 0.12, [0.012, 0.016]),
      iceberg: plant(shelfRock(5, false, true), 40),
      chimney: plant(smokers(7), 100),
      whale: plant(withTip(whaleSkeletonGeometry(), 0.15), 4),
      glassSponge: plant(glassVase(), 360, 0.01),
      caveRock: plant(shelfRock(6, false), 220),
    }
    this.anchors = shelfAnchors(this.kinds.ledge!.mesh.geometry)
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

  /** 把洞窟光源掛到離玩家最近的發光造景上；不在洞裡就全部關掉。 */
  private updateCaveLights(focus: Focus, cave: number, daylight: number): void {
    // 玩家移動一公尺後才重查通道，避免每幀掃描。借用一盞既有燈照亮入口。
    if (cave < 0.01 || cave > 0.99 || daylight < 0.01 || focus.y < -130) {
      this.opening = null
      this.sampleX = Infinity
    } else if ((this.sampleX - focus.x) ** 2 + (this.sampleY - focus.y) ** 2 > 1) {
      this.opening = openingLight(focus.x, focus.y)
      this.sampleX = focus.x
      this.sampleY = focus.y
    }
    // 僅保留燈數所需的最近點，不逐幀配置候選陣列或排序整個洞室。
    const near = this.nearestGlow
    const distances = this.glowDistance
    near.fill(-1)
    distances.fill(50 * 50)
    if (cave > 0.02) {
      for (let i = 0; i < this.glowSpots.length; i++) {
        const g = this.glowSpots[i]!
        const d = (g.x - focus.x) ** 2 + (g.y - focus.y) ** 2
        let k = CAVE_LIGHTS - 1
        if (d >= distances[k]!) continue
        while (k > 0 && d < distances[k - 1]!) {
          distances[k] = distances[k - 1]!
          near[k] = near[k - 1]!
          k--
        }
        distances[k] = d
        near[k] = i
      }
    }
    this.caveLights.forEach((l, k) => {
      if (k === CAVE_LIGHTS - 1 && this.opening && this.opening.strength > 0.02) {
        const o = this.opening
        l.position.set(o.x, o.y, 1)
        l.color.setHex(0x8deaff)
        l.distance = 36
        l.intensity = 2.1 * daylight * o.strength * smoothstep(0.01, 0.3, cave)
        return
      }
      l.distance = 14
      const n = near[k]!
      if (n < 0) {
        l.intensity = 0
        return
      }
      const g = this.glowSpots[n]!
      l.position.set(g.x, g.y, g.z + 1.5)
      l.color.copy(g.color)
      l.intensity = 1.8 * cave
    })
  }

  private updateRays(focus: Focus, depth: number, halfW: number, cave: number, boost = 1): void {
    // 清澈的外洋光束照得更深
    const strength = (1 - smoothstep(20, 130 * Math.min(1.6, boost), depth)) * (1 - cave) * boost
    this.rays.visible = strength > 0.01
    if (!this.rays.visible) return
    ;(this.rays.material as THREE.MeshBasicMaterial).opacity = 0.115 * strength
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const p = new THREE.Vector3()
    const sc = new THREE.Vector3()
    const t = this.u.uTime.value
    // 間距只跟著穩定的畫面寬度、而且一次跳兩倍：衝刺時視角張開、魚慢慢長大時，
    // 光束都不會每一幀換位置
    const spacing = 14 * Math.pow(2, Math.ceil(Math.log2(Math.max(1, (halfW * 0.6) / 14))))
    const base = Math.floor(focus.x / spacing)
    for (let i = 0; i < RAY_COUNT; i++) {
      const cell = base + i - Math.floor(RAY_COUNT / 2)
      const x = (cell + hash2(cell, 0, 301)) * spacing
      const z = lerp(-22, -6, hash2(cell, 0, 302))
      const w = (5 + hash2(cell, 0, 303) * 10) * (1 + Math.sin(t * 0.4 + cell) * 0.25)
      q.setFromEuler(e.set(0, 0, -0.28 + Math.sin(t * 0.15 + cell * 1.7) * 0.05))
      m.compose(p.set(x, 0, z), q, sc.set(w, 80 + hash2(cell, 0, 304) * 60, 1))
      this.rays.setMatrixAt(i, m)
    }
    this.rays.instanceMatrix.needsUpdate = true
  }

  /**
   * 造景要放的地面高度。洞窟那幾欄，岩層範圍內的造景放在洞頂岩層上面（外側海床），
   * 沒有岩頂的入口凹地就不放（交給洞窟造景）。回傳 null 表示這裡不放。
   */
  private groundY(x: number, z: number): number | null {
    if (z > -14 && (wreckAt(x) || geoMouthFloor(x) !== null)) return null
    const c = column(x, this.col)
    if (c.cave && z > CAVE_ROOF_BACK_Z - 1.5) {
      if (!hasRoof(c) || z > CAVE_ROOF_FRONT_Z - 0.4) return null
      return c.seabed
    }
    return z > 0 ? apronY(x, z) : backdropFloorY(x, z)
  }

  /**
   * 依深度與生物群落擺放造景聚落：
   * 淺海有珊瑚礁、海草林、海草原、岩礁四種群落；暮光層是岩石、柳珊瑚與海綿；
   * 深海是熱泉管蟲、發光珊瑚與海鰓。洞窟裡有鐘乳石、石筍、發光水晶與發光蕈。
   * 位置由格子座標決定，所以每次回來都一樣。
   */
  /** 換了地圖：海床、造景、遠景都依新的地形重建。 */
  resetTerrain(): void {
    this.lostCells.clear()
    this.giant.reset()
    this.opening = null
    this.sampleX = Infinity
    this.lastCell = Number.NaN
    this.seabed.reset()
    this.geoRock.reset()
    this.wrecks.reset()
    this.clams.reset()
    this.springs.reset()
    this.hoards.reset()
    this.backdrop.reset()
  }

  private readonly propView = new THREE.Frustum()
  private readonly projection = new THREE.Matrix4()
  private readonly eye = new THREE.Vector3(Infinity, Infinity, Infinity)
  private viewWidth = 0
  private viewHeight = 0

  private refreshProps(focusX: number, camera: THREE.Camera, halfW: number, halfH: number): void {
    const rebuild = Math.floor(focusX / CLUSTER) !== this.lastCell
    if (
      !rebuild &&
      this.eye.distanceToSquared(camera.position) < 4 &&
      Math.abs(halfW - this.viewWidth) < halfW * 0.025 &&
      Math.abs(halfH - this.viewHeight) < halfH * 0.025
    )
      return
    if (rebuild) this.populateProps(focusX)
    this.eye.copy(camera.position)
    this.viewWidth = halfW
    this.viewHeight = halfH
    camera.updateMatrixWorld()
    this.propView.setFromProjectionMatrix(
      this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const plane of this.propView.planes) plane.constant += 3 + Math.max(halfW, halfH) * 0.05
    for (const kind of Object.values(this.kinds)) kind.commit(this.propView, rebuild)
  }

  private populateProps(focusX: number): void {
    const cell = Math.floor(focusX / CLUSTER)
    if (cell === this.lastCell) return
    this.lastCell = cell

    const k = this.kinds
    for (const kd of Object.values(k)) kd.reset()
    this.glowSpots.length = 0

    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    const shadows = this.seabed.shadows
    shadows.reset((cell + 0.5) * CLUSTER)
    const span = Math.ceil(PROP_RANGE / CLUSTER)
    const pick = <T>(arr: readonly T[], t: number): T => arr[Math.floor(t * arr.length)]!

    const up = new THREE.Vector3(0, 1, 0)
    const normal = new THREE.Vector3()
    const yaw = new THREE.Quaternion()
    const align = (dx: number, dz: number, rot: number) => {
      normal.set(-dx, 1, -dz).normalize()
      q.setFromUnitVectors(up, normal).multiply(yaw.setFromAxisAngle(up, rot))
    }

    /** 放一個造景；room 是可用高度（例如水深），放不下就不放。回傳是否放了。 */
    const place = (
      kind: PropKind,
      x: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      sink = 0,
      rotY = 0,
    ): boolean => {
      const y = this.groundY(x, z)
      if (y === null) return false
      // 貼底的小物沿著沙面的兩個方向傾斜。直立的海藻、樹幹保留生長方向。
      if (
        z > 1.9 ||
        kind === k.shell ||
        kind === k.starfish ||
        kind === k.archaeocyath ||
        kind === k.layerReef ||
        kind === k.saucer ||
        kind === k.rudist ||
        kind === k.urchin ||
        kind === k.leafLitter ||
        kind === k.gravel
      ) {
        const r = Math.max(0.2, 0.5 * scale.x)
        const left = this.groundY(x - r, z),
          right = this.groundY(x + r, z)
        const back = this.groundY(x, z - r),
          front = this.groundY(x, z + r)
        if (left === null || right === null || back === null || front === null) return false
        if (Math.abs(left + right - 2 * y) > 0.3 || Math.abs(front + back - 2 * y) > 0.3)
          return false
        align((right - left) / (2 * r), (front - back) / (2 * r), rotY)
      } else q.setFromEuler(e.set(0, rotY, 0))
      m.compose(p.set(x, y - sink, z), q, scale)
      kind.add(m, color)
      if (kind !== k.leafLitter)
        shadows.stamp(
          x,
          z,
          scale.x * (kind === k.rockPlain || kind === k.rockMossy || kind === k.ledge ? 1.9 : 1.32),
        )
      return true
    }
    /** 直接指定 y（洞窟裡用）。 */
    const placeAt = (
      kind: PropKind,
      x: number,
      y: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      rotY = 0,
    ) => {
      if (kind === k.whale) {
        // 骨架橫跨二十多公尺，區分背景海床與洞室內的實際水層。
        const cave = z > -10
        const bounds: [number, number] = [0, 0]
        const ground = (dx: number) =>
          cave ? waterSpan(x + dx, y + 2, bounds)[0] : this.groundY(x + dx, z)
        const r = 10 * scale.x
        const left = ground(-r),
          right = ground(r)
        if (left === null || right === null) return
        const slope = (right - left) / (2 * r)
        if (Math.abs(slope) > 0.9) return
        let base = -Infinity
        for (let i = -10; i <= 12; i++) {
          const dx = i * scale.x
          const h = ground(dx)
          if (
            h === null ||
            Math.abs(h - y - dx * slope) > 1.1 ||
            (cave && bounds[1] - h < 4 * scale.y)
          )
            return
          base = Math.max(base, h - dx * slope)
        }
        y = base
        align(slope, 0, rotY)
      } else if (kind === k.shell) {
        const fit = floorFit(x, y, 0.55 * scale.x, 0.4 * scale.y)
        if (!fit) return
        align(fit.slope, 0, rotY)
        y += fit.lift
      } else q.setFromEuler(e.set(0, rotY, 0))
      m.compose(p.set(x, y, z), q, scale)
      kind.add(m, color)
    }
    const rock = (x: number, z: number, sc: number, mossy: boolean, shade: number, rot: number) => {
      col.setScalar(shade)
      // 石頭前後的半徑大約 1.4 × sc：大石頭要往後推，前緣才不會凸到遊玩平面前面蓋住魚
      z = Math.min(z, -ROCK_GAP - ROCK_DEPTH * sc)
      place(
        mossy ? k.rockMossy! : k.rockPlain!,
        x,
        z,
        s.set(sc * 1.3, sc * 0.8, sc),
        col,
        sc * 0.15,
        rot,
      )
    }

    // Reserve instance slots for playable cover before background scenery.
    const zAxis = new THREE.Vector3(0, 0, 1)
    const first = Math.floor(((cell - span) * CLUSTER) / MOUND_CELL)
    const last = Math.ceil(((cell + span + 1) * CLUSTER) / MOUND_CELL)
    for (let i = first; i < last; i++) {
      const core = moundIn(i)
      if (core) {
        m.makeScale(core.radius, core.height, core.radius * 0.62).setPosition(core.x, core.base, 0)
        k.mound!.add(m, col.setHex(core.color))
        shadows.stamp(core.x, 0, core.radius)
      }
      for (const patch of patches(i)) {
        q.setFromAxisAngle(zAxis, patch.angle)
        const size = patch.scale
        m.compose(p.set(patch.x, patch.y, -0.21), q, s.set(size, size, size * 0.36))
        k[patch.kind === 'branch' ? 'colony' : patch.kind]!.add(m, col.setHex(patch.color))
      }
    }
    for (const id of this.lostCells.keys())
      if (Math.abs(id - cell) > span) this.lostCells.delete(id)
    // Fill finite instance pools outwards from the camera.
    for (let offset = 0; offset <= span * 2; offset++) {
      const cx = cell + (offset % 2 === 0 ? offset / 2 : -(offset + 1) / 2)
      const r = (i: number) => hash2(cx, i, 500 + mapSalt())
      const x0 = (cx + 0.5) * CLUSTER
      if (ancientSea()) {
        // Replay only the visible window. Positions, normals and tint depend
        // solely on the map and cell, but shadows use the current camera origin.
        const cached = this.lostCells.get(cx)
        if (cached) {
          for (const { kind, transform, tint, shadow } of cached) {
            kind.add(transform, tint)
            shadows.stamp(transform.elements[12], transform.elements[14], shadow)
          }
          continue
        }
        const props: LostProp[] = []
        this.lostCells.set(cx, props)
        lostGarden(x0, r, (piece, x, z, size, tint, rot) => {
          const model = k[piece]!
          const stone = piece === 'ledge' || piece === 'gravel'
          const back = z < 0 ? Math.min(z, -1 - size) : z
          const y = this.groundY(x, back)
          if (y === null || y + model.mesh.geometry.boundingBox!.max.y * size > -1) return
          // Only sparse stone remains in the deep channel.
          if (!stone && y < -280 && piece !== 'fan') return
          if (
            place(
              model,
              x,
              back,
              s.set(size, stone ? size * 0.54 : size, size * 0.74),
              col.setHex(tint),
              size * (stone ? 0.13 : 0.08),
              rot,
            )
          )
            props.push({
              kind: model,
              transform: m.clone(),
              tint: col.clone(),
              shadow: size * (piece === 'ledge' ? 1.9 : 1.32),
            })
        })
        continue
      }
      const c0 = column(x0, this.col)
      const depth = -c0.seabed
      const caveHere = c0.cave
      const jitter = (i: number, w = 18) => x0 + (r(i) - 0.5) * w
      const biome = biomeAt(x0)

      garden(biome, x0, CLUSTER, r, (piece, x, z, size, color, rot) => {
        const stone = piece === 'ledge' || piece === 'gravel' || piece === 'rockMossy'
        const grass = piece === 'broadGrass' || piece === 'eelgrass' || piece === 'seagrass'
        const ribbon = piece === 'kelpM' || piece === 'kelpS'
        const ownColor =
          stone ||
          piece === 'tubeWorm' ||
          piece === 'mussels' ||
          piece === 'urchin' ||
          piece === 'leafLitter' ||
          piece === 'pneumatophores' ||
          ribbon
        const height = k[piece]!.mesh.geometry.boundingBox!.max.y
        if (-backdropFloorY(x, z) < height * size + 1) return
        const sz = stone ? 0.63 : grass ? 0.81 : 1
        const width = stone ? 1.47 : grass ? 1.27 : 1
        const sink = piece === 'shell' || piece === 'urchin' ? 0 : stone ? 0.14 : 0.069
        place(
          k[piece]!,
          x,
          Math.min(z, -0.8 - size * 0.66),
          s.set(size * width, size * sz, size * 0.68),
          ownColor ? undefined : col.setHex(color),
          sink * size,
          rot,
        )
      })

      if (!caveHere && !wreckAt(x0)) {
        apron(biome, x0, CLUSTER, r, (piece, x, z, size, tint, rot) => {
          if (
            column(x, this.col).cave ||
            geoMouthFloor(x) !== null ||
            wreckAt(x) ||
            Math.abs(apronY(x + 1, z) - apronY(x - 1, z)) > 0.8
          )
            return
          const model = k[piece]!
          const pebble = piece === 'gravel' || piece === 'rockMossy'
          const grass = piece === 'seagrass' || piece === 'eelgrass' || piece === 'broadGrass'
          const ownColor =
            pebble ||
            piece === 'tubeWorm' ||
            piece === 'urchin' ||
            piece === 'mussels' ||
            piece === 'leafLitter'
          const h = Math.min(size, (z * 0.17) / (model.mesh.geometry.boundingBox!.max.y || 1))
          place(
            model,
            x,
            z,
            s.set(size * (pebble ? 1.32 : 1), h, size * 0.63),
            col.setHex(ownColor ? 0xffffff : tint).multiplyScalar(grass ? 0.94 : 0.77),
            piece === 'shell' || piece === 'urchin' ? 0 : 0.044,
            rot,
          )
        })
      }
      // Deeper banks form a broken backdrop behind the close colonies. Attach
      // the fans to the terraces, with a lower ring of plates on the shoulders.
      if (biome === 'reef' || biome === 'coldcoral' || biome === 'sponge' || biome === 'rocky') {
        for (let j = 0; j < 3; j++) {
          const id = 8500 + j * 40
          const x = x0 + (j - 1) * 9.2 + (r(id) - 0.5) * 4
          const z = -8 - r(id + 1) * 6
          const y = this.groundY(x, z)
          if (y === null || y > -5) continue
          const w = 3.2 + r(id + 2) * 2.25
          const h = Math.min(-y * 0.44, 2.5 + 4.6 * r(id + 3))
          const base = y - h * 0.19
          placeAt(k.ledge!, x, base, z, s.set(w, h, w * 0.67), col.setHex(0x8fc1bb))
          shadows.stamp(x, z, w * 2)
          for (let i = 0; i < 7; i++) {
            const key = id + 5 + i * 4
            const anchor = this.anchors[i]!
            if (!Number.isFinite(anchor.y)) continue
            const scale = (0.85 + r(key) * 0.75) * (i % 2 ? 1.35 : 0.93)
            const kind =
              biome === 'sponge'
                ? i % 2
                  ? k.glassSponge!
                  : k.barrel!
                : biome === 'rocky'
                  ? i % 2
                    ? k.fan!
                    : k.tubeSponge!
                  : i % 2
                    ? i === 3
                      ? k.colony!
                      : k.pillar!
                    : i === 0 || i === 6
                      ? k.table!
                      : k.brain!
            const tint =
              biome === 'coldcoral' ? COLD_CORAL : biome === 'sponge' ? SPONGE_COLORS : CORAL_COLORS
            const py = base + h * anchor.y - 0.12 * scale
            if (py + scale * 2.3 > -0.4) continue
            placeAt(
              kind,
              x + anchor.x * w,
              py,
              z + w * 0.67 * anchor.z,
              s.set(scale, scale, scale * 0.76),
              pick(tint, r(key + 1)),
              r(key + 2) - 0.5,
            )
          }
        }
      }

      // 礁冠與側生薄盤共用岩座座標，避免浮在坡面。大型造景留在游動平面後方。
      if (biome === 'reef' || biome === 'rocky' || biome === 'wreck' || biome === 'coldcoral') {
        const x = jitter(2000, 17),
          z = lerp(-13, -6, r(2001))
        const y = this.groundY(x, z)
        const size = 3.2 + r(2002) * 2.5
        if (y !== null && y < -size - 3) {
          const cold = biome === 'coldcoral'
          const h = size * (biome === 'rocky' ? 1.15 : 0.69 + r(2005) * 0.54)
          shadows.stamp(x, z, size * 2.35)
          placeAt(k.ledge!, x, y - 0.25, z, s.set(size, h, size * 0.68), col.setHex(0x668fa2))
          // 大岩座兩側以不同高度的階地收尾，枝珊瑚和海扇長在受光的岩肩。
          for (let step = 0; step < 3; step++) {
            const side = step === 1 ? 1 : -1
            const dx = step === 2 ? -0.19 : side * (0.72 + r(2200 + step) * 0.26)
            const sx = x + dx * size,
              sz = z + (step === 2 ? 0.63 : 0.22) * size
            const base = this.groundY(sx, sz)
            if (base === null || Math.abs(base - y) > size * 0.6) continue
            const width = size * (0.45 + r(2210 + step) * 0.36)
            const rise = h * (step === 2 ? 0.34 : 0.38 + r(2220 + step) * 0.37)
            placeAt(
              k.ledge!,
              sx,
              base - rise * 0.12,
              sz,
              s.set(width, rise, width * 0.78),
              col.setHex(step === 2 ? 0x7099a4 : 0x92bfc1),
              r(2230 + step) * 6,
            )
            shadows.stamp(sx, sz, width * 2)
            const sc = width * 0.62
            placeAt(
              step === 2 ? k.tubeSponge! : step === 1 ? k.fan! : k.pillar!,
              sx,
              base + rise * 0.86,
              sz,
              s.set(sc, sc * (0.67 + r(2240 + step) * 0.56), sc),
              pick(cold ? COLD_CORAL : CORAL_COLORS, r(2250 + step)),
              r(2260 + step) - 0.5,
            )
          }
          const color = pick(cold ? COLD_CORAL : CORAL_COLORS, r(2003))
          placeAt(
            biome === 'rocky' ? k.fan! : cold || r(2006) < 0.6 ? k.branch! : k.table!,
            x,
            y + h * 0.88 - 0.25,
            z,
            s.setScalar(size * (0.42 + r(2007) * 0.32)),
            color,
            r(2004) - 0.5,
          )
          for (let j = 0; j < 2; j++) {
            const side = (j === 0 ? -1 : 1) * (r(2008) < 0.5 ? 1 : -1)
            placeAt(
              k.table!,
              x + side * size * (0.67 + r(2011 + j) * 0.15),
              y + h * (0.22 + j * 0.25) - 0.25,
              z + size * 0.27,
              s.set(size * 0.46, size * 0.28, size * 0.39),
              color,
              side * 1.4,
            )
          }
        }
      }
      // 中遠景的礁丘錯開排列，留下透水的空隙。
      if (
        biome === 'reef' ||
        biome === 'rocky' ||
        biome === 'kelp' ||
        biome === 'coldcoral' ||
        biome === 'sponge'
      ) {
        const x = jitter(2300, 24)
        const z = -23 - r(2301) * 8
        const y = this.groundY(x, z)
        if (y !== null && y < -5) {
          const h = Math.min(-y - 2, 5 + r(2302) * 7)
          const w = 5 + r(2303) * 5
          placeAt(k.ridge!, x, y - 1, z, s.set(w, h, w * 0.65), col.setHex(0x658798), r(2304) * 6)
          if (biome === 'reef' || biome === 'coldcoral') {
            placeAt(k.table!, x, y + h * 1.01 - 1, z, s.set(3.6, 1.7, 2.8), col.setHex(0x609499))
          }
        }
      }
      // 碎屑沿同一條沉積帶聚集，海溝則露出高聳岩板。
      const spine = biome === 'hadal' || biome === 'bluehole' || biome === 'slope'
      const rubble =
        biome === 'sand' || biome === 'plain' || biome === 'whalefall' || biome === 'ice'
      const stones = spine ? 3 : rubble ? 7 : 3
      for (let j = 0; j < stones; j++) {
        const sc = spine ? 1.2 + r(2020 + j) * 2.4 : 0.12 + r(2020 + j) * 0.45
        const x = jitter(2010, 17) + (j - stones / 2) * 1.4
        const z = spine ? -10 - r(2040 + j) * 8 : -2 - r(2040 + j) * 3
        const tint =
          biome === 'sand'
            ? 0xffdfb1
            : biome === 'ice'
              ? 0xb6efff
              : biome === 'vents'
                ? 0xba8068
                : biome === 'seep'
                  ? 0x83b7a0
                  : 0x9bafbc
        place(
          spine ? k.ledge! : k.gravel!,
          x,
          z,
          s.set(sc, sc * (spine ? 2.4 : 0.48), sc * 0.85),
          col.setHex(tint),
          sc * 0.08,
          r(2060 + j) * 6.28,
        )
      }

      // 冰海：海面漂著冰山（原點在水線上，露出一小截）
      if (biome === 'ice' && r(700) < 0.4) {
        const sc = 0.7 + r(701) * 1.1
        placeAt(
          k.iceberg!,
          jitter(702, 24),
          0.3,
          lerp(-48, -16, r(703)),
          s.set(sc, sc * (0.8 + r(704) * 0.4), sc),
          undefined,
          r(705) * 6.28,
        )
      }

      // 馬尾藻海：水面下漂著一團團金黃色的藻叢
      if (waterBiomeAt(x0, 5) === 'sargassum') {
        const n = 4 + Math.floor(r(900) * 4)
        for (let i = 0; i < n; i++) {
          placeAt(
            k.sargassum!,
            jitter(899, 18) + (i - n / 2) * 1.6 + r(901 + i),
            -0.3 - r(910 + i) * 2.5,
            lerp(-32, -2, r(920 + i)),
            s.set(1.45, 0.65 + r(930 + i) * 1.25, 1.15),
            undefined,
            r(940 + i) * 6.28,
          )
        }
      }

      if (depth < 150 && biome !== 'bluehole') {
        // 水道前岸以稀疏的大樹框景，對岸小樹成群，最遠一層連成林線。
        if (biome === 'mangrove') {
          placeAt(
            r(2311) < 0.5 ? k.bank! : k.bankB!,
            x0,
            0,
            -46 - r(2312) * 8,
            s.set(1.12, 0.81 + r(2313) * 0.44, 1),
            undefined,
            r(2314) < 0.5 ? Math.PI : 0,
          )
          const anchor = jitter(960, 9)
          for (let i = 0; i < 3; i++) {
            const near = i === 0
            if (i === 2 && r(2320) < 0.64) continue
            const x = near ? anchor : x0 + (i - 1.5) * 14 + (r(962 + i) - 0.5) * 10
            const z = near ? -8.8 - r(970) * 2 : -23 - r(970 + i) * 10
            const left = this.groundY(x - 5, z),
              right = this.groundY(x + 5, z),
              center = this.groundY(x, z)
            if (left === null || right === null || center === null) continue
            const y = Math.min(left, right, center)
            if (Math.max(left, right, center) - y > 7 || y > -2) continue
            const w = near ? 1.1 + r(990) * 0.28 : 0.59 + r(990 + i) * 0.35
            const rotation = (r(995 + i) - 0.5) * 0.9 + (r(2360 + i) < 0.5 ? 0 : Math.PI)
            const first = near ? cx % 2 === 0 : r(2370 + i) < 0.5
            shadows.stamp(x, z, 8 * w)
            placeAt(
              first ? k.mangroveA! : k.mangroveB!,
              x,
              0,
              z,
              s.set(w, (-y + 0.3) / ROOT_DEPTH, w),
              undefined,
              rotation,
            )
            placeAt(
              first ? k.crownA! : k.crownB!,
              x,
              0,
              z,
              s.set(w, near ? 0.92 + r(2380) * 0.26 : 0.62 + r(2380 + i) * 0.46, w),
              undefined,
              rotation,
            )
            if (!near) continue
            for (let j = 0; j < 8; j++) {
              const side = j % 2 === 0 ? -1 : 1
              const px = x + side * (2 + r(24000 + j) * 5.5)
              const pz = -1.7 - r(24020 + j) * 4.2
              const size = 0.58 + r(24040 + j) * 0.85
              place(
                j % 3 === 0 ? k.eelgrass! : k.pneumatophores!,
                px,
                pz,
                s.set(size, size * 0.88, size),
                col.setHex(0xc3c990),
                0.1,
                r(24060 + j) * 6.28,
              )
              place(
                k.leafLitter!,
                px + side,
                -1.4 - r(24080 + j) * 3,
                s.setScalar(size),
                undefined,
                0,
                r(24100 + j) * 6.28,
              )
            }
          }
        }
        const kelpN =
          biome === 'kelp'
            ? 9 + Math.floor(r(2) * 6)
            : biome === 'reef'
              ? 0
              : biome === 'rocky'
                ? 2
                : 0
        // 前排大型海帶與林下岩石共用錨點，遠排錯開留下水道。
        const bankX = (j: number, count: number) =>
          x0 + (j - (count - 1) / 2) * 8 + (r(2400 + j) - 0.5) * 5
        const bankScale = (j: number) => 0.72 + r(2410 + j) * (biome === 'kelp' ? 2 : 1.3)
        // 海草林：依可用水深挑高度
        for (let i = 0; i < kelpN; i++) {
          if (biome !== 'kelp' && r(1) > 0.5) break
          const nearRock = biome === 'kelp' && i % 4 === 0 && i < 12
          const stem = nearRock ? kelpBank(cx).find((stem) => stem.index === i) : undefined
          if (nearRock && !stem) continue
          const x = stem?.x ?? jitter(10 + i, 24)
          const z = stem?.z ?? (i % 4 === 0 ? -5 - r(20 + i) * 2 : lerp(-32, -12, r(20 + i)))
          const sc = stem?.scale ?? 0.76 + r(30 + i) * 0.49
          const height = stem?.height ?? kelpHeight((-backdropFloorY(x, z) - 2) / sc, r(40 + i))
          const kind =
            height === 20 ? k.kelpL : height === 13 ? k.kelpM : height === 7 ? k.kelpS : null
          if (kind)
            place(
              kind,
              x,
              Math.min(z, -5),
              s.set(sc * 1.35, sc, sc),
              col.setRGB(0.68 + r(51 + i) * 0.32, 0.85 + r(52 + i) * 0.15, 0.7 + r(53 + i) * 0.3),
              0.2,
              (r(50 + i) - 0.5) * 1.6 + (i % 2) * Math.PI,
            )
        }
        // 林下矮岩與草叢共用同一排錨點，前後錯開，留出裸沙。
        if (biome === 'kelp' || biome === 'meadow' || biome === 'reef' || biome === 'mangrove') {
          const count = biome === 'kelp' ? 3 : biome === 'reef' ? 2 : 1
          for (let j = 0; j < count; j++) {
            const ax = bankX(j, count)
            const sc = bankScale(j)
            const z = -2.7 - sc
            if (biome === 'mangrove') {
              for (let n = 0; n < 4; n++) {
                const width = 0.22 + 0.44 * r(2450 + n)
                place(
                  k.gravel!,
                  ax + (n - 1.5) * 0.56,
                  z + 0.4 * r(2460 + n),
                  s.set(width, width * 0.38, width * 0.72),
                  col.setHex(0xc1a680),
                  0.06,
                  r(2470 + n) * 6,
                )
              }
            } else rock(ax, z, sc, biome !== 'reef', 0.55 + r(2420 + j) * 0.28, r(2430 + j) * 6)
            for (let side = -1; side <= 1; side += 2) {
              const h = 0.65 + r(2440 + 3 * j + side) * 0.78
              place(
                side < 0 ? k.broadGrass! : k.seagrass!,
                ax + side * sc * 1.18,
                z + 1.2,
                s.set(h * 1.34, h, 0.81),
                col.setHex(side < 0 ? 0xa8c579 : 0xe2dc94),
                0.08,
                side * 0.28,
              )
            }
          }
        }
        // 海草原：一叢叢矮海草
        const grassN =
          biome === 'ice' || biome === 'sand'
            ? 0
            : biome === 'meadow'
              ? 22
              : biome === 'mangrove'
                ? 4
                : biome === 'kelp'
                  ? 28
                  : biome === 'reef'
                    ? 15
                    : 1
        for (let i = 0; i < grassN; i++) {
          place(
            pick([k.seagrass!, k.eelgrass!, k.broadGrass!], r(1600 + Math.floor(i / 3))),
            jitter(300 + Math.floor(i / 3), 24) + ((i % 3) - 1) * 1.15,
            (i < 6 ? -2.2 : lerp(-15, -4, r(1650 + Math.floor(i / 3)))) + r(1700 + i),
            s.set(1.05 + r(1770 + i) * 0.72, 0.52 + r(1750 + i) * 0.94, 0.74),
            col.setRGB(0.6 + 0.4 * r(1800 + i), 0.72 + 0.28 * r(1850 + i), 0.88),
            0.05,
            (r(360 + i) - 0.5) * 1.68 + (i % 2) * Math.PI,
          )
        }
        // 珊瑚
        const coralN =
          biome === 'reef'
            ? 3 + Math.floor(r(4) * 4)
            : biome === 'rocky' || biome === 'wreck'
              ? 1
              : biome === 'meadow'
                ? r(4) < 0.3
                  ? 1
                  : 0
                : 0
        for (let i = 0; i < coralN; i++) {
          // 每三株共用礁叢中心，主株靠後，兩側小株各自取地面高度。
          const slot = i % 3
          const group = i - slot
          const reef = biome === 'reef'
          const side = slot === 0 ? 0 : slot === 1 ? -1 : 1
          const x = jitter(60 + group, 22) + side * (1.35 + r(3150 + i) * 0.85)
          const z = reef
            ? lerp(-10, -4, r(70 + group)) + Math.abs(side) * (0.8 + r(3170 + i))
            : lerp(-14, -2, r(70 + i))
          const t = r(80 + i)
          const color = pick(CORAL_COLORS, r(90 + (slot === 1 ? group : i)))
          const sc = reef ? (slot === 0 ? 1.7 : 0.84) + r(100 + i) * 0.88 : 0.9 + r(100 + i) * 1.2
          const kind = t < 0.3 ? k.branch! : t < 0.5 ? k.table! : t < 0.75 ? k.brain! : k.pillar!
          place(kind, x, z, s.setScalar(sc), color, 0.05, r(110 + i) * 6.28)
        }
        // 柳珊瑚與海綿
        const fanN = biome === 'reef' || biome === 'rocky' ? 2 : biome === 'wreck' ? 3 : 0
        for (let i = 0; i < fanN; i++) {
          if (r(130 + i) < 0.35) continue
          place(
            k.fan!,
            jitter(140 + i),
            lerp(-16, -4, r(150 + i)),
            s.setScalar(1.2 + r(160 + i) * 1.6),
            pick(FAN_COLORS, r(170 + i)),
            0,
            (r(180 + i) - 0.5) * 0.8,
          )
        }
        if ((biome === 'reef' || biome === 'rocky') && r(5) < 0.55) {
          const sponge = r(190) < 0.5 ? k.barrel! : k.tubeSponge!
          place(
            sponge,
            jitter(191),
            lerp(-12, -2, r(192)),
            s.setScalar(0.8 + r(193) * 0.8),
            pick(SPONGE_COLORS, r(194)),
            0.05,
            r(195) * 6.28,
          )
        }
        // 海葵
        // 沙地：一整片從沙裡探出頭的花園鰻
        if (biome === 'sand') {
          const n = 8 + Math.floor(r(500) * 10)
          const gx = jitter(501, 14)
          const gz = lerp(-12, -3, r(502))
          for (let i = 0; i < n; i++) {
            place(
              k.gardenEel!,
              gx + (r(510 + i) - 0.5) * 9,
              gz + (r(530 + i) - 0.5) * 6,
              s.setScalar(0.9 + r(550 + i) * 0.5),
              undefined,
              0.05,
              r(570 + i) < 0.5 ? 0 : Math.PI,
            )
          }
        }
        if (
          biome !== 'meadow' &&
          biome !== 'sand' &&
          biome !== 'mangrove' &&
          r(6) < (biome === 'rocky' || biome === 'ice' ? 0.7 : 0.5)
        ) {
          place(
            k.anemone!,
            jitter(120, 14),
            lerp(-8, -2, r(121)),
            s.setScalar(0.9 + r(122) * 0.8),
            pick(ANEMONE_COLORS, r(123)),
          )
        }
        // 石頭
        const rockN =
          biome === 'mangrove'
            ? 0
            : biome === 'rocky' || biome === 'ice'
              ? 3 + Math.floor(r(7) * 3)
              : r(7) < 0.5
                ? 1
                : 0
        for (let i = 0; i < rockN; i++) {
          rock(
            jitter(200 + i, 24),
            lerp(-18, -3, r(210 + i)),
            1 + r(220 + i) * (biome === 'rocky' ? 3.5 : 2.2),
            true,
            0.85 + r(230 + i) * 0.15,
            r(240 + i) * 6.28,
          )
        }
        // 小東西：海星、貝殼、海膽
        const smallN = biome === 'meadow' ? 4 : biome === 'rocky' ? 4 : 2
        for (let i = 0; i < smallN; i++) {
          const t = r(400 + i)
          const kind =
            biome === 'rocky'
              ? t < 0.6
                ? k.urchin!
                : k.starfish!
              : biome === 'meadow'
                ? t < 0.55
                  ? k.shell!
                  : k.starfish!
                : t < 0.4
                  ? k.starfish!
                  : t < 0.7
                    ? k.urchin!
                    : k.shell!
          const color =
            kind === k.starfish
              ? pick(STAR_COLORS, r(410 + i))
              : kind === k.shell
                ? pick(SHELL_COLORS, r(410 + i))
                : undefined
          place(
            kind,
            jitter(420 + i, 24),
            lerp(-10, -1, r(430 + i)),
            s.setScalar(0.7 + r(440 + i) * 0.6),
            color,
            0,
            r(450 + i) * 6.28,
          )
        }
      } else if (depth < 700) {
        // 暮光層：大石頭、柳珊瑚、海綿、海鰓、零星海葵
        const n = 1 + Math.floor(r(1) * 3)
        for (let i = 0; i < n; i++) {
          rock(
            jitter(30 + i, 20),
            lerp(-22, -3, r(40 + i)),
            1.5 + r(10 + i) * 4,
            false,
            0.75 + r(20 + i) * 0.2,
            r(60 + i) * 6.28,
          )
        }
        for (let i = 0; i < 2; i++) {
          if (r(70 + i) < 0.4) continue
          place(
            k.fan!,
            jitter(71 + i * 5),
            lerp(-16, -3, r(72 + i * 5)),
            s.setScalar(1.4 + r(73 + i * 5) * 2),
            pick(DEEP_FAN_COLORS, r(74 + i * 5)),
            0,
            (r(75 + i * 5) - 0.5) * 0.8,
          )
        }
        if (r(2) < 0.55) {
          const sponge = r(80) < 0.5 ? k.barrel! : k.tubeSponge!
          col.copy(pick(SPONGE_COLORS, r(81))).multiplyScalar(0.75)
          place(
            sponge,
            jitter(82),
            lerp(-12, -2, r(83)),
            s.setScalar(1 + r(84)),
            col,
            0.05,
            r(85) * 6.28,
          )
        }
        if (r(3) < 0.5) {
          place(
            k.branch!,
            jitter(90, 14),
            lerp(-10, -2, r(91)),
            s.setScalar(1 + r(92)),
            pick(MUTED_CORAL, r(93)),
            0.05,
            r(94) * 6.28,
          )
        }
        for (let i = 0; i < 3; i++) {
          if (r(100 + i) < 0.5) continue
          place(
            k.seaPen!,
            jitter(110 + i, 24),
            lerp(-10, -1, r(120 + i)),
            s.setScalar(0.9 + r(130 + i) * 0.6),
            pick(GLOW_CORAL, r(140 + i)),
            0.1,
          )
        }
        if (r(4) < 0.3) {
          place(
            k.anemone!,
            jitter(150, 14),
            lerp(-8, -2, r(151)),
            s.setScalar(0.8 + r(152) * 0.6),
            MUTED_CORAL[1]!,
          )
        }
      } else {
        // 深海：暗色岩石＋熱泉管蟲＋發光珊瑚＋海鰓
        const vents = biome === 'vents'
        // 熱泉區：冒著熱水的黑色礦物煙囪
        if (vents) {
          const n = 1 + Math.floor(r(25) * 2)
          for (let i = 0; i < n; i++) {
            place(
              k.chimney!,
              jitter(26 + i, 22),
              lerp(-16, -3, r(28 + i)),
              s.setScalar(0.8 + r(29 + i) * 0.9),
              undefined,
              0.1,
              r(31 + i) * 6.28,
            )
          }
        }
        if (r(1) < 0.7) {
          rock(
            jitter(12, 20),
            lerp(-22, -3, r(13)),
            1.5 + r(10) * 5,
            false,
            0.4 + r(11) * 0.15,
            r(15) * 6.28,
          )
        }
        const wormN = vents ? 3 + Math.floor(r(20) * 4) : biome === 'whalefall' ? 2 : 0
        for (let i = 0; i < wormN; i++) {
          place(
            k.tubeWorm!,
            jitter(30 + i, 14),
            lerp(-10, -2, r(40 + i)),
            s.setScalar(0.9 + r(50 + i) * 0.9),
            undefined,
            0,
            r(60 + i) * 6.28,
          )
        }
        const glowN = biome === 'hadal' ? 0 : vents || biome === 'plain' ? 1 : 2
        for (let i = 0; i < glowN; i++) {
          if (r(75 + i) < 0.3) continue
          place(
            k.branchGlow!,
            jitter(90 + i, 16),
            lerp(-12, -2, r(100 + i)),
            s.setScalar(0.9 + r(110 + i) * 1.2),
            pick(GLOW_CORAL, r(80 + i)),
            0.05,
            r(120 + i) * 6.28,
          )
        }
        for (let i = 0; i < 4; i++) {
          if (r(130 + i) < 0.55) continue
          place(
            k.seaPen!,
            jitter(140 + i, 24),
            lerp(-10, -1, r(150 + i)),
            s.setScalar(1 + r(160 + i) * 0.8),
            pick(GLOW_CORAL, r(170 + i)),
            0.1,
          )
        }
        if (r(5) < 0.15) {
          place(
            k.crystal!,
            jitter(180, 16),
            lerp(-14, -3, r(181)),
            s.setScalar(1 + r(182) * 1.2),
            pick(CRYSTAL_COLORS, r(183)),
            0.1,
            r(184) * 6.28,
          )
        }
      }

      // 冷水珊瑚林：一大片白色與橘色的石珊瑚，夾著柳珊瑚
      if (biome === 'coldcoral') {
        const n = 4 + Math.floor(r(1000) * 5)
        for (let i = 0; i < n; i++) {
          place(
            k.branch!,
            jitter(1001 + i, 26),
            lerp(-22, -2, r(1010 + i)),
            s.setScalar(1.2 + r(1020 + i) * 1.6),
            pick(COLD_CORAL, r(1030 + i)),
            0.05,
            r(1040 + i) * 6.28,
          )
        }
        for (let i = 0; i < 2; i++) {
          place(
            k.fan!,
            jitter(1050 + i, 24),
            lerp(-18, -4, r(1052 + i)),
            s.setScalar(1.5 + r(1054 + i) * 1.8),
            pick(DEEP_FAN_COLORS, r(1056 + i)),
            0,
            (r(1058 + i) - 0.5) * 0.8,
          )
        }
      }

      // 冷泉：貽貝床、細菌墊和一叢叢管蟲
      if (biome === 'seep') {
        const n = 2 + Math.floor(r(1100) * 3)
        for (let i = 0; i < n; i++) {
          place(
            k.mussels!,
            jitter(1101 + i, 24),
            lerp(-16, -2, r(1110 + i)),
            s.setScalar(0.9 + r(1120 + i) * 0.8),
            undefined,
            0.05,
            r(1130 + i) * 6.28,
          )
        }
        for (let i = 0; i < 2; i++) {
          if (r(1140 + i) < 0.3) continue
          place(
            k.bacterialMat!,
            jitter(1142 + i, 24),
            lerp(-18, -2, r(1144 + i)),
            s.setScalar(0.6 + r(1146 + i) * 0.7),
            undefined,
            0.06,
            r(1148 + i) * 6.28,
          )
        }
        if (r(1150) < 0.7) {
          place(
            k.tubeWorm!,
            jitter(1151, 14),
            lerp(-10, -2, r(1152)),
            s.setScalar(1 + r(1153) * 0.8),
            undefined,
            0,
            r(1154) * 6.28,
          )
        }
      }

      // 熱泉礦物和冷泉貝床沿著裂隙分布；鯨落周圍留出骨架的剪影。
      if (biome === 'vents' || biome === 'seep' || biome === 'whalefall') {
        const x = jitter(2100, 15)
        for (let j = 0; j < 4; j++) {
          const sc = 0.55 + r(2110 + j) * 0.63
          const mineral = biome === 'vents'
          place(
            mineral ? k.gravel! : k.mussels!,
            x + (j - 1.5) * 1.6,
            -3 - r(2120 + j) * 2,
            s.set(sc, sc * (mineral ? 1.35 : 0.72), sc),
            mineral ? col.setHex(0xd68f63) : undefined,
            0.09,
            r(2130 + j) * 6.28,
          )
        }
      }
      // 海綿花園：一叢叢發著微光的玻璃海綿
      if (biome === 'sponge') {
        const n = 2 + Math.floor(r(800) * 4)
        for (let i = 0; i < n; i++) {
          col.setHSL(0.55 + r(810 + i) * 0.1, 0.25, 0.85)
          place(
            k.glassSponge!,
            jitter(819, 16) + (i - 2) * 1.65 + r(820 + i),
            lerp(-16, -2, r(830 + i)),
            s.setScalar(0.8 + r(840 + i) * 1.2),
            col,
            0.05,
            r(850 + i) * 6.28,
          )
        }
      }

      if (caveHere) {
        this.caveProps(cx, x0, placeAt, pick)
        this.caveBoulders(cx, x0, placeAt)
      }
      const sys = systemAt(x0)
      if (sys) this.geoCaveProps(cx, x0, sys, placeAt, pick)
    }
    // 鯨落：深海平原上的一具鯨魚骨骸
    const fx = (cell + 0.5) * CLUSTER
    for (const probe of [fx - PROP_RANGE, fx, fx + PROP_RANGE]) {
      const wx = whaleFallAt(probe)
      if (wx === null || Math.abs(wx - fx) > PROP_RANGE || biomeAt(wx) !== 'whalefall') continue
      if (this.placedWhale.has(wx)) continue
      this.placedWhale.add(wx)
      placeAt(k.whale!, wx, backdropFloorY(wx, -11) - 0.2, -11, s.setScalar(1.2), undefined, 0.15)
    }
    this.placedWhale.clear()
  }

  /**
   * 洞窟造景，依洞窟種類而不同：石灰岩溶洞掛滿鐘乳石、窄縫處有石柱；熔岩管幾乎光禿禿；
   * 冰洞是冰柱和冰晶；發光洞長滿發光蕈和發光的晶體；晶洞是水晶；大洞室和地底海有大石筍。
   */
  private caveProps(
    cx: number,
    x0: number,
    placeAt: (
      kind: PropKind,
      x: number,
      y: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      rotY?: number,
    ) => void,
    pick: <T>(arr: readonly T[], t: number) => T,
  ): void {
    const k = this.kinds
    const s = new THREE.Vector3()
    const c: Column = newColumn()
    const c2: Column = newColumn()
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const qy = new THREE.Quaternion()
    const up = new THREE.Vector3()
    const n = new THREE.Vector3()
    const p = new THREE.Vector3()
    const Y = new THREE.Vector3(0, 1, 0)
    const D = 0.5
    /**
     * 立在洞底：align 0 是直立（跟著重力長的滴水石），1 是完全貼著坡面（石頭）。
     * 底部的圓盤（半徑 foot × sc）沒貼齊坡面的那一邊照坡度埋進地裡，不會一邊浮空。
     */
    const stand = (
      kind: PropKind,
      x: number,
      z: number,
      sc: number,
      foot: number,
      align: number,
      color: THREE.Color | undefined,
      rot: number,
    ) => {
      const y = backdropFloorY(x, z)
      const dx = (backdropFloorY(x + D, z) - backdropFloorY(x - D, z)) / (2 * D)
      const dz = (backdropFloorY(x, z + D) - backdropFloorY(x, z - D)) / (2 * D)
      n.set(-dx, 1, -dz).normalize()
      up.copy(Y).lerp(n, align).normalize()
      q.setFromUnitVectors(Y, up).multiply(qy.setFromAxisAngle(Y, rot))
      const tilt = Math.acos(clamp(up.dot(n), -1, 1))
      const sink = foot * sc * Math.tan(Math.min(tilt, 1.1)) + 0.08 * sc
      m.compose(p.set(x, y - sink, z), q, s.setScalar(sc))
      kind.add(m, color)
    }
    /** 掛在洞頂：一樣是直的，洞頂斜的話往上多埋一點。 */
    const hang = (
      kind: PropKind,
      x: number,
      z: number,
      sc: number,
      foot: number,
      color: THREE.Color | undefined,
      rot: number,
    ) => {
      const ceil = column(x, c2).ceil
      const slope = Math.abs(column(x + D, c2).ceil - column(x - D, c2).ceil) / (2 * D)
      q.setFromAxisAngle(Y, rot)
      m.compose(p.set(x, ceil + 0.1 + foot * sc * Math.min(slope, 2), z), q, s.setScalar(sc))
      kind.add(m, color)
    }
    let pillarPlaced = false
    for (let i = 0; i < 30; i++) {
      const r = (j: number) => hash2(cx, i * 16 + j, 540 + mapSalt())
      const x = x0 + (r(0) - 0.5) * CLUSTER
      column(x, c)
      if (!c.cave || wreckAt(x)) continue
      const biome = caveBiomeAt(x)
      // 每種洞窟的造景密度
      const dense = CAVE_PROP_COUNT[biome]
      if (i >= dense) continue
      // 分岔處以較矮的那條通道為準，造景才不會插進岩島
      const height = c.isle
        ? Math.min(c.isleBottom - c.floor, c.ceil - c.isleTop)
        : (hasRoof(c) ? c.ceil : c.seabed) - c.floor
      if (height < 1.5) continue
      const roofed = hasRoof(c)
      // 全都擺在魚游的平面後面（靠背壁多一些），不會擋在魚前面、看起來像撞到石頭
      const back = caveBackZ(x) + 0.5
      const zr = lerp(back, -1, r(2) * r(2))
      /** 造景整個（含寬度）都在遊玩平面後方的 z。 */
      /** 造景整個（含底部的寬度 foot）都在遊玩平面後方的 z。 */
      const behind = (sc: number, foot: number): number =>
        Math.max(back, Math.min(zr, -(sc * foot + 0.5)))
      const rot = r(4) * 6.28

      // 窄縫裡本來就擠，不放尖石
      if (cavePinchAt(x)) continue
      // 只在無分岔、沒有氣室的寬洞放置，兩端略嵌入實際背牆。
      if (
        !pillarPlaced &&
        roofed &&
        !c.isle &&
        c.air === c.ceil &&
        height > 10 &&
        (biome === 'cave' || biome === 'cavern') &&
        r(14) < 0.12
      ) {
        const radius = Math.min(2.3, height * 0.11)
        const z = back + 0.5
        const bottom = backdropFloorY(x, z) - 0.25
        placeAt(
          k.pillarBack!,
          x,
          bottom,
          z,
          s.set(radius, c.ceil - bottom + 0.25, radius * 0.65),
          undefined,
          rot,
        )
        pillarPlaced = true
        continue
      }
      const t = r(1)
      const ice = biome === 'icecave' ? pick(ICE_COLORS, r(5)) : undefined
      const kindOf = CAVE_PROP_MIX[biome](t)
      const variant = r(9) < 0.5
      if (kindOf === 'bell') {
        // 鐘形石比鐘乳石長，只長在夠高的洞裡，一樣貼著背壁
        const sc = Math.min(0.6 + r(3) * 0.5, (height * 0.2) / 2.4)
        const z = lerp(back, Math.max(back, -4.5), r(7))
        if (roofed && sc > 0.35) hang(k.bell!, x, z, sc, 0.5, ice, rot)
      } else if (kindOf === 'stalactite') {
        if (!roofed) continue
        // 鐘乳石短短的、貼著背壁：太長會垂在通道中間，看起來擋住了魚
        const sc = Math.min(0.5 + r(3) * 0.8, (height * 0.15) / 2.4)
        const z = lerp(back, Math.max(back, -4), r(7))
        if (sc > 0.25) {
          hang(variant ? k.stalactite! : k.stalactite2!, x, z, sc, 0.8, ice, rot)
          // 同一滴水線在洞底沉積，避開岩島與狹窄通道。
          if (!c.isle && height > 9 && r(13) < 0.38 && (biome === 'cave' || biome === 'cavern')) {
            stand(variant ? k.stalagmite2! : k.stalagmite!, x, z, sc * 0.82, 0.8, 0, undefined, rot)
          }
        }
      } else if (kindOf === 'stalagmite') {
        // 大洞室和地底海裡的石筍特別大
        const big =
          biome === 'cavern' || biome === 'undersea' ? 2.5 : biome === 'lavatube' ? 0.5 : 1
        const sc = Math.min((0.6 + r(3)) * big, (height * 0.3) / 2.4)
        // 滴水石跟著重力長，永遠是直的；底部照坡度埋進地裡
        if (sc > 0.25)
          stand(variant ? k.stalagmite! : k.stalagmite2!, x, behind(sc, 0.8), sc, 0.8, 0, ice, rot)
      } else if (kindOf === 'crystal') {
        const big = biome === 'crystal' ? 2.2 : biome === 'icecave' ? 1.6 : 1
        const sc = Math.min((0.7 + r(3) * 0.9) * big, (height * 0.35) / 2)
        const color =
          ice ??
          (biome === 'glowcave'
            ? pick(GLOW_COLORS, r(5))
            : pick(CRYSTAL_COLORS, hash2(Math.floor(x / 55), 0, 592 + mapSalt())))
        if (sc > 0.25) {
          const z = behind(sc, 1.55)
          stand(variant ? k.crystal! : k.crystal2!, x, z, sc, 0.6, 0.8, color, rot)
          this.glowSpots.push({ x, y: backdropFloorY(x, z) + sc * 1.2, z, color })
        }
      } else if (kindOf === 'mushroom' || kindOf === 'tuft') {
        // 發光蕈和發光絲一小片一小片地長：兩三叢擠在一起
        const tuft = kindOf === 'tuft'
        const color = biome === 'glowcave' ? pick(GLOW_COLORS, r(5)) : pick(MUSHROOM_COLORS, r(5))
        const n = 1 + Math.floor(r(8) * 3)
        for (let j = 0; j < n; j++) {
          const sc = Math.min(
            (tuft ? 0.8 : 0.9) + r(10 + j) * 0.7,
            (height * 0.4) / (tuft ? 0.8 : 0.9),
          )
          const fx = x + (j - (n - 1) / 2) * 0.9 * sc + (r(20 + j) - 0.5) * 0.4
          if (!column(fx, c2).cave) continue
          const z = behind(sc, 0.45) - r(30 + j) * 0.8
          const kind = tuft ? k.tuft! : r(40 + j) < 0.5 ? k.mushroom! : k.mushroom2!
          stand(kind, fx, Math.max(back, z), sc, 0.45, tuft ? 0.6 : 0.5, color, rot + j * 2.1)
          if (j === 0)
            this.glowSpots.push({
              x: fx,
              y: backdropFloorY(fx, Math.max(back, z)) + sc * 0.6,
              z: Math.max(back, z),
              color,
            })
        }
      } else if (kindOf === 'rock') {
        const sc = 0.5 + r(3) * 0.8
        stand(k.rockPlain!, x, behind(sc, 1.4), sc, 1.2, 1, undefined, rot)
      }
    }
  }

  /**
   * 新洞窟系統的造景：在這一段裡挑通道、洞窟的位置，找到那裡的洞底和洞頂，
   * 依洞窟種類長出水晶、發光蕈、發光絲、鐘乳石、石筍，洞底散著貝殼和碎石。
   * 岩壁是從遊玩平面直直往後擠出去的，所以背後的地板、洞頂和遊玩平面上一樣高。
   */
  private geoCaveProps(
    cx: number,
    x0: number,
    sys: CaveSystem,
    placeAt: (
      kind: PropKind,
      x: number,
      y: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      rotY?: number,
    ) => void,
    pick: <T>(arr: readonly T[], t: number) => T,
  ): void {
    const k = this.kinds
    const s = new THREE.Vector3()
    const span: [number, number] = [0, 0]
    // 這一段裡有水的高度：通道的中心線、洞窟的中心
    const ys: number[] = []
    const half = CLUSTER / 2 + 4
    for (let i = 0; i < sys.segs.length; i += 2) {
      const g = sys.segs[i]!
      if (Math.abs(g.ax - x0) < half) ys.push(g.ay)
    }
    for (const n of sys.nodes)
      if (n.room && Math.abs(n.x - x0) < n.room.rx) {
        ys.push(n.y, n.y - n.room.ry * 0.5, n.y + n.room.ry * 0.4)
      }
    if (!ys.length) return
    const back = GEO_BACK_Z + 0.6
    // 大洞室後方保留不連續的柱群，深度固定，前緣離游動平面至少六公尺。
    for (const node of sys.nodes) {
      if (!node.room || node.room.kind === 'crystal' || Math.abs(node.x - x0) > node.room.rx * 0.84)
        continue
      if (hash2(cx, node.id, 588 + mapSalt()) > 0.54) continue
      const x = x0 + (hash2(cx, node.id, 589 + mapSalt()) - 0.5) * 12
      const [floor, roof] = waterSpan(x, node.y, span)
      if (roof >= 0 || roof - floor < 14 || node.y < floor || node.y > roof) continue
      const radius = Math.min(2.8, (roof - floor) * 0.064)
      placeAt(
        k.pillarBack!,
        x,
        floor - 0.3,
        back,
        s.set(radius, roof - floor + 0.6, radius * 0.72),
        undefined,
        (node.id % 2) * Math.PI,
      )
    }
    // 大洞室和地底海的地上躺著一具巨大的骨骸：不知道是什麼東西死在這裡
    for (const n of sys.nodes) {
      if (!n.room || (n.room.kind !== 'cavern' && n.room.kind !== 'undersea')) continue
      const bx = n.x + (hash2(n.id, sys.id, 571) - 0.5) * n.room.rx * 0.6
      if (Math.floor(bx / CLUSTER) !== cx || hash2(n.id, sys.id, 572) > 0.6) continue
      const [lo, hi] = waterSpan(bx, n.y, span)
      if (hi - lo < 20 || hi >= 0) continue
      const z = Math.max(back, -9)
      placeAt(
        k.whale!,
        bx,
        lo - 0.3,
        z,
        s.setScalar(0.9 + hash2(n.id, sys.id, 573) * 0.5),
        undefined,
        hash2(n.id, sys.id, 574) * 0.6 - 0.3,
      )
    }
    for (let i = 0; i < GEO_PROPS_PER_CLUSTER; i++) {
      const r = (j: number) => hash2(cx, i * 16 + j, 560 + mapSalt())
      const x = x0 + (r(0) - 0.5) * CLUSTER
      const y0 = ys[Math.floor(r(1) * ys.length)]!
      const [lo, hi] = waterSpan(x, y0, span)
      // 通到海面的（洞口）不放
      if (hi >= 0 || !inCave(x, (lo + hi) / 2)) continue
      const height = hi - lo
      if (height < 2) continue
      const biome = caveBiomeAt(x, (lo + hi) / 2)
      const rot = r(4) * 6.28
      const z = lerp(back, -1.2, r(2) * r(2))
      const ice = biome === 'icecave' ? pick(ICE_COLORS, r(5)) : undefined
      // 洞底散落的小東西：貝殼、碎石
      if (r(12) < 0.18) {
        if (r(13) < 0.6)
          placeAt(
            k.shell!,
            x,
            lo,
            Math.max(back, -0.8 - r(14) * 3),
            s.setScalar(0.5 + r(15) * 0.6),
            undefined,
            rot,
          )
        else placeAt(k.rockPlain!, x, lo - 0.1, z, s.setScalar(0.3 + r(15) * 0.5), undefined, rot)
        continue
      }
      const kindOf = CAVE_PROP_MIX[biome](r(3))
      const variant = r(9) < 0.5
      // 大的鐘乳石、水晶很粗：照它的半徑往後推，前緣不能凸到遊玩平面前面擋住魚
      const behind = (sc: number, radius: number) => Math.max(back, Math.min(z, -0.4 - sc * radius))
      if (kindOf === 'stalactite' || kindOf === 'bell') {
        const sc = Math.min(0.5 + r(6) * 0.9, (height * 0.15) / 2.4)
        if (sc > 0.25) {
          if (
            kindOf === 'stalactite' &&
            height > 9 &&
            r(7) < 0.38 &&
            (biome === 'cave' || biome === 'cavern')
          ) {
            placeAt(
              variant ? k.stalagmite2! : k.stalagmite!,
              x,
              lo - 0.12,
              behind(sc, 0.9),
              s.setScalar(sc * 0.82),
              undefined,
              rot,
            )
          }
          placeAt(
            kindOf === 'bell' ? k.bell! : variant ? k.stalactite! : k.stalactite2!,
            x,
            hi + 0.1,
            behind(sc, 0.9),
            s.setScalar(sc),
            ice,
            rot,
          )
        }
      } else if (kindOf === 'stalagmite') {
        const big = biome === 'cavern' || biome === 'undersea' ? 2.2 : 1
        const sc = Math.min((0.6 + r(6)) * big, (height * 0.3) / 2.4)
        if (sc > 0.25)
          placeAt(
            variant ? k.stalagmite! : k.stalagmite2!,
            x,
            lo - 0.1,
            behind(sc, 0.9),
            s.setScalar(sc),
            ice,
            rot,
          )
      } else if (kindOf === 'crystal') {
        const big = biome === 'crystal' ? 2 : biome === 'icecave' ? 1.5 : 1
        const sc = Math.min((0.7 + r(6) * 0.9) * big, (height * 0.35) / 2)
        const color =
          ice ??
          (biome === 'glowcave'
            ? pick(GLOW_COLORS, r(5))
            : pick(CRYSTAL_COLORS, hash2(Math.floor(x / 55), 0, 592 + mapSalt())))
        if (sc > 0.25) {
          const cz = behind(sc, 1.55)
          placeAt(variant ? k.crystal! : k.crystal2!, x, lo - 0.1, cz, s.setScalar(sc), color, rot)
          this.glowSpots.push({ x, y: lo + sc * 1.2, z: cz, color })
        }
      } else if (kindOf === 'mushroom' || kindOf === 'tuft') {
        const tuft = kindOf === 'tuft'
        const color = biome === 'glowcave' ? pick(GLOW_COLORS, r(5)) : pick(MUSHROOM_COLORS, r(5))
        const n = 2 + Math.floor(r(8) * 3)
        for (let j = 0; j < n; j++) {
          const sc = Math.min(0.8 + r(10 + j) * 0.7, (height * 0.4) / 0.9)
          const fx = x + (j - (n - 1) / 2) * 0.9 * sc
          const [flo] = waterSpan(fx, lo + 0.5, span)
          if (Math.abs(flo - lo) > 1.5) continue
          const kind = tuft ? k.tuft! : r(40 + j) < 0.5 ? k.mushroom! : k.mushroom2!
          placeAt(
            kind,
            fx,
            flo - 0.05,
            Math.max(back, z - r(30 + j) * 0.8),
            s.setScalar(sc),
            color,
            rot + j * 2.1,
          )
          if (j === 0) this.glowSpots.push({ x: fx, y: flo + sc * 0.6, z, color })
        }
      } else if (kindOf === 'rock') {
        placeAt(k.rockPlain!, x, lo - 0.2, z, s.setScalar(0.5 + r(6) * 0.8), undefined, rot)
      }
    }
  }

  /**
   * 洞口與岩面前的大石塊：沿著岩頂的前緣擺一排，打散岩面的輪廓，
   * 入口兩側也堆幾塊，看起來像崩落的岩石圍出來的洞口。
   */
  private caveBoulders(
    cx: number,
    x0: number,
    placeAt: (
      kind: PropKind,
      x: number,
      y: number,
      z: number,
      scale: THREE.Vector3,
      color?: THREE.Color,
      rotY?: number,
    ) => void,
  ): void {
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    const c: Column = newColumn()
    for (let i = 0; i < 6; i++) {
      const r = (j: number) => hash2(cx, i * 8 + j, 580 + mapSalt())
      const x = x0 + (r(0) - 0.5) * CLUSTER
      column(x, c)
      if (!c.cave || wreckAt(x)) continue
      const thick = c.seabed - c.ceil
      col.setScalar(0.29 + r(1) * 0.16)
      if (hasRoof(c) && thick > 1.2) {
        // 岩面前緣：石塊下緣不能低於石塊寬度範圍內任何一處的洞頂，否則會垂進洞裡擋住魚
        const w = Math.min(thick * 0.5, 2.5) * (0.7 + r(2) * 0.5)
        // 窄縫的洞頂起伏很快，沿著寬度多取幾個點
        let bottom = c.ceil
        let top = c.seabed
        let roofed = true
        const cs: Column = newColumn()
        for (let j = -4; j <= 4 && roofed; j++) {
          column(x + (w * 1.1 * j) / 4, cs)
          roofed = hasRoof(cs)
          bottom = Math.max(bottom, cs.ceil)
          top = Math.min(top, cs.seabed)
        }
        if (!roofed) continue
        bottom += 0.3
        top += 0.4
        if (top - bottom < 1) continue
        // 很厚的岩層（熔岩管、深處的隧道）只放一塊貼著岩面下緣的石塊，不拉成一整根石柱；
        // 石塊模型的底部比原點低一點（約高度的一成），整塊墊高，才不會垂進洞裡擋住魚
        const sy = Math.min(top - bottom, w * 1.65) / 1.35
        placeAt(
          this.kinds.caveRock!,
          x,
          bottom + sy * 0.15,
          faceZ(x, bottom + sy * 0.6) - w * 0.26,
          s.set(w * 0.85, sy * 0.72, w * 0.66),
          col,
          r(5) * 6.28,
        )
      } else if (!hasRoof(c) && r(6) < 0.6) {
        // 入口凹地旁的崩落岩塊，放在背壁前和洞口兩側
        const sc = 1 + r(2) * 2.2
        const z = r(3) < 0.5 ? caveBackZ(x) - 1 : lerp(-4, -1, r(4))
        placeAt(
          this.kinds.caveRock!,
          x,
          backdropFloorY(x, z) - sc * 0.2,
          z,
          s.set(sc * 1.3, sc * 0.9, sc),
          col,
          r(5) * 6.28,
        )
      }
    }
  }

  /**
   * dist：鏡頭到遊玩平面的距離；halfW/halfH：遊玩平面上可見範圍的一半；
   * cave：鏡頭跟隨的魚在洞窟裡的程度（0..1，平滑過渡）。
   */
  private readonly placedWhale = new Set<number>()
  /** 目前所在生態域的氣氛（跨過邊界時慢慢混合過去）。 */
  private readonly look = new LookBlend()
  private lookReady = false
  private lastTime = 0
  private readonly particleTmp = new THREE.Color()

  update(
    camera: THREE.Camera,
    focus: Focus,
    dist: number,
    halfW: number,
    halfH: number,
    cave: number,
    phase: number,
    light: number,
    weather: Weather,
    flash: number,
    bolt: number,
  ): void {
    const depth = Math.max(0, -focus.y)
    const deep = this.u.uDeep.value
    const night = 1 - light
    // 不受衝刺視角影響的可見範圍：光束和微粒用它，衝刺時才不會跳
    const fovK =
      Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) /
      Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2))
    const stableW = halfW * fovK
    const stableH = halfH * fovK
    // 日夜只影響陽光照得到的地方，深海本來就是黑的
    const sunlit = 1 - smoothstep(60, 450, depth)
    const sunH = Math.sin((phase - 0.25) * Math.PI * 2)
    const dusk = (1 - smoothstep(0.04, 0.4, Math.abs(sunH))) * (1 - smoothstep(0, 90, depth))
    const now = this.u.uTime.value
    const dt = Math.min(0.1, Math.max(0, now - this.lastTime))
    this.lastTime = now
    const target = BIOME_LOOKS[biomeHere(focus.x, focus.y)]
    if (this.lookReady) this.look.approach(target, 1 - Math.exp(-dt * 0.8))
    else {
      this.look.snap(target)
      this.lookReady = true
    }
    const L = this.look
    // 生態域的色調：陽光照得到的地方晚上淡一點
    waterColor(depth, this.fogColor)
      .lerp(L.water, L.tint * lerp(1, 0.4, night * sunlit))
      .lerp(NIGHT_WATER, night * 0.88 * sunlit)
      .lerp(DUSK_WATER, dusk * 0.18)
      .lerp(CAVE_WATER, cave * 0.85)
      .lerp(L.water, cave * L.tint * 0.46)
    const beam = (this.rays.material as THREE.MeshBasicMaterial).color
    beam.setHex(0xbff4ff)
    let sunScale = 1
    if (ancientSea()) {
      const tile = Math.floor(focus.x / regionWidth)
      const a = tile & 3,
        b = (tile + 1) & 3,
        t = regionBlend(focus.x)
      beam.lerpColors(lostLight[a]!, lostLight[b]!, t)
      weatherTmp.lerpColors(lostWater[a]!, lostWater[b]!, t)
      this.fogColor.lerp(weatherTmp, 0.54 * (1 - night * 0.8) * (1 - smoothstep(40, 350, depth)))
      sunScale = lerp(lostSun[a]!, lostSun[b]!, t)
    }
    // 陰天、下雨時淺海的水褪成暗一點的灰藍；閃電時亮一下
    const gloom = weather.cloud * sunlit * (1 - cave)
    const lum = this.fogColor.r * 0.3 + this.fogColor.g * 0.59 + this.fogColor.b * 0.11
    weatherTmp.setRGB(lum * 0.55, lum * 0.68, lum * 0.8)
    this.fogColor.lerp(weatherTmp, gloom * 0.45)
    this.fogColor.lerp(FLASH_WATER, flash * (1 - smoothstep(0, 80, depth)) * (1 - cave) * 0.35)
    const faultDistance = Math.abs(focus.x - (ancientSea() ? SHAFT_X : faultAt(focus.x)))
    if (faultDistance < 145) {
      const level = depth - (ancientSea() ? SHAFT_DEPTH : FAULT_DEPTH)
      this.fogColor.lerp(
        FAULT_WATER,
        (1 - smoothstep(60, 145, faultDistance)) * smoothstep(-160, -45, level),
      )
    }
    const fog = this.scene.fog as THREE.Fog
    fog.color.copy(this.fogColor)
    fog.near = dist * lerp(0.85, 0.9, cave)
    // 洞窟深處只看得到身邊一小圈；撿到發光藻能看遠一點
    const glow = focus.glow ?? 0
    const deepCave = smoothstep(0.55, 1, cave) * (1 - glow * 0.6)
    fog.far =
      dist +
      lerp(lerp(150, 70, smoothstep(0, 500, depth)), lerp(60, 26, deepCave), cave) * L.clarity
    ;(this.scene.background as THREE.Color).copy(this.fogColor)

    // 陰天、下雨時淺海暗一點；閃電時海面附近亮一下
    const near = (1 - smoothstep(0, 80, depth)) * (1 - cave)
    const dim =
      lerp(1, lerp(0.2, 1, light) * (1 - weather.cloud * 0.45), sunlit) + flash * near * 0.9
    this.hemi.intensity = lerp(1.4, 0.06, smoothstep(0, 450, depth)) * (1 - cave * 0.75) * dim
    // 白天是太陽，黃昏偏橘，夜裡換成淡淡的藍色月光
    this.sun.color
      .copy(SUN_DAY)
      .lerp(SUN_DUSK, dusk)
      .lerp(MOON, smoothstep(0.4, 0.9, night))
    if (ancientSea()) this.sun.color.lerp(beam, 0.46 * (1 - night))
    this.sun.intensity =
      sunScale *
      lerp(1.7, 0, smoothstep(0, 320, depth)) *
      (1 - cave * 0.9) *
      lerp(0.1, 1, light) *
      (1 - weather.cloud * 0.6)
    this.sun.position.set(focus.x + 20, 0, 60)
    this.sun.target.position.set(focus.x, focus.y - 100, 0)

    // 深處與洞窟裡靠自己身上的光看清周圍
    this.lamp.intensity = Math.max(
      smoothstep(60, 350, depth) * 2.4 * (1 - deepCave * 0.5),
      cave * lerp(2.2, 1.1, deepCave),
      night * sunlit * 0.45,
      glow * 3,
    )
    this.lamp.distance = (25 + focus.size * 6) * lerp(1, 0.5, deepCave) * (1 + glow * 1.2)
    this.updateCaveLights(focus, cave, light * (1 - weather.cloud * 0.8))
    this.lamp.position.set(focus.x, focus.y + focus.size * 0.8, focus.size * 1.5)
    // 海中懸浮微粒：在鏡頭與遊玩平面之間的盒子裡循環，不會跑到水面上
    const cp = camera.position
    // 盒子大小一次跳兩倍：大小每一幀都在變的話，取餘數後所有微粒都會瞬間換位置
    const pow2 = (v: number) => Math.pow(2, Math.ceil(Math.log2(v)))
    const box = [
      pow2(Math.max(60, stableW * 2.6)),
      pow2(Math.max(40, stableH * 2.6)),
      pow2(dist + 40),
    ]
    const center = [cp.x, cp.y, (box[2]! - 80) / 2]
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
    // 微粒：預設是淺海白、深海發光；有些生態域有自己的顏色（泥沙、藻屑、礦物、細菌）
    this.particleTmp.lerpColors(this.snowShallow, this.snowDeep, deep)
    this.snowMat.color.lerpColors(this.particleTmp, L.particle, L.custom)
    if (ancientSea()) this.snowMat.color.lerp(beam, 0.44 * (1 - deep))
    this.snowMat.size = lerp(0.16, 0.26, deep) * L.particleSize
    this.snowMat.opacity = Math.min(1, lerp(0.55, 0.85, deep) * L.particleAmount)

    this.giant.update(now, focus.x, focus.y, cave, stableW, stableH, dist)
    this.backdrop.update(this.fogColor, deep, focus.x)
    WATER_CLIP_CAM.value.copy(camera.position)
    this.surface.update(
      dist,
      camera.position.x,
      camera.position.y - dist * CAMERA_TILT,
      halfW,
      halfH,
      phase,
      light,
      weather,
      flash,
      1 - smoothstep(SNOW_TEMP - 1, SNOW_TEMP + 1, surfaceTemp(focus.x)),
      bolt,
    )
    this.seabed.update(focus.x, dist)
    this.geoRock.update(
      camera.position.x,
      camera.position.y - dist * CAMERA_TILT,
      halfW,
      halfH,
      focus.x,
      focus.y,
    )
    this.wrecks.update(focus.x, focus.y, dt)
    this.clams.update(focus.x, dt)
    this.springs.update(focus.x, dt, dist)
    this.hoards.update(focus.x, dt)
    const shade = lerp(cave, 1 - (this.opening?.strength ?? 0) * 0.42, smoothstep(0.05, 0.35, cave))
    this.u.uSun.value = sunScale * (1 - Math.max(shade, night)) * (1 - weather.cloud * 0.8)
    this.updateRays(
      focus,
      depth,
      stableW,
      Math.max(shade, night),
      sunScale * L.rays * (1 - weather.cloud * 0.8),
    )
    this.refreshProps(focus.x, camera, halfW, halfH)
  }
}
