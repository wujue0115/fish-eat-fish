import { regionBlend, regionWidth } from '../sim/lostSea'
import { moundFloor } from '../sim/mounds'
import { ROCK_POSITION, STONE_LAYERS } from './caveStone'
import * as THREE from 'three'
import { SOLID_LAYER } from './outlinePass'
import { mulberry32, fbm2, smoothstep, valueNoise2 } from '../sim/math'
import {
  ancientSea,
  backdropFloorY,
  biomeAt,
  type Biome,
  caveBackZ,
  caveThemeAt,
  type CaveTheme,
  CAVE_ROOF_BACK_Z,
  CAVE_ROOF_FRONT_Z,
  column,
  newColumn,
  hasRoof,
  mangroveAt,
  type Column,
  wreckAt,
  seabedY,
  GEO_BACK_Z,
} from '../sim/terrain'
import { geoMouthFloor } from '../sim/geo'
import { clipUnderwater, softGradient, type StyleUniforms } from './style'

/**
 * 海床與洞頂岩層。世界沒有邊界，所以海床切成一段段（chunk），只保留鏡頭附近的幾段，
 * 走遠了就丟掉、前面再即時生成。地形由 x 決定，回頭時重建出來的樣子完全一樣。
 */
const CHUNK = 320
const STEP = 2.5
/** 鏡頭左右各保留這麼遠的海床。 */
const RANGE = 760
/**
 * 海床的 z 取樣（後方 → 鏡頭）：遊玩平面附近很密，洞窟背壁才畫得出來；越遠越稀。
 * 後方只到 -36：再後面交給遠景剪影，剪影上的海草才不會像插在沙地上。
 */
const ZS = [
  -36, -28, -21, -16, -13, -11.5, -10.5, -9.5, -8.75, -8, -7.25, -6.5, -5.5, -4.5, -3, -1.5, 0, 1.5,
  3, 5, 8, 12, 18, 26, 38, 55, 80, 115, 160, 220, 300, 420,
]

// 各海床的沉積物底色。只在每一欄採樣一次，斜面和洞壁另用岩色。
/** Mesh-interpolated sand height under the foreground, away from cave mouths. */
export function apronY(x: number, z: number) {
  const left = Math.floor(x / STEP) * STEP
  const t = (x - left) / STEP
  return (1 - t) * seabedY(left) + t * seabedY(left + STEP) - 0.15 * z
}

const sediment: Partial<Record<Biome, THREE.Color>> = {
  reef: new THREE.Color(0xd4d6b7),
  mangrove: new THREE.Color(0x797c54),
  wreck: new THREE.Color(0x9d9070),
  kelp: new THREE.Color(0x718967),
  meadow: new THREE.Color(0x9eaf73),
  sand: new THREE.Color(0xf1dca8),
  rocky: new THREE.Color(0x718789),
  ice: new THREE.Color(0x95bbc6),
  slope: new THREE.Color(0x596c80),
  sponge: new THREE.Color(0x547186),
  coldcoral: new THREE.Color(0x71778a),
  plain: new THREE.Color(0x303950),
  vents: new THREE.Color(0x523932),
  seep: new THREE.Color(0x43594f),
  whalefall: new THREE.Color(0x484452),
  hadal: new THREE.Color(0x151d31),
  bluehole: new THREE.Color(0x214461),
}

const lostBeds = [0xf0d69b, 0x738979, 0x719eb1, 0x414f73].map((c) => new THREE.Color(c))
const SAND = new THREE.Color(0xe9d6a6)
const SAND_DARK = new THREE.Color(0xc9b383)
const MUD = new THREE.Color(0x6f8a96)
const MANGROVE_MUD = new THREE.Color(0x695c38)
const DEEP = new THREE.Color(0x1c2240)
const ROCK = new THREE.Color(0x7d7468)
const DEEP_ROCK = new THREE.Color(0x2c2a3a)
/** 各種洞窟岩壁的深淺兩色：石灰岩灰褐、熔岩黑、冰藍、海蝕洞的砂岩、發光洞的暗青。 */
const CAVE_ROCKS: Readonly<Record<CaveTheme, readonly [THREE.Color, THREE.Color]>> = {
  limestone: [new THREE.Color(0x253342), new THREE.Color(0x897a64)],
  lava: [new THREE.Color(0x191727), new THREE.Color(0x614039)],
  ice: [new THREE.Color(0x4f8fb4), new THREE.Color(0xc8ecff)],
  sea: [new THREE.Color(0x4a3e34), new THREE.Color(0x8a7660)],
  glow: [new THREE.Color(0x0a202e), new THREE.Color(0x23606a)],
}

function groundColor(depth: number, out: THREE.Color): THREE.Color {
  if (depth < 250) return out.lerpColors(SAND, MUD, smoothstep(70, 250, depth))
  return out.lerpColors(MUD, DEEP, smoothstep(250, 550, depth))
}

function rockColor(depth: number, out: THREE.Color): THREE.Color {
  return out.lerpColors(ROCK, DEEP_ROCK, smoothstep(80, 450, depth))
}

/** 洞窟岩石的顏色：一塊塊深淺不一，越深越暗。 */
function caveRock(x: number, y: number, z: number, out: THREE.Color): THREE.Color {
  const n =
    valueNoise2(x * 0.15 + z * 0.1, y * 0.2, 941) * 0.5 +
    valueNoise2(x * 0.6, y * 0.7 + z * 0.3, 942) * 0.25
  const theme = caveThemeAt(x) ?? 'limestone'
  const [dark, light] = CAVE_ROCKS[theme]
  const fracture = valueNoise2(x * 0.45 + z * 0.08, y * 0.038, 943)
  const grain = theme === 'lava' ? 0.32 * fracture : theme === 'ice' ? 0.2 * fracture : 0
  out.lerpColors(dark, light, Math.max(0, Math.min(1, 0.51 + n + grain)))
  // 冰洞不管多深都是冰的顏色；其他越深越暗
  return theme === 'ice' ? out : out.lerp(DEEP_ROCK, smoothstep(80, 500, -y) * 0.5)
}

// 在造景區塊重建時把接地陰影畫進一張單色圖，讓陰影沿海床坡度延伸。
const SHADOW_WIDTH = 560
const SHADOW_DEPTH = 40
const TEXELS = 3
export class BedShadows {
  readonly left = { value: 0 }
  private readonly width = SHADOW_WIDTH * TEXELS
  private readonly height = SHADOW_DEPTH * TEXELS
  private readonly pixels = new Uint8Array(this.width * this.height)
  readonly map = new THREE.DataTexture(this.pixels, this.width, this.height, THREE.RedFormat)
  constructor() {
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter
  }
  reset(center: number) {
    this.left.value = center - SHADOW_WIDTH / 2
    this.pixels.fill(0)
    this.map.needsUpdate = true
  }
  stamp(x: number, z: number, radius: number) {
    const cx = (x - this.left.value) * TEXELS - 0.5
    const cy = (z + 34) * TEXELS - 0.5
    const rx = Math.max(2, radius * TEXELS),
      ry = rx * 0.78
    for (let j = Math.max(0, Math.ceil(cy - ry)); j <= Math.min(this.height - 1, cy + ry); j++) {
      const dz = ((j - cy) / ry) ** 2
      for (let i = Math.max(0, Math.ceil(cx - rx)); i <= Math.min(this.width - 1, cx + rx); i++) {
        const falloff = 1 - dz - ((i - cx) / rx) ** 2
        if (falloff <= 0) continue
        const k = j * this.width + i
        this.pixels[k] = Math.max(this.pixels[k]!, Math.round(255 * falloff * falloff))
      }
    }
  }
}

// A small seamless grain tile with darker flakes in loose clusters. Mipmaps
// keep the sediment stable when the player grows and the camera pulls back.
export function sedimentTexture() {
  const n = 256
  const rand = mulberry32(917)
  const data = new Uint8Array(n * n)
  for (let i = 0; i < data.length; i++) data[i] = 112 + rand() * 32
  for (let i = 0; i < 90; i++) {
    const x = rand() * n,
      z = rand() * n
    for (let j = 0; j < 21; j++) {
      const u = Math.floor(x + (rand() - 0.5) * 25) & 255
      const v = Math.floor(z + (rand() - 0.5) * 14) & 255
      data[u + n * v] = 55 + rand() * 48
      data[u + n * ((v + 1) & 255)] = 143 + rand() * 47
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

/**
 * 海床材質：柔和明暗＋淺海柔和、慢慢晃動的光斑。光斑只出現在朝上、沒有岩頂遮住的地面，
 * 越深越淡。
 */
function floorMaterial(u: StyleUniforms, shadows: BedShadows): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: softGradient() })
  const grain = sedimentTexture()
  mat.addEventListener('dispose', () => grain.dispose())
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uSun = u.uSun
    shader.uniforms.uSediment = { value: grain }
    shader.uniforms.uBedShadow = { value: shadows.map }
    shader.uniforms.uBedLeft = shadows.left
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aLit;
        varying float vLit;
        varying float vCave;
        varying vec3 vWPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCave = max(0.0,-aLit);
        vLit = max(0.0,aLit);
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSun;
        uniform float uBedLeft;
        uniform sampler2D uBedShadow;
        uniform sampler2D uSediment;
        varying float vLit;
        varying float vCave;
        varying vec3 vWPos;
        ${STONE_LAYERS}
        // 只取兩組緩慢波動重疊的亮區，避免等高線連成網格。
        float dapple(vec2 p, float warp) {
          float t = uTime * 0.24;
          float a = sin(p.x * 0.83 + p.y * 0.42 + warp * 0.65 + t);
          float b = sin(p.y * 1.17 - p.x * 0.36 - warp * 0.51 - t * 0.73);
          return smoothstep(0.34, 1.0, 0.52 * a + 0.48 * b);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vCave > 0.0) {
          float rear = smoothstep(1.5,8.0,-vWPos.z);
          diffuseColor.rgb *= mix(vec3(1.),stoneLayers(vWPos,rear),vCave);
        }
        vec2 bedUV = vec2((vWPos.x-uBedLeft)/${SHADOW_WIDTH}.0, (vWPos.z+34.0)/${SHADOW_DEPTH}.0);
        float contact = texture2D(uBedShadow,bedUV).r * vLit * step(bedUV.y,1.) * step(0.,bedUV.y);
        float farBed = smoothstep(3.0,32.0,-vWPos.z);
        float shoal = 1.0 - smoothstep(45.0,180.0,-vWPos.y);
        float grain=texture2D(uSediment,vec2(vWPos.x*0.19+vWPos.z*0.04,vWPos.z*0.12)).r;
        diffuseColor.rgb*=1.0+(grain-0.5)*0.78*vLit;
        float drift = sin(vWPos.x*0.47+vWPos.z*0.35)+0.45*sin(vWPos.x*1.23-vWPos.z*0.51);
        float ripples = sin(vWPos.z*2.1 + vWPos.x*0.68 + drift*1.9);
        diffuseColor.rgb *= 1.0+vLit*shoal*(0.043*ripples+0.058*drift-0.14-0.29*smoothstep(0.,9.,vWPos.z));
        diffuseColor.rgb *= mix(vec3(1.),vec3(0.22,0.55,0.61),farBed*shoal);
        diffuseColor.rgb *= mix(vec3(1.),vec3(0.23,0.38,0.44),contact);
        float cFade = uSun * vLit * (1.0-contact) * (1.0-farBed) * (1.0 - smoothstep(5.0, 70.0, -vWPos.y));
        if (cFade > 0.01) {
          float patchLight = dapple(vWPos.xz, drift) * cFade;
          diffuseColor.rgb *= 1.0 + vec3(0.23, 0.22, 0.16) * patchLight;
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor * 0.72, smoothstep(6.,37.,-vWPos.z)*0.86);
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => 'seabed'
  clipUnderwater(mat)
  return mat
}

/** 海床在洞口降到洞底的那一窄條 z（和 backdropFloorY 一致）。 */
const MOUTH_Z0 = GEO_BACK_Z - 1.5
const MOUTH_Z1 = CAVE_ROOF_FRONT_Z + 1.4
/** 洞口邊上相鄰兩欄的海床高低差超過這麼多（公尺），就是那片簾子。 */
const MOUTH_JUMP = 3

function buildFloor(x0: number): THREE.BufferGeometry {
  const nx = Math.round(CHUNK / STEP)
  const nz = ZS.length
  const count = (nx + 1) * nz
  const pos = new Float32Array(count * 3)
  /** 0：一般海床；1：洞窟入口的凹地（有陽光）；2：有岩頂的洞窟地板，包括往鏡頭下斜的部分。 */
  const caveFlag = new Uint8Array(count)
  const col: Column = newColumn()
  /** 這一欄是新洞窟的洞口（遊玩平面附近的海床降到洞底）。 */
  const lost = ancientSea()
  const beds: Biome[] = []
  const mouth: boolean[] = []
  for (let i = 0; i <= nx; i++) {
    const x = x0 + i * STEP
    column(x, col)
    if (wreckAt(x)) col.cave = false
    beds.push(biomeAt(x))
    mouth.push(geoMouthFloor(x) !== null)
    const roof = hasRoof(col)
    const wall = col.cave ? caveBackZ(x) : 0
    for (let j = 0; j < nz; j++) {
      const z = ZS[j]!
      const k = i * nz + j
      pos[k * 3] = x
      pos[k * 3 + 1] = backdropFloorY(x, z)
      pos[k * 3 + 2] = z
      if (col.cave && z > wall - 2.5) caveFlag[k] = roof && z > CAVE_ROOF_BACK_Z ? 2 : 1
    }
  }
  const idx: number[] = []
  const y = (k: number) => pos[k * 3 + 1]!
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz - 1; j++) {
      const a = i * nz + j
      const b = a + nz
      // 洞口的邊上，海床從洞底一口氣接回地面，兩欄之間會拉出一片直立的簾子，
      // 而且往鏡頭、往後延伸，斜的通道裡看起來像一道擋在水裡、卻穿得過去的牆。
      // 那裡本來就有岩石剖面的岩壁，這幾格不畫
      if (
        (mouth[i] || mouth[i + 1]) &&
        ZS[j + 1]! > MOUTH_Z0 &&
        ZS[j]! < MOUTH_Z1 &&
        Math.max(Math.abs(y(a) - y(b)), Math.abs(y(a + 1) - y(b + 1))) > MOUTH_JUMP
      )
        continue
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()

  const nor = g.getAttribute('normal')
  const colors = new Float32Array(count * 3)
  const lit = new Float32Array(count)
  const c = new THREE.Color()
  const r = new THREE.Color()
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3]!
    const y = pos[k * 3 + 1]!
    const z = pos[k * 3 + 2]!
    const ny = nor.getY(k)
    const d = -y
    groundColor(d, c)
    // 沙地上一片片深淺不一的斑塊，和細細的沙紋
    const patch = fbm2(x * 0.035, z * 0.05, 3, 93)
    c.lerp(SAND_DARK, smoothstep(-0.1, 0.5, patch) * 0.45 * (1 - smoothstep(70, 200, d)))
    c.multiplyScalar(0.97 + Math.sin(x * 0.6 + fbm2(x * 0.05, z * 0.05, 2, 91) * 6) * 0.03)
    const biome = beds[Math.floor(k / nz)]!
    if (lost) {
      const bank = Math.floor(x / regionWidth)
      const t = regionBlend(x)
      r.lerpColors(lostBeds[bank & 3]!, lostBeds[(bank + 1) & 3]!, t)
      c.lerp(r, (0.68 + patch * 0.18) * (1 - smoothstep(210, 520, d)))
      c.lerp(rockColor(d, r), smoothstep(0.97, 0.78, ny) * 0.55)
    } else {
      const bed = sediment[biome]
      if (bed) c.lerp(bed, 0.56 + patch * 0.2)
      // 頂點色隨坡面露出基岩，礁間平坦處仍看得到淺砂。只在建立區塊時計算。
      if (biome === 'reef' || biome === 'kelp' || biome === 'rocky') {
        const exposure = smoothstep(0.99, 0.82, ny) * 0.68 + smoothstep(0.03, 0.55, patch) * 0.28
        c.lerp(
          r.setHex(biome === 'kelp' ? 0x475f4d : biome === 'reef' ? 0x597f80 : 0x385669),
          exposure,
        )
      }
      // 紅樹林是深色的泥灘
      c.lerp(MANGROVE_MUD, smoothstep(0.1, 0.6, mangroveAt(x)) * (1 - smoothstep(40, 90, d)))
    }
    // 陡坡露出岩石
    c.lerp(rockColor(d, r), smoothstep(0.8, 0.45, ny))
    if (caveFlag[k] === 2) c.copy(caveRock(x, y, z, r)).multiplyScalar(0.85)
    else if (caveFlag[k] === 1) c.lerp(caveRock(x, y, z, r), 0.45)
    colors.set([c.r, c.g, c.b], k * 3)
    // 負值標記洞內岩層，頂點階段分離後再內插亮度與岩層權重。
    lit[k] = caveFlag[k] === 2 ? -1 : smoothstep(0.5, 0.95, ny)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 1))
  return g
}

/** 洞頂岩層面向鏡頭的岩面在 (x, y) 處的 z：凹凸起伏，不是一刀切齊的平面。 */
export function faceZ(x: number, y: number): number {
  return (
    CAVE_ROOF_FRONT_Z +
    valueNoise2(x * 0.16, y * 0.2, 931) * 0.7 +
    valueNoise2(x * 0.55, y * 0.6, 932) * 0.3
  )
}

/**
 * 洞頂底面往下凸的岩塊：只長在遊玩平面後方。平面附近收平才和碰撞的洞頂一致；
 * 平面前方（鏡頭這側）往下凸會蓋住貼著洞頂游的魚。
 */
function ceilBump(x: number, z: number): number {
  const away = 1 - smoothstep(-3.5, -1, z)
  return (
    (valueNoise2(x * 0.22, z * 0.3, 933) + 1) * 0.45 * away +
    (valueNoise2(x * 0.7, z * 0.8, 934) + 1) * 0.15 * away
  )
}

/** 洞頂岩面的前緣比碰撞的洞頂高多少（公尺）。 */
const FRONT_LIFT = 0.3
const FACE_ROWS = 6
const CEIL_ROWS = 6

function sampleXs(x0: number): number[] {
  const nx = Math.round(CHUNK / STEP)
  const xs: number[] = []
  for (let i = 0; i <= nx; i++) xs.push(x0 + i * STEP)
  return xs
}

/**
 * 洞頂岩層：面向鏡頭的岩面、凹凸的洞頂底面，以及上面接著外側海床的頂面。
 * 這一段沒有洞窟就回傳 null。
 */
function buildRoof(x0: number): THREE.BufferGeometry | null {
  const xs = sampleXs(x0)
  const nx = xs.length - 1
  const col: Column = newColumn()
  const top: number[] = []
  const ceil: number[] = []
  const roof: boolean[] = []
  let any = false
  for (let i = 0; i <= nx; i++) {
    column(xs[i]!, col)
    const has = !wreckAt(xs[i]!) && hasRoof(col)
    any ||= has
    roof.push(has)
    top.push(col.seabed)
    ceil.push(has ? col.ceil : col.seabed)
  }
  if (!any) return null

  const pos: number[] = []
  const colors: number[] = []
  const idx: number[] = []
  const c = new THREE.Color()
  const B = CAVE_ROOF_BACK_Z
  const x = (i: number) => xs[i]!

  /** 一片 (nx + 1) × (rows + 1) 的網格，每片自己一組頂點，稜角才清楚。 */
  const grid = (
    rows: number,
    vert: (i: number, r: number) => [number, number, number],
    color: (px: number, py: number, pz: number, r: number) => THREE.Color,
    flip: boolean,
  ) => {
    const base = pos.length / 3
    for (let i = 0; i <= nx; i++) {
      for (let r = 0; r <= rows; r++) {
        const v = vert(i, r)
        pos.push(...v)
        const cc = color(v[0], v[1], v[2], r)
        colors.push(cc.r, cc.g, cc.b)
      }
    }
    const w = rows + 1
    for (let i = 0; i < nx; i++) {
      if (!roof[i] && !roof[i + 1]) continue
      for (let r = 0; r < rows; r++) {
        const a = base + i * w + r
        const b = a + w
        const up = a + 1
        const d = b + 1
        if (flip) idx.push(a, up, b, b, up, d)
        else idx.push(a, b, up, up, b, d)
      }
    }
  }

  // 面向鏡頭的岩面：由下（洞頂）往上（海床），越接近洞口越暗
  grid(
    FACE_ROWS,
    (i, r) => {
      const low = ceil[i]! + FRONT_LIFT
      const y = low + ((top[i]! - low) * r) / FACE_ROWS
      return [x(i), y, faceZ(x(i), y)]
    },
    (px, py, pz, r) => caveRock(px, py, pz, c).multiplyScalar(0.75 + (r / FACE_ROWS) * 0.35),
    false,
  )
  // 洞頂底面：從岩面往後延伸，凹凸不平
  grid(
    CEIL_ROWS,
    (i, r) => {
      const z0 = faceZ(x(i), ceil[i]! + FRONT_LIFT)
      const z = z0 + ((B - z0) * r) / CEIL_ROWS
      const bump = roof[i] ? ceilBump(x(i), z) : 0
      // 平面前方的洞頂稍微往上收：鏡頭在魚的斜上方，前緣看起來會比實際低一點
      const lift = FRONT_LIFT * smoothstep(-0.5, 1, z)
      return [x(i), ceil[i]! + lift - bump, z]
    },
    (px, py, pz) => caveRock(px, py, pz, c).multiplyScalar(0.7),
    true,
  )
  // 頂面：接外側海床，從岩面上緣延伸到背壁後方
  grid(
    1,
    (i, r) => [x(i), top[i]!, r === 0 ? faceZ(x(i), top[i]!) : B],
    (_px, py) => groundColor(-py, c),
    false,
  )

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * 分岔處的岩島：面向鏡頭的岩面，加上往後一路接到背壁的頂面和底面。
 * 岩面的上下緣稍微往內收（和洞頂岩面一樣），貼著岩島游的魚才不會被岩面蓋住。
 * 這一段沒有岩島就回傳 null。
 */
function buildIsle(x0: number): THREE.BufferGeometry | null {
  const xs = sampleXs(x0)
  const nx = xs.length - 1
  const col: Column = newColumn()
  const isle: boolean[] = []
  const top: number[] = []
  const bot: number[] = []
  const back: number[] = []
  let any = false
  for (let i = 0; i <= nx; i++) {
    const x = xs[i]!
    column(x, col)
    if (wreckAt(x)) col.isle = false
    isle.push(col.isle)
    any ||= col.isle
    top.push(col.isleTop)
    bot.push(col.isleBottom)
    back.push(caveBackZ(x) - 0.6)
  }
  if (!any) return null
  // 岩島兩端收成一點：沒有岩島的那一欄縮到旁邊岩島的中線上
  for (let i = 0; i <= nx; i++) {
    if (isle[i]) continue
    const j = isle[i - 1] ? i - 1 : isle[i + 1] ? i + 1 : -1
    if (j < 0) continue
    top[i] = bot[i] = (top[j]! + bot[j]!) / 2
  }
  const pos: number[] = []
  const colors: number[] = []
  const idx: number[] = []
  const c = new THREE.Color()
  const xi = (i: number) => xs[i]!
  const grid = (
    rows: number,
    vert: (i: number, r: number) => [number, number, number],
    shade: number,
    flip: boolean,
  ) => {
    const base = pos.length / 3
    for (let i = 0; i <= nx; i++) {
      for (let r = 0; r <= rows; r++) {
        const v = vert(i, r)
        pos.push(...v)
        caveRock(v[0], v[1], v[2], c).multiplyScalar(shade)
        colors.push(c.r, c.g, c.b)
      }
    }
    const w = rows + 1
    for (let i = 0; i < nx; i++) {
      if (!isle[i] && !isle[i + 1]) continue
      for (let r = 0; r < rows; r++) {
        const a = base + i * w + r
        const b = a + w
        if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1)
        else idx.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const lift = (i: number) => Math.min(FRONT_LIFT, (top[i]! - bot[i]!) * 0.25)
  // 岩面：由下往上
  grid(
    FACE_ROWS,
    (i, r) => {
      const lo = bot[i]! + lift(i)
      const y = lo + ((top[i]! - lift(i) - lo) * r) / FACE_ROWS
      return [xi(i), y, faceZ(xi(i), y)]
    },
    1.05,
    false,
  )
  // 頂面與底面：從岩面往後延伸到背壁，靠鏡頭那側往內收
  for (const up of [true, false]) {
    grid(
      CEIL_ROWS,
      (i, r) => {
        const edge = up ? top[i]! - lift(i) : bot[i]! + lift(i)
        const z0 = faceZ(xi(i), edge)
        const z = z0 + ((back[i]! - z0) * r) / CEIL_ROWS
        const y = up
          ? top[i]! - lift(i) * smoothstep(-0.5, 1, z)
          : bot[i]! + lift(i) * smoothstep(-0.5, 1, z)
        return [xi(i), y, z]
      },
      up ? 1.15 : 0.6,
      !up,
    )
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** 氣室裡的水面：一片從岩面延伸到背壁的水平面。這一段沒有氣室就回傳 null。 */
function buildAir(x0: number): THREE.BufferGeometry | null {
  const nx = Math.round(CHUNK / STEP)
  const col: Column = newColumn()
  const pos: number[] = []
  const idx: number[] = []
  let prev: [number, number, number] | null = null
  for (let i = 0; i <= nx; i++) {
    const x = x0 + i * STEP
    column(x, col)
    const air = col.cave && col.air < col.ceil - 0.05
    const cur: [number, number, number] | null = air
      ? [col.air, faceZ(x, col.air) + 0.3, caveBackZ(x) - 0.6]
      : null
    if (cur && prev) {
      const b = pos.length / 3
      const xp = x - STEP
      pos.push(xp, prev[0], prev[1], xp, prev[0], prev[2], x, cur[0], cur[1], x, cur[0], cur[2])
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3)
    }
    prev = cur
  }
  if (idx.length === 0) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

/**
 * 魚會碰到的海底：在遊玩平面上沿著海床（洞窟裡是洞底）畫一條細細的深色線。
 * 海床的網格往後延伸到遠方，整片描邊的話遠方的沙地也會有線，所以只畫這一條。
 * aSide 是 -0.5（下緣）或 0.5（上緣），粗細照鏡頭距離，畫面上一樣粗。
 */
function buildFloorLine(x0: number): THREE.BufferGeometry {
  const pos: number[] = []
  const side: number[] = []
  const idx: number[] = []
  const STEP = 0.5
  const n = Math.round(CHUNK / STEP)
  const col: Column = newColumn()
  // 沉船另畫實體輪廓，海床線只接到船身兩端。
  let previous = false
  let onMound = false
  function append(x: number, y: number) {
    const a = side.length
    pos.push(x, y, 0.05, x, y, 0.05)
    side.push(-0.5, 0.5)
    if (previous) idx.push(a - 2, a, a - 1, a - 1, a, a + 1)
    previous = true
  }
  for (let i = 0; i <= n; i++) {
    let x = x0 + i * STEP
    const w = wreckAt(x)
    let y: number
    if (w) {
      if (x - w.x0 < STEP) x = w.x0
      else if (w.x1 - x < STEP) x = w.x1
      else {
        previous = false
        continue
      }
      y = seabedY(x)
    } else {
      column(x, col)
      y = col.cave ? col.floor : col.seabed
      // 岩頂可能懸空，讓岩面透過深度測試遮住海床線，保留岩簷下露出的地面。
      if (geoMouthFloor(x) !== null) {
        previous = false
        continue
      }
    }
    const top = w || col.cave ? y : moundFloor(x, y)
    // Refine only at the curved reef edge, including transitions back to sand.
    if (previous && !w && !col.cave && (top > y || onMound)) {
      for (let j = 1; j < 8; j++) {
        const px = x - STEP + (j * STEP) / 8
        append(px, moundFloor(px, seabedY(px)))
      }
    }
    append(x, top)
    onMound = top > y
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1))
  g.setIndex(idx)
  return g
}

function floorLineMaterial(thick: { value: number }): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x020509,
    transparent: true,
    opacity: 0.83,
    depthWrite: false,
    fog: false,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uThick = thick
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aSide;\nuniform float uThick;',
      )
      .replace(
        '#include <begin_vertex>',
        // 線的中心略高於海底，下半截才不會埋進沙裡
        '#include <begin_vertex>\ntransformed.y += (aSide + 0.3) * uThick;',
      )
  }
  mat.customProgramCacheKey = () => 'floor-line'
  clipUnderwater(mat)
  return mat
}

interface Chunk {
  floor: THREE.Mesh
  line: THREE.Mesh
  roof: THREE.Mesh | null
  isle: THREE.Mesh | null
  air: THREE.Mesh | null
}

export class Seabed {
  readonly shadows = new BedShadows()
  private readonly chunks = new Map<number, Chunk>()
  private readonly floorMat: THREE.MeshToonMaterial
  private readonly roofMat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
  })
  /** 氣室的水面：從底下看是一片會反光的銀色。 */
  private readonly airMat = new THREE.MeshBasicMaterial({
    color: 0xbfe6f5,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  })

  constructor(
    private readonly scene: THREE.Scene,
    u: StyleUniforms,
  ) {
    this.floorMat = floorMaterial(u, this.shadows)
    this.floorMat.addEventListener('dispose', () => this.shadows.map.dispose())
    this.roofMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStonePos;')
        .replace('#include <begin_vertex>', ROCK_POSITION)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vStonePos;
          ${STONE_LAYERS}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb *= stoneLayers(vStonePos,smoothstep(0.,9.,-vStonePos.z));`,
        )
    }
    this.roofMat.customProgramCacheKey = () => 'cave-strata'
    clipUnderwater(this.roofMat)
  }

  private readonly lineThick = { value: 0.1 }
  private readonly lineMat = floorLineMaterial(this.lineThick)

  /** 丟掉所有已生成的海床段（換了地圖），之後再依新地形重新生成。 */
  reset(): void {
    for (const ch of this.chunks.values()) this.dispose(ch)
    this.chunks.clear()
  }

  /** 生成鏡頭附近缺少的海床段、丟掉太遠的。每幀最多生成一段，避免卡頓；腳下那段一定立刻生成。 */
  update(focusX: number, dist: number): void {
    this.lineThick.value = dist * 0.006
    const lo = Math.floor((focusX - RANGE) / CHUNK)
    const hi = Math.floor((focusX + RANGE) / CHUNK)
    for (const [k, ch] of this.chunks) {
      if (k >= lo - 1 && k <= hi + 1) continue
      this.dispose(ch)
      this.chunks.delete(k)
    }
    const here = Math.floor(focusX / CHUNK)
    if (!this.chunks.has(here)) this.build(here)
    // 由近到遠補齊
    for (let d = 1; d <= hi - lo; d++) {
      for (const k of [here - d, here + d]) {
        if (k < lo || k > hi || this.chunks.has(k)) continue
        this.build(k)
        return
      }
    }
  }

  private build(k: number): void {
    const x0 = k * CHUNK
    const floor = new THREE.Mesh(buildFloor(x0), this.floorMat)
    floor.frustumCulled = false
    this.scene.add(floor)
    const line = new THREE.Mesh(buildFloorLine(x0), this.lineMat)
    line.frustumCulled = false
    this.scene.add(line)
    const roofGeo = buildRoof(x0)
    let roof: THREE.Mesh | null = null
    if (roofGeo) {
      roof = new THREE.Mesh(roofGeo, this.roofMat)
      roof.frustumCulled = false
      roof.layers.enable(SOLID_LAYER)
      this.scene.add(roof)
    }
    const mesh = (geo: THREE.BufferGeometry | null, mat: THREE.Material) => {
      if (!geo) return null
      const m = new THREE.Mesh(geo, mat)
      m.frustumCulled = false
      // 氣室的水面不是實體
      if (mat !== this.airMat) m.layers.enable(SOLID_LAYER)
      this.scene.add(m)
      return m
    }
    this.chunks.set(k, {
      floor,
      line,
      roof,
      isle: mesh(buildIsle(x0), this.roofMat),
      air: mesh(buildAir(x0), this.airMat),
    })
  }

  private dispose(ch: Chunk): void {
    this.scene.remove(ch.floor, ch.line)
    ch.floor.geometry.dispose()
    ch.line.geometry.dispose()
    for (const m of [ch.roof, ch.isle, ch.air]) {
      if (!m) continue
      this.scene.remove(m)
      m.geometry.dispose()
    }
  }
}
