import { hasTrait, SPECIES, type Species } from './species'

/**
 * 每種生物逃命的方式都不一樣：
 * - 耐力型（鮪、鯖、沙丁魚、鯨豚、企鵝）：在開闊水域生活，能長時間全速游，衝完也還很快；
 * - 短衝型（珊瑚礁、岩礁的魚、底棲的魚）：猛衝一下就沒力，靠躲進礁石或貼回海底保命；
 * - 防禦型（河豚、獅子魚、箱魨、海馬、電鰻）：游不快，靠刺、毒、膨脹或放電保護自己；
 * - 噴射型（魷魚、章魚）：猛然噴水彈開，常常再噴一團墨掩護；
 * - 甩尾型（蝦、龍蝦、螃蟹）：甩尾彈開一下，再躲回海底；
 * - 一般：能全速衝一兩秒，之後保持一點速度拉開距離。
 */
export type EscapeStyle =
  | 'endurance'
  | 'darter'
  | 'defender'
  | 'jet'
  | 'crawler'
  | 'normal'
  | 'none'

export interface Escape {
  style: EscapeStyle
  /** 被逼急時能全速衝多久（秒）。 */
  burst: number
  /** 衝完要休息多久才能再全速衝一次（秒）。 */
  rest: number
  /** 沒在全速衝的時候，逃跑最多用全速的幾成。 */
  tired: number
  /** 累了就往海底、礁石躲。 */
  hide: boolean
}

const STYLES: Readonly<Record<EscapeStyle, Escape>> = {
  endurance: { style: 'endurance', burst: 3, rest: 3, tired: 0.7, hide: false },
  normal: { style: 'normal', burst: 1.5, rest: 3.5, tired: 0.5, hide: false },
  darter: { style: 'darter', burst: 0.7, rest: 4, tired: 0.35, hide: true },
  jet: { style: 'jet', burst: 0.8, rest: 3, tired: 0.4, hide: false },
  crawler: { style: 'crawler', burst: 0.4, rest: 4, tired: 0.3, hide: true },
  defender: { style: 'defender', burst: 0.4, rest: 5, tired: 0.25, hide: false },
  none: { style: 'none', burst: 0, rest: 0, tired: 0, hide: false },
}

/** 游得特別慢、靠身體防禦的體型（和 motion.ts 的 SLOW 一致）。 */
const SLOW =
  /seahorse|pipefish|seadragon|frogfish|sargassumfish|handfish|batfish|sunfish|mola|boxfish|cowfish|puffer|porcupine|angler|seadevil|footballfish/
/** 珊瑚礁、岩礁這類有地方躲的生態域。 */
const COVER = new Set([
  'reef',
  'rocky',
  'wreck',
  'kelp',
  'mangrove',
  'meadow',
  'coldcoral',
  'sponge',
])

function classify(sp: Species): EscapeStyle {
  if (sp.group === 'jelly' || sp.group === 'bird') return 'none'
  if (sp.group === 'crustacean') return 'crawler'
  if (sp.group === 'cephalopod') return 'jet'
  if (
    SLOW.test(sp.key) ||
    hasTrait(sp, 'puff') ||
    hasTrait(sp, 'shock') ||
    hasTrait(sp, 'slime') ||
    (hasTrait(sp, 'venom') && sp.group === 'fish')
  )
    return 'defender'
  if (sp.group === 'cetacean' || sp.group === 'mammal' || sp.group === 'penguin') return 'endurance'
  if (sp.bottom || hasTrait(sp, 'ambush')) return 'darter'
  if (sp.group === 'reptile' || sp.group === 'ray') return 'normal'
  // 成群在開闊水域洄游的（沒有固定生態域或住外洋）、會跳出水面的，耐力好
  const biomes = sp.biomes ?? []
  const open = biomes.length === 0 || biomes.some((b) => b === 'ocean' || b === 'sargassum')
  if ((open && sp.school) || hasTrait(sp, 'leap')) return 'endurance'
  if (open) return 'normal'
  // 只住在礁石、海藻這種有地方躲的生態域：衝一下就躲
  if (biomes.every((b) => COVER.has(b))) return 'darter'
  return 'normal'
}

/** 各物種的逃跑方式，順序和 SPECIES 一樣。 */
export const ESCAPES: readonly Escape[] = SPECIES.map((sp) => STYLES[classify(sp)])

/** 圖鑑裡的說明。 */
export const ESCAPE_TEXT: Readonly<Record<EscapeStyle, string>> = {
  endurance: '耐力型：能長距離全速逃跑',
  normal: '一般：能全速衝一兩秒，再慢慢拉開距離',
  darter: '短衝型：猛衝一下就躲進礁石或海底',
  jet: '噴射型：猛然噴水彈開',
  crawler: '甩尾型：甩尾彈開一下，再躲回海底',
  defender: '防禦型：游不快，靠刺、毒、膨脹或放電保護自己',
  none: '不會逃，隨波漂流',
}
