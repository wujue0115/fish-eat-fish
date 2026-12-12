import type { BodyShape, Group, Trait } from '../species'
import type { Biome } from '../terrain'

export { DEEP } from '../constants'

/** 一個物種的原始資料；species.ts 會換算出遊戲用的數值。 */
export interface Def {
  key: string
  name: string
  group: Group
  /** 實際體長的範圍 [常見的最小, 最大]（公尺）。 */
  len: readonly [number, number]
  /** 棲息深度 [最淺, 最深]（公尺）。 */
  depth: [number, number]
  speed: number
  /** 出現機率的權重（預設 1.5）。 */
  w?: number
  school?: boolean
  hunter?: boolean
  glow?: number
  habitat?: 'cave' | 'air'
  biomes?: readonly Biome[]
  biomeOnly?: boolean
  /** 適合的海面水溫（°C）；沒寫就看 temps.ts 或從生態域推。 */
  temp?: readonly [number, number]
  dive?: number
  /** 海鳥吃得下的獵物最大體長（公尺）：鳥的嘴和食道有限，只吃比自己小很多的魚。 */
  maxPrey?: number
  bottom?: boolean
  traits?: readonly Trait[]
  zone?: number
  /** 活動的時段：night 是夜行性（白天躲著休息），day 是日行性（晚上休息）。 */
  active?: 'night' | 'day'
  /** 日夜垂直洄游：晚上從深處浮上表層覓食。 */
  migrate?: boolean
  /** 傳說生物：平常不出現，條件對了才偶爾現身（見 sim/legends.ts）。 */
  legend?: boolean
  color: number
  belly: number
  fin: number
  body: BodyShape
  /** 圖鑑：外觀。 */
  look: string
  /** 圖鑑：習性。 */
  habit: string
  /** 圖鑑：棲地。 */
  home: string
}
