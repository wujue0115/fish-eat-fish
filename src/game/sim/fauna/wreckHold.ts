import { like } from './kit'
import type { Def } from './types'

/**
 * 沉船艙：躲在深處沉船船艙裡的大魚。其他住在沉船裡的生物（康吉鰻、螯龍蝦、
 * 鎧甲蝦、大眼鯛、狼鰻、鞍帶石斑）在各自的檔案裡把 wreckhold 加進生態域。
 */
export const WRECK_HOLD: readonly Def[] = [
  {
    key: 'atlantic-wreckfish',
    name: '多鋸鱸',
    group: 'fish',
    len: [0.6, 2.0],
    depth: [40, 1000],
    speed: 5,
    hunter: true,
    w: 1.2,
    traits: ['ambush'],
    biomes: ['wreckhold'],
    color: 0x4e4a44,
    belly: 0x9a948a,
    fin: 0x3a3632,
    body: like('grouper', {
      pattern: undefined,
      height: 0.24,
      mouth: 1.6,
    }),
    look: '灰褐色的大鱸魚，下巴往前突出，鰓蓋上有一道粗粗的骨稜。',
    habit:
      '英文名字就叫「沉船魚」：小時候跟著漂流的木頭和殘骸漂洋過海，長大後住進深處的沉船和岩洞，一住就是幾十年。',
    home: '大西洋、地中海與南半球溫帶海域的深礁與沉船。',
  },
  {
    key: 'atlantic-goliath-grouper',
    name: '大西洋巨石斑',
    group: 'fish',
    len: [1.2, 2.5],
    depth: [1, 100],
    speed: 4,
    hunter: true,
    w: 0.5,
    traits: ['ambush', 'gulp'],
    biomes: ['wreckhold', 'wreck'],
    color: 0x6a5a3e,
    belly: 0xb4a07a,
    fin: 0x4e422c,
    body: like('grouper', { height: 0.23, width: 0.17, patternColor: 0x4a3c26 }),
    look: '黃褐色的巨大石斑，身上有一塊塊深色的斑，頭寬嘴大，可以長到三百多公斤。',
    habit: '一艘沉船常常住著好幾條，各自守著一間艙房；受到驚嚇時會發出像打鼓一樣的低沉聲音。',
    home: '西大西洋的佛羅里達、加勒比海到巴西的淺礁與沉船。',
  },
]
