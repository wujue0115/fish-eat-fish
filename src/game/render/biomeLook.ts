import * as THREE from 'three'
import type { Biome } from '../sim/terrain'

/**
 * 每個生態域自己的氣氛：疊在依深度變化的水色上面的色調、水的清澈程度、
 * 懸浮微粒的顏色與多寡、陽光光束的強弱。跨過邊界時由 Environment 慢慢混合過去。
 */
export interface BiomeLook {
  /** 疊上去的水色與比例。 */
  water: number
  tint: number
  /** 能見距離的倍數：大於 1 比較清澈，小於 1 比較混濁。 */
  clarity: number
  /** 懸浮微粒的顏色、大小與不透明度倍數；null 表示照深度用預設的（淺海白、深海發光）。 */
  particle: number | null
  particleSize: number
  particleAmount: number
  /** 陽光光束的強度倍數。 */
  rays: number
}

const base: BiomeLook = {
  water: 0x000000,
  tint: 0,
  clarity: 1,
  particle: null,
  particleSize: 1,
  particleAmount: 1,
  rays: 1,
}

const look = (o: Partial<BiomeLook>): BiomeLook => ({ ...base, ...o })

export const BIOME_LOOKS: Readonly<Record<Biome, BiomeLook>> = {
  // 熱帶珊瑚礁：清澈的土耳其藍
  reef: look({ water: 0x54d9ce, tint: 0.42, clarity: 1.15, rays: 1.1 }),
  // 紅樹林：單寧染成的茶綠色，混濁、漂著碎葉和泥沙
  mangrove: look({
    water: 0x277e66,
    tint: 0.79,
    clarity: 0.52,
    particle: 0xd9c48a,
    particleSize: 1.4,
    particleAmount: 0.95,
    rays: 1.18,
  }),
  // 沉船礁：偏灰的綠藍，有點混
  wreck: look({ water: 0x417775, tint: 0.35, clarity: 0.75, particle: 0xcfe0d8, rays: 0.8 }),
  // 外洋：極清澈的寶藍色，幾乎沒有懸浮物，光束一路照下去
  ocean: look({ water: 0x175d96, tint: 0.55, clarity: 1.7, particleAmount: 0.35, rays: 1.05 }),
  // 馬尾藻海：一樣清澈的藍，但漂著金黃色的藻屑
  sargassum: look({
    water: 0x1c7fd0,
    tint: 0.45,
    clarity: 1.4,
    particle: 0xe0b84a,
    particleSize: 1.3,
    particleAmount: 1.2,
    rays: 1.3,
  }),
  // 海藻林：溫帶冷水，偏綠
  kelp: look({ water: 0x358879, tint: 0.4, clarity: 0.85, particle: 0xd6f0d0, rays: 1.2 }),
  meadow: look({ water: 0x65bca0, tint: 0.3 }),
  rocky: look({ water: 0x397698, tint: 0.22, clarity: 0.9 }),
  sand: look({ water: 0x85dcdb, tint: 0.32, clarity: 1.25, rays: 1.2 }),
  // 冰海：偏青偏白的冷色，漂著冰晶
  ice: look({
    water: 0x9fdbe6,
    tint: 0.45,
    clarity: 1.1,
    particle: 0xffffff,
    particleSize: 1.3,
    particleAmount: 1.2,
  }),
  slope: look({ water: 0x375674, tint: 0.24, particle: 0xb7cfda }),
  sponge: look({ water: 0x557ca8, tint: 0.18, particle: 0xbfe8ff }),
  // 冷水珊瑚林：深藍裡飄著大片海雪
  coldcoral: look({
    water: 0x2a4f8a,
    tint: 0.25,
    particle: 0xfff0dc,
    particleSize: 1.3,
    particleAmount: 1.4,
  }),
  plain: look({ water: 0x152338, tint: 0.33, particleAmount: 0.68 }),
  // 熱泉：帶著鏽紅色，水裡是暖橘色的礦物粒子，比較混
  vents: look({
    water: 0x5a1e10,
    tint: 0.45,
    clarity: 0.7,
    particle: 0xff9a50,
    particleSize: 1.2,
    particleAmount: 1.3,
  }),
  // 冷泉：滲出甲烷的海床，暗綠色，漂著發綠光的細菌
  seep: look({ water: 0x1b443b, tint: 0.45, clarity: 0.8, particle: 0x8affb0 }),
  whalefall: look({ water: 0x383449, tint: 0.25, particle: 0xe8e0ff }),
  // 超深淵：連一點顏色都沒有，看得最近
  hadal: look({ water: 0x080f20, tint: 0.4, clarity: 0.65, particleAmount: 0.6 }),
  cave: look({ water: 0x223c40, tint: 0.36, particle: 0x93c8b2 }),
  // 晶洞：紫色的微光
  crystal: look({ water: 0x353667, tint: 0.4, particle: 0xd6a8ff, particleAmount: 1.3 }),
  cavern: look({ water: 0x163b40, tint: 0.3, clarity: 1.2 }),
  // 藍洞：一片純淨的深藍
  bluehole: look({ water: 0x123769, tint: 0.45, clarity: 1.15, particleAmount: 0.6 }),
  // 地底海：又暗又空曠，看得很遠
  undersea: look({ water: 0x122c40, tint: 0.35, clarity: 1.5, particleAmount: 0.5 }),
  // 熔岩管：帶一點暗紅，漂著火山灰
  lavatube: look({ water: 0x361e1b, tint: 0.35, particle: 0xff8a50, particleAmount: 0.8 }),
  // 冰洞：透著藍光，水很清
  icecave: look({ water: 0x508ca2, tint: 0.4, clarity: 1.25, particle: 0xeaf8ff }),
  // 海蝕洞：還有一點外面的光
  seacave: look({ water: 0x326963, tint: 0.2 }),
  // 發光洞：青綠色的點點微光
  glowcave: look({
    water: 0x08302c,
    tint: 0.45,
    particle: 0x6affd8,
    particleSize: 1.3,
    particleAmount: 1.6,
  }),
  // 沉船艙：鏽色的暗水，漂著鐵鏽和木屑
  wreckhold: look({ water: 0x302626, tint: 0.35, particle: 0xc08a5a, particleAmount: 0.9 }),
}

/** 平滑過渡中的氣氛（顏色用 THREE.Color 才能插值）。 */
export class LookBlend {
  readonly water = new THREE.Color(0, 0, 0)
  tint = 0
  clarity = 1
  readonly particle = new THREE.Color(1, 1, 1)
  /** 有沒有指定微粒顏色的程度（0 表示用預設的）。 */
  custom = 0
  particleSize = 1
  particleAmount = 1
  rays = 1
  private readonly tmp = new THREE.Color()

  /** 朝 target 靠近 k（0..1）。 */
  approach(target: BiomeLook, k: number): void {
    this.water.lerp(this.tmp.setHex(target.water), k)
    this.tint += (target.tint - this.tint) * k
    this.clarity += (target.clarity - this.clarity) * k
    if (target.particle !== null) this.particle.lerp(this.tmp.setHex(target.particle), k)
    this.custom += ((target.particle === null ? 0 : 1) - this.custom) * k
    this.particleSize += (target.particleSize - this.particleSize) * k
    this.particleAmount += (target.particleAmount - this.particleAmount) * k
    this.rays += (target.rays - this.rays) * k
  }

  snap(target: BiomeLook): void {
    this.approach(target, 1)
  }
}
