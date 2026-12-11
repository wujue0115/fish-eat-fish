export interface BodyShape {
  /** 半身高（相對於體長 1）。 */
  height: number
  /** 半身寬。 */
  width: number
  tail: number
  dorsal: number
  snout?: number
  /** 頭上的發光誘餌。 */
  lure?: boolean
  /** 身側發光點數量。 */
  photophores?: number
  /** 身上的花紋：直條、橫紋、斑點、背上的波浪紋、背部深色鞍斑。 */
  pattern?: 'bands' | 'stripes' | 'spots' | 'tiger' | 'saddle'
  patternColor?: number
  /** bands 的條數。 */
  bands?: number
  /** 細長的鰻形身體，背鰭一路連到尾巴。 */
  eel?: boolean
  /** 尾鰭形狀：分叉（預設）、新月、圓扇、尖尾。 */
  tailShape?: 'fork' | 'lunate' | 'round' | 'point'
  /** 高大的帆狀背鰭高度。 */
  sail?: number
  /** 背鰭與臀鰭往後拖長。 */
  finTrail?: number
  /** 身上的刺。 */
  spikes?: number
  /** 眼睛大小倍率。 */
  eyeScale?: number
  /** 沒有眼睛（洞穴魚）。 */
  eyeless?: boolean
  /** 下巴的發光觸鬚。 */
  barbel?: boolean
  /** 額頭隆起的程度（鬼頭刀、鸚哥魚的方頭）。 */
  brow?: number
  /** 腹部往下凸出的程度（銀斧魚的斧形肚子）。 */
  keel?: number
  /** 身體後半截像被切掉一樣（翻車魚），尾鰭換成一圈舵鰭。 */
  truncate?: boolean
  /** 圓球形的身體（河豚膨脹後）。 */
  ball?: boolean
  /** 鯊魚體型：上長下短的歪尾、鰓裂、往後掠的大胸鰭、嘴巴在吻部下方。 */
  shark?: boolean
  /** 吻部前方的長劍（旗魚）。 */
  bill?: number
  /** 第二背鰭（與對應的臀鰭）的高度；鮪魚的是長長的鐮刀形。 */
  dorsal2?: number
  /** 第二背鰭到尾巴之間的小離鰭數量（鮪魚、鯖魚）。 */
  finlets?: number
  /** 背鰭是一根根硬棘，棘的數量（石狗公、獅子魚、石斑）。 */
  spinyDorsal?: number
  /** 扇形的大胸鰭長度（獅子魚、石狗公）。 */
  fanPectoral?: number
  /** 鰭上有條紋。 */
  stripedFins?: boolean
  /** 沒有胸鰭（裸胸鯙）。 */
  noPectoral?: boolean
  /** 腹鰭拖成長絲（神仙魚）。 */
  pelvicTrail?: number
  /** 露在嘴外的尖牙長度（蝰魚、梭魚、燈籠巨口）。 */
  fangs?: number
  /** 頭頂的紅色冠羽長度（皇帶魚）。 */
  crest?: number
  /** 撐在海底的三根長鰭條長度（三腳魚）。 */
  tripod?: number
  /** 尾巴後面細長的鞭狀尾長度（銀鮫、寬咽魚、鼠尾鱈）。 */
  whip?: number
  /** 鰭尖的顏色（黑鰭礁鯊的黑色鰭尖）。 */
  finTip?: number
  /** 嘴巴大小倍率：影響畫出來的嘴長，也影響吃東西的範圍。 */
  mouth?: number
}

/**
 * 魚種的特殊性質：
 * - puff：受威脅時膨脹成刺球，膨脹時吃不下去，咬下去的會被刺傷。
 * - venom：身上有毒刺，比牠大不到三倍就吃下去會中毒，變慢一陣子。
 * - shock：放電，把靠近的大魚電到麻痺。
 * - dash：盯上獵物、距離夠近時突然爆發衝刺。
 * - ambush：平常幾乎不動，等獵物靠近才突襲。
 * - lure：用發光的誘餌把小魚引過來。
 * - gulp：大嘴，可以吞下跟自己差不多大的獵物。
 */
export type Trait = 'puff' | 'venom' | 'shock' | 'dash' | 'ambush' | 'lure' | 'gulp'

export interface Species {
  key: string
  name: string
  /** 體長（公尺）。 */
  size: number
  /** 棲息深度範圍（公尺，正值）。 */
  minDepth: number
  maxDepth: number
  /** 全速（公尺/秒）。 */
  speed: number
  school: boolean
  /** 會主動獵食比自己小的魚。 */
  hunter: boolean
  spawnWeight: number
  /** cave：只住在洞窟裡（不看深度）。 */
  habitat?: 'cave'
  traits?: readonly Trait[]
  color: number
  belly: number
  fin: number
  /** 鰭與發光器的發光強度 0..1。 */
  glow: number
  body: BodyShape
}

export const PLAYER_SPECIES = 0

const DEEP = 2000

type Def = Omit<Species, 'body' | 'glow' | 'school' | 'hunter'> & {
  glow?: number
  school?: boolean
  hunter?: boolean
  body: BodyShape
}

function fish(d: Def): Species {
  return { glow: 0, school: false, hunter: false, ...d }
}

/** 依出沒的區域排列（圖鑑的編號就是這個順序）：淺海、暮光層、午夜層與深淵、洞窟。 */
export const SPECIES: readonly Species[] = [
  fish({
    key: 'player',
    name: '你',
    size: 1,
    minDepth: 0,
    maxDepth: DEEP,
    speed: 8,
    hunter: true,
    spawnWeight: 0,
    color: 0xff7a2f,
    belly: 0xffe0b0,
    fin: 0xff4d1a,
    body: { height: 0.2, width: 0.12, tail: 0.28, dorsal: 0.12 },
  }),

  // ── 陽光淺海 ──
  fish({
    key: 'sardine',
    name: '銀鱗魚',
    size: 0.45,
    minDepth: 0,
    maxDepth: 160,
    speed: 7,
    school: true,
    spawnWeight: 9,
    color: 0x5f8fb4,
    belly: 0xeef6fb,
    fin: 0x9fc4dc,
    body: { height: 0.1, width: 0.055, tail: 0.22, dorsal: 0.06 },
  }),
  fish({
    key: 'clownfish',
    name: '小丑魚',
    size: 0.4,
    minDepth: 0,
    maxDepth: 60,
    speed: 4.5,
    school: true,
    spawnWeight: 3,
    color: 0xff7b1c,
    belly: 0xffa860,
    fin: 0xff8a2a,
    body: {
      height: 0.2,
      width: 0.09,
      tail: 0.18,
      dorsal: 0.1,
      tailShape: 'round',
      pattern: 'bands',
      bands: 3,
      patternColor: 0xffffff,
    },
  }),
  fish({
    key: 'butterflyfish',
    name: '蝴蝶魚',
    size: 0.5,
    minDepth: 0,
    maxDepth: 80,
    speed: 5,
    school: true,
    spawnWeight: 3,
    color: 0xffe066,
    belly: 0xfffbe6,
    fin: 0xffb81a,
    body: {
      snout: 0.12,
      finTrail: 0.05,
      height: 0.32,
      width: 0.06,
      tail: 0.18,
      dorsal: 0.14,
      tailShape: 'round',
      pattern: 'bands',
      bands: 1,
      patternColor: 0x262a3a,
    },
  }),
  fish({
    key: 'tang',
    name: '藍刺尾鯛',
    size: 0.6,
    minDepth: 0,
    maxDepth: 90,
    speed: 6,
    school: true,
    spawnWeight: 3.5,
    color: 0x2a5bd7,
    belly: 0x5a8af0,
    fin: 0xffd23f,
    body: {
      height: 0.28,
      width: 0.07,
      tail: 0.24,
      dorsal: 0.1,
      tailShape: 'lunate',
      pattern: 'saddle',
      patternColor: 0x111a44,
    },
  }),
  fish({
    key: 'damsel',
    name: '條紋雀鯛',
    size: 0.7,
    minDepth: 0,
    maxDepth: 110,
    speed: 5,
    school: true,
    spawnWeight: 5,
    color: 0xf2c933,
    belly: 0xfff3c2,
    fin: 0x2a2f6e,
    body: {
      height: 0.24,
      width: 0.07,
      tail: 0.25,
      dorsal: 0.14,
      pattern: 'bands',
      bands: 4,
      patternColor: 0x2a2f6e,
    },
  }),
  fish({
    key: 'puffer',
    name: '刺河豚',
    size: 0.8,
    minDepth: 0,
    maxDepth: 120,
    speed: 3.5,
    spawnWeight: 2,
    color: 0xc9b37a,
    belly: 0xfdf6e3,
    fin: 0xe0c070,
    traits: ['puff'],
    body: {
      brow: 0.2,
      mouth: 0.8,
      height: 0.3,
      width: 0.28,
      tail: 0.15,
      dorsal: 0.06,
      tailShape: 'round',
      spikes: 28,
      pattern: 'spots',
      patternColor: 0x5e4a2a,
      eyeScale: 1.3,
    },
  }),
  fish({
    key: 'mackerel',
    name: '花腹鯖',
    size: 0.9,
    minDepth: 0,
    maxDepth: 150,
    speed: 9,
    school: true,
    spawnWeight: 5,
    color: 0x3f7d8c,
    belly: 0xe8f1f2,
    fin: 0x6c8f96,
    body: {
      dorsal2: 0.06,
      finlets: 5,
      height: 0.12,
      width: 0.07,
      tail: 0.26,
      dorsal: 0.07,
      tailShape: 'lunate',
      pattern: 'tiger',
      patternColor: 0x173640,
    },
  }),
  fish({
    key: 'angelfish',
    name: '神仙魚',
    size: 0.9,
    minDepth: 5,
    maxDepth: 120,
    speed: 5,
    spawnWeight: 2,
    color: 0xf5d742,
    belly: 0xfff6c8,
    fin: 0x2c3e8c,
    body: {
      pelvicTrail: 0.3,
      height: 0.38,
      width: 0.06,
      tail: 0.2,
      dorsal: 0.18,
      finTrail: 0.25,
      tailShape: 'round',
      pattern: 'bands',
      bands: 3,
      patternColor: 0x1e2a5c,
    },
  }),
  fish({
    key: 'scorpionfish',
    name: '石狗公',
    size: 1,
    minDepth: 5,
    maxDepth: 150,
    speed: 4.5,
    hunter: true,
    spawnWeight: 1.6,
    color: 0xb4553b,
    belly: 0xf0c4a4,
    fin: 0xd9774f,
    traits: ['venom', 'ambush'],
    body: {
      spinyDorsal: 12,
      fanPectoral: 0.22,
      stripedFins: true,
      brow: 0.25,
      mouth: 1.6,
      height: 0.22,
      width: 0.12,
      tail: 0.2,
      dorsal: 0.16,
      tailShape: 'round',
      spikes: 10,
      pattern: 'spots',
      patternColor: 0x6e2a1c,
    },
  }),
  fish({
    key: 'lionfish',
    name: '獅子魚',
    size: 0.9,
    minDepth: 2,
    maxDepth: 100,
    speed: 4,
    hunter: true,
    spawnWeight: 1.4,
    traits: ['venom'],
    color: 0xc23b2b,
    belly: 0xffe6dc,
    fin: 0xf6d6cc,
    body: {
      height: 0.2,
      width: 0.09,
      tail: 0.18,
      dorsal: 0.3,
      tailShape: 'round',
      spinyDorsal: 13,
      fanPectoral: 0.42,
      stripedFins: true,
      pattern: 'bands',
      bands: 9,
      patternColor: 0xfff2ea,
    },
  }),
  fish({
    key: 'jack',
    name: '藍背鰺',
    size: 1.4,
    minDepth: 0,
    maxDepth: 260,
    speed: 9,
    school: true,
    spawnWeight: 4,
    color: 0x2d5c8c,
    belly: 0xdfe9f0,
    fin: 0xf0c040,
    body: { dorsal2: 0.05, height: 0.15, width: 0.07, tail: 0.3, dorsal: 0.08 },
  }),
  fish({
    key: 'parrotfish',
    name: '鸚哥魚',
    size: 1.6,
    minDepth: 0,
    maxDepth: 60,
    speed: 5.5,
    spawnWeight: 2.5,
    color: 0x2bb39a,
    belly: 0x9be3d0,
    fin: 0xff7eb6,
    body: {
      brow: 0.35,
      mouth: 0.8,
      height: 0.22,
      width: 0.1,
      tail: 0.24,
      dorsal: 0.08,
      tailShape: 'round',
      pattern: 'spots',
      patternColor: 0xff9ec9,
    },
  }),
  fish({
    key: 'snapper',
    name: '紅鯛',
    size: 2.2,
    minDepth: 30,
    maxDepth: 320,
    speed: 7.5,
    hunter: true,
    spawnWeight: 2.5,
    color: 0xc4413a,
    belly: 0xf6c9b8,
    fin: 0xe0604a,
    body: { spinyDorsal: 10, height: 0.2, width: 0.08, tail: 0.26, dorsal: 0.12 },
  }),
  fish({
    key: 'moray',
    name: '裸胸鯙',
    size: 2.4,
    minDepth: 10,
    maxDepth: 220,
    speed: 6,
    hunter: true,
    spawnWeight: 1.4,
    color: 0x5a6b2a,
    belly: 0x8e9c50,
    fin: 0x5a6b2a,
    traits: ['ambush'],
    body: {
      noPectoral: true,
      fangs: 0.03,
      mouth: 1.4,
      height: 0.06,
      width: 0.05,
      tail: 0.05,
      dorsal: 0.035,
      eel: true,
      tailShape: 'point',
      pattern: 'spots',
      patternColor: 0xe8e2a0,
    },
  }),
  fish({
    key: 'mahi',
    name: '鬼頭刀',
    size: 2.6,
    minDepth: 0,
    maxDepth: 180,
    speed: 12,
    hunter: true,
    spawnWeight: 1.4,
    color: 0x2f9e55,
    belly: 0xf7e04a,
    fin: 0x2a7ad8,
    body: {
      brow: 0.9,
      height: 0.2,
      width: 0.07,
      tail: 0.3,
      dorsal: 0.04,
      sail: 0.09,
      tailShape: 'lunate',
    },
  }),
  fish({
    key: 'tuna',
    name: '黃鰭鮪',
    size: 3.2,
    minDepth: 0,
    maxDepth: 260,
    speed: 14,
    school: true,
    hunter: true,
    spawnWeight: 1,
    color: 0x1f3c6e,
    belly: 0xdde6ee,
    fin: 0xffd23a,
    body: {
      dorsal2: 0.12,
      finlets: 7,
      height: 0.17,
      width: 0.11,
      tail: 0.3,
      dorsal: 0.12,
      tailShape: 'lunate',
    },
  }),
  fish({
    key: 'barracuda',
    name: '梭鱗魚',
    size: 3.5,
    minDepth: 50,
    maxDepth: 380,
    speed: 13,
    hunter: true,
    spawnWeight: 1.8,
    color: 0x7e8f9c,
    belly: 0xe5ebef,
    fin: 0x55606a,
    traits: ['dash'],
    body: {
      dorsal2: 0.04,
      fangs: 0.025,
      mouth: 1.3,
      height: 0.08,
      width: 0.06,
      tail: 0.22,
      dorsal: 0.05,
      snout: 0.2,
      pattern: 'bands',
      bands: 7,
      patternColor: 0x58646e,
    },
  }),
  fish({
    key: 'sunfish',
    name: '翻車魚',
    size: 4,
    minDepth: 0,
    maxDepth: 400,
    speed: 3,
    spawnWeight: 0.7,
    color: 0x8c9aa6,
    belly: 0xdfe6ea,
    fin: 0x7d8a96,
    body: {
      truncate: true,
      mouth: 0.5,
      height: 0.5,
      width: 0.1,
      tail: 0.1,
      dorsal: 0.42,
      tailShape: 'round',
    },
  }),
  fish({
    key: 'reefshark',
    name: '黑鰭礁鯊',
    size: 4.5,
    minDepth: 0,
    maxDepth: 220,
    speed: 11,
    hunter: true,
    spawnWeight: 0.9,
    color: 0x8a96a0,
    belly: 0xeef1f3,
    fin: 0x30363d,
    body: {
      shark: true,
      finTip: 0x14171a,
      height: 0.12,
      width: 0.1,
      tail: 0.36,
      dorsal: 0.2,
      snout: 0.08,
    },
  }),
  fish({
    key: 'sailfish',
    name: '雨傘旗魚',
    size: 4.8,
    minDepth: 0,
    maxDepth: 200,
    speed: 16,
    hunter: true,
    spawnWeight: 0.6,
    color: 0x24447a,
    belly: 0xd6e2ee,
    fin: 0x3a6fd1,
    traits: ['dash'],
    body: {
      bill: 0.35,
      height: 0.1,
      width: 0.07,
      tail: 0.32,
      dorsal: 0.04,
      sail: 0.28,
      snout: 0.04,
      tailShape: 'lunate',
      pattern: 'bands',
      bands: 6,
      patternColor: 0x8fb4ff,
    },
  }),

  // ── 暮光層 ──
  fish({
    key: 'hatchetfish',
    name: '銀斧魚',
    size: 0.35,
    minDepth: 150,
    maxDepth: 600,
    speed: 5,
    school: true,
    spawnWeight: 5,
    color: 0x9aa7b8,
    belly: 0xe9eef5,
    fin: 0x7fd8ff,
    glow: 0.6,
    body: {
      keel: 0.6,
      height: 0.34,
      width: 0.05,
      tail: 0.18,
      dorsal: 0.06,
      photophores: 6,
      eyeScale: 1.5,
    },
  }),
  fish({
    key: 'bigeye',
    name: '大眼鯛',
    size: 1.1,
    minDepth: 100,
    maxDepth: 400,
    speed: 7,
    school: true,
    spawnWeight: 4,
    color: 0xd2343c,
    belly: 0xf2a0a0,
    fin: 0xff6a6a,
    body: { spinyDorsal: 9, height: 0.22, width: 0.07, tail: 0.24, dorsal: 0.1, eyeScale: 1.8 },
  }),
  fish({
    key: 'twilight-lantern',
    name: '暮光燈魚',
    size: 1.2,
    minDepth: 110,
    maxDepth: 460,
    speed: 7,
    school: true,
    spawnWeight: 5,
    color: 0x2b3a5a,
    belly: 0x8fa3c4,
    fin: 0x7fd8ff,
    glow: 0.6,
    body: { height: 0.12, width: 0.06, tail: 0.24, dorsal: 0.06, photophores: 5 },
  }),
  fish({
    key: 'ribbonfish',
    name: '白帶魚',
    size: 2.6,
    minDepth: 100,
    maxDepth: 450,
    speed: 9,
    hunter: true,
    spawnWeight: 1.6,
    color: 0xc8d2dc,
    belly: 0xf4f7fa,
    fin: 0xe6eef5,
    glow: 0.2,
    body: {
      fangs: 0.02,
      height: 0.07,
      width: 0.025,
      tail: 0.04,
      dorsal: 0.05,
      snout: 0.1,
      eel: true,
      tailShape: 'point',
    },
  }),
  fish({
    key: 'grouper',
    name: '巨石斑',
    size: 6,
    minDepth: 110,
    maxDepth: 520,
    speed: 6.5,
    hunter: true,
    spawnWeight: 1.4,
    color: 0x5f4f36,
    belly: 0xb8a582,
    fin: 0x463a28,
    traits: ['ambush'],
    body: {
      spinyDorsal: 11,
      mouth: 1.8,
      height: 0.2,
      width: 0.15,
      tail: 0.22,
      dorsal: 0.1,
      tailShape: 'round',
      pattern: 'spots',
      patternColor: 0x3a2e1e,
    },
  }),
  fish({
    key: 'oarfish',
    name: '皇帶魚',
    size: 9,
    minDepth: 200,
    maxDepth: 1000,
    speed: 4,
    spawnWeight: 0.5,
    color: 0xc9ccd6,
    belly: 0xf2f2f6,
    fin: 0xff3d4a,
    glow: 0.3,
    body: {
      crest: 0.25,
      height: 0.05,
      width: 0.02,
      tail: 0.03,
      dorsal: 0.06,
      eel: true,
      tailShape: 'point',
      pattern: 'spots',
      patternColor: 0x6b7390,
    },
  }),
  fish({
    key: 'shark',
    name: '灰影鯊',
    size: 10,
    minDepth: 150,
    maxDepth: 650,
    speed: 17,
    hunter: true,
    spawnWeight: 1,
    color: 0x66707c,
    belly: 0xdfe3e7,
    fin: 0x535c66,
    body: { shark: true, height: 0.12, width: 0.1, tail: 0.38, dorsal: 0.2, snout: 0.1 },
  }),
  fish({
    key: 'megamouth',
    name: '巨口鯊',
    size: 14,
    minDepth: 200,
    maxDepth: 900,
    speed: 5,
    spawnWeight: 0.35,
    color: 0x3a3540,
    belly: 0xb0a8b8,
    fin: 0x2a252e,
    body: {
      shark: true,
      mouth: 2.2,
      height: 0.16,
      width: 0.14,
      tail: 0.34,
      dorsal: 0.14,
      snout: 0.02,
      eyeScale: 0.8,
    },
  }),

  // ── 午夜層與深淵 ──
  fish({
    key: 'glowfish',
    name: '螢光小魚',
    size: 0.8,
    minDepth: 300,
    maxDepth: DEEP,
    speed: 6,
    school: true,
    spawnWeight: 6,
    color: 0x1c2a44,
    belly: 0x41557a,
    fin: 0x5cffc8,
    glow: 1,
    body: { height: 0.14, width: 0.06, tail: 0.24, dorsal: 0.07, photophores: 4 },
  }),
  fish({
    key: 'tripodfish',
    name: '三腳魚',
    size: 0.9,
    minDepth: 400,
    maxDepth: DEEP,
    speed: 3,
    spawnWeight: 3,
    color: 0x5c5f70,
    belly: 0x9da0b0,
    fin: 0xa9b0d6,
    glow: 0.3,
    body: { tripod: 0.35, height: 0.1, width: 0.06, tail: 0.2, dorsal: 0.1, eyeScale: 0.5 },
  }),
  fish({
    key: 'viperfish',
    name: '蝰魚',
    size: 1.3,
    minDepth: 300,
    maxDepth: 1500,
    speed: 10,
    hunter: true,
    spawnWeight: 2.2,
    color: 0x1b2530,
    belly: 0x2e3c4c,
    fin: 0x6fe3ff,
    glow: 1,
    body: {
      fangs: 0.08,
      mouth: 1.4,
      height: 0.12,
      width: 0.06,
      tail: 0.22,
      dorsal: 0.07,
      photophores: 7,
      eyeScale: 1.3,
    },
  }),
  fish({
    key: 'grenadier',
    name: '鼠尾鱈',
    size: 1.5,
    minDepth: 300,
    maxDepth: DEEP,
    speed: 5,
    school: true,
    spawnWeight: 3,
    color: 0x6e6f7c,
    belly: 0xb6b8c6,
    fin: 0x8a8da0,
    glow: 0.2,
    body: {
      whip: 0.3,
      height: 0.14,
      width: 0.08,
      tail: 0.04,
      dorsal: 0.14,
      tailShape: 'point',
      eyeScale: 1.5,
    },
  }),
  fish({
    key: 'dragonfish',
    name: '黑巨口魚',
    size: 1.8,
    minDepth: 350,
    maxDepth: DEEP,
    speed: 9,
    hunter: true,
    spawnWeight: 2,
    color: 0x0e0e14,
    belly: 0x1c1c26,
    fin: 0xff5ab4,
    glow: 1,
    body: {
      fangs: 0.04,
      height: 0.07,
      width: 0.05,
      tail: 0.1,
      dorsal: 0.03,
      eel: true,
      barbel: true,
      photophores: 6,
    },
  }),
  fish({
    key: 'chimaera',
    name: '銀鮫',
    size: 2.2,
    minDepth: 400,
    maxDepth: DEEP,
    speed: 7,
    hunter: true,
    spawnWeight: 1.4,
    color: 0xb8bcd0,
    belly: 0xe6e8f2,
    fin: 0x8f96c8,
    glow: 0.5,
    traits: ['venom'],
    body: {
      whip: 0.35,
      fanPectoral: 0.28,
      height: 0.15,
      width: 0.09,
      tail: 0.1,
      dorsal: 0.2,
      tailShape: 'point',
      eyeScale: 1.7,
      pattern: 'stripes',
      patternColor: 0x6e7490,
    },
  }),
  fish({
    key: 'gulper',
    name: '寬咽魚',
    size: 2.6,
    minDepth: 500,
    maxDepth: DEEP,
    speed: 6,
    hunter: true,
    spawnWeight: 1.3,
    color: 0x14101a,
    belly: 0x261e30,
    fin: 0xff4d7a,
    glow: 0.8,
    traits: ['gulp'],
    body: {
      whip: 0.4,
      mouth: 3,
      height: 0.1,
      width: 0.08,
      tail: 0.05,
      dorsal: 0.02,
      eel: true,
      tailShape: 'point',
      eyeScale: 0.6,
    },
  }),
  fish({
    key: 'lanternmouth',
    name: '燈籠巨口',
    size: 7,
    minDepth: 350,
    maxDepth: DEEP,
    speed: 8,
    hunter: true,
    spawnWeight: 1.4,
    color: 0x17171f,
    belly: 0x2c2c38,
    fin: 0x55eaff,
    glow: 1,
    traits: ['lure'],
    body: { fangs: 0.06, mouth: 2, height: 0.26, width: 0.2, tail: 0.22, dorsal: 0.08, lure: true },
  }),
  fish({
    key: 'sleepershark',
    name: '小頭睡鯊',
    size: 13,
    minDepth: 550,
    maxDepth: DEEP,
    speed: 10,
    hunter: true,
    spawnWeight: 0.5,
    color: 0x2a2f36,
    belly: 0x4a5058,
    fin: 0x2a2f36,
    body: {
      shark: true,
      height: 0.13,
      width: 0.12,
      tail: 0.3,
      dorsal: 0.08,
      snout: 0.05,
      eyeScale: 0.6,
    },
  }),
  fish({
    key: 'leviathan',
    name: '深淵巨獸',
    size: 22,
    minDepth: 450,
    maxDepth: DEEP,
    speed: 18,
    hunter: true,
    spawnWeight: 0.45,
    color: 0x12161d,
    belly: 0x2a2f38,
    fin: 0xff3d5e,
    glow: 0.7,
    body: {
      fangs: 0.05,
      spinyDorsal: 14,
      mouth: 1.6,
      height: 0.12,
      width: 0.1,
      tail: 0.32,
      dorsal: 0.12,
      snout: 0.15,
      photophores: 8,
    },
  }),

  // ── 洞窟 ──
  fish({
    key: 'crystal-tetra',
    name: '水晶燈魚',
    size: 0.35,
    minDepth: 0,
    maxDepth: DEEP,
    speed: 5,
    school: true,
    spawnWeight: 6,
    habitat: 'cave',
    color: 0x8ad8ff,
    belly: 0xe0f6ff,
    fin: 0xb8f0ff,
    glow: 0.8,
    body: { height: 0.2, width: 0.05, tail: 0.22, dorsal: 0.1, photophores: 3 },
  }),
  fish({
    key: 'cavefish',
    name: '盲眼洞穴魚',
    size: 0.5,
    minDepth: 0,
    maxDepth: DEEP,
    speed: 5,
    school: true,
    spawnWeight: 7,
    habitat: 'cave',
    color: 0xf2c6c6,
    belly: 0xfff0ee,
    fin: 0xf7d8d8,
    glow: 0.2,
    body: { height: 0.16, width: 0.07, tail: 0.22, dorsal: 0.08, eyeless: true },
  }),
  fish({
    key: 'glow-eel',
    name: '洞穴電鰻',
    size: 1.3,
    minDepth: 0,
    maxDepth: DEEP,
    speed: 6,
    spawnWeight: 3,
    habitat: 'cave',
    color: 0x1a2a2a,
    belly: 0x2a3c3c,
    fin: 0x7dff9b,
    glow: 1,
    traits: ['shock'],
    body: {
      height: 0.05,
      width: 0.04,
      tail: 0.04,
      dorsal: 0.04,
      eel: true,
      tailShape: 'point',
      photophores: 8,
    },
  }),
  fish({
    key: 'cave-lurker',
    name: '洞窟伏擊者',
    size: 3,
    minDepth: 0,
    maxDepth: DEEP,
    speed: 7,
    hunter: true,
    spawnWeight: 1.2,
    habitat: 'cave',
    color: 0x2d2238,
    belly: 0x4c3b5c,
    fin: 0xff7a3d,
    glow: 0.9,
    traits: ['ambush', 'dash'],
    body: {
      fangs: 0.03,
      height: 0.08,
      width: 0.07,
      tail: 0.08,
      dorsal: 0.05,
      eel: true,
      barbel: true,
      eyeScale: 1.2,
    },
  }),
]

export function hasTrait(sp: Species, t: Trait): boolean {
  return sp.traits?.includes(t) ?? false
}
