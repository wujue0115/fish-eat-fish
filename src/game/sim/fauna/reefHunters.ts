import { like } from './kit'
import type { Def } from './types'

// 新增在原有圖鑑之後，舊存檔以索引記錄的物種不會位移。
export const REEF_HUNTERS: readonly Def[] = [
  {
    // Aipysurus laevis
    key: 'olive-sea-snake',
    name: '橄欖海蛇',
    group: 'reptile',
    len: [0.9, 1.8],
    depth: [0, 40],
    speed: 3.8,
    w: 1,
    hunter: true,
    traits: ['venom'],
    biomes: ['reef', 'rocky'],
    temp: [21, 34],
    color: 0x726943,
    belly: 0xd6c898,
    fin: 0x524831,
    body: like('sea-krait', {
      height: 0.043,
      width: 0.037,
      pattern: undefined,
      bands: undefined,
      patternColor: undefined,
    }),
    look: '橄欖褐色的背部逐漸過渡到淺色腹部，身體後段側扁，尾端像一片槳。',
    habit: '在珊瑚和岩縫之間尋找小魚，游動時身體左右彎曲，靠扁尾推水前進。',
    home: '澳洲北部與西部的珊瑚礁、岩礁和潟湖。',
  },
  {
    // Octopus bimaculoides
    key: 'two-spot-octopus',
    name: '加州雙斑章魚',
    group: 'cephalopod',
    len: [0.18, 0.48],
    depth: [0, 40],
    speed: 4,
    w: 2,
    hunter: true,
    bottom: true,
    traits: ['ink', 'ambush'],
    biomes: ['kelp', 'rocky', 'sand'],
    temp: [10, 24],
    color: 0xb27a50,
    belly: 0xe9c49b,
    fin: 0x925135,
    body: like('octopus', {
      height: 0.275,
      width: 0.24,
      limb: 1.12,
      pattern: 'spots',
      patternColor: 0x86513a,
    }),
    look: '身體兩側各有一枚鑲著藍色環紋的眼斑，真正的眼睛位在眼斑上方。',
    habit: '白天常藏在岩縫與空貝殼裡，用八條腕足探查海床，捕食小蟹和貝類。',
    home: '美國加州到墨西哥下加利福尼亞的潮間帶和淺海。',
  },
]
