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
}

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
  color: number
  belly: number
  fin: number
  /** 鰭與發光器的發光強度 0..1。 */
  glow: number
  body: BodyShape
}

export const PLAYER_SPECIES = 0

export const SPECIES: readonly Species[] = [
  {
    key: 'player',
    name: '你',
    size: 1,
    minDepth: 0,
    maxDepth: 2000,
    speed: 8,
    school: false,
    hunter: true,
    spawnWeight: 0,
    color: 0xff7a2f,
    belly: 0xffe0b0,
    fin: 0xff4d1a,
    glow: 0,
    body: { height: 0.2, width: 0.12, tail: 0.28, dorsal: 0.12 },
  },
  {
    key: 'sardine',
    name: '銀鱗魚',
    size: 0.45,
    minDepth: 0,
    maxDepth: 160,
    speed: 7,
    school: true,
    hunter: false,
    spawnWeight: 10,
    color: 0x5f8fb4,
    belly: 0xeef6fb,
    fin: 0x9fc4dc,
    glow: 0,
    body: { height: 0.1, width: 0.055, tail: 0.22, dorsal: 0.06 },
  },
  {
    key: 'damsel',
    name: '條紋雀鯛',
    size: 0.7,
    minDepth: 0,
    maxDepth: 110,
    speed: 5,
    school: true,
    hunter: false,
    spawnWeight: 6,
    color: 0xf2c933,
    belly: 0xfff3c2,
    fin: 0x2a2f6e,
    glow: 0,
    body: { height: 0.24, width: 0.07, tail: 0.25, dorsal: 0.14 },
  },
  {
    key: 'jack',
    name: '藍背鰺',
    size: 1.4,
    minDepth: 0,
    maxDepth: 260,
    speed: 9,
    school: true,
    hunter: false,
    spawnWeight: 5,
    color: 0x2d5c8c,
    belly: 0xdfe9f0,
    fin: 0xf0c040,
    glow: 0,
    body: { height: 0.15, width: 0.07, tail: 0.3, dorsal: 0.08 },
  },
  {
    key: 'snapper',
    name: '紅鯛',
    size: 2.2,
    minDepth: 30,
    maxDepth: 320,
    speed: 7.5,
    school: false,
    hunter: true,
    spawnWeight: 3,
    color: 0xc4413a,
    belly: 0xf6c9b8,
    fin: 0xe0604a,
    glow: 0,
    body: { height: 0.2, width: 0.08, tail: 0.26, dorsal: 0.12 },
  },
  {
    key: 'barracuda',
    name: '梭鱗魚',
    size: 3.5,
    minDepth: 50,
    maxDepth: 380,
    speed: 13,
    school: false,
    hunter: true,
    spawnWeight: 2,
    color: 0x7e8f9c,
    belly: 0xe5ebef,
    fin: 0x55606a,
    glow: 0,
    body: { height: 0.08, width: 0.06, tail: 0.22, dorsal: 0.05, snout: 0.2 },
  },
  {
    key: 'grouper',
    name: '巨石斑',
    size: 6,
    minDepth: 110,
    maxDepth: 520,
    speed: 6.5,
    school: false,
    hunter: true,
    spawnWeight: 1.6,
    color: 0x5f4f36,
    belly: 0xb8a582,
    fin: 0x463a28,
    glow: 0,
    body: { height: 0.2, width: 0.15, tail: 0.22, dorsal: 0.1 },
  },
  {
    key: 'twilight-lantern',
    name: '暮光燈魚',
    size: 1.2,
    minDepth: 110,
    maxDepth: 460,
    speed: 7,
    school: true,
    hunter: false,
    spawnWeight: 6,
    color: 0x2b3a5a,
    belly: 0x8fa3c4,
    fin: 0x7fd8ff,
    glow: 0.6,
    body: { height: 0.12, width: 0.06, tail: 0.24, dorsal: 0.06, photophores: 5 },
  },
  {
    key: 'shark',
    name: '灰影鯊',
    size: 10,
    minDepth: 150,
    maxDepth: 650,
    speed: 14,
    school: false,
    hunter: true,
    spawnWeight: 1,
    color: 0x66707c,
    belly: 0xdfe3e7,
    fin: 0x535c66,
    glow: 0,
    body: { height: 0.12, width: 0.1, tail: 0.38, dorsal: 0.2, snout: 0.1 },
  },
  {
    key: 'glowfish',
    name: '螢光小魚',
    size: 0.8,
    minDepth: 300,
    maxDepth: 2000,
    speed: 6,
    school: true,
    hunter: false,
    spawnWeight: 7,
    color: 0x1c2a44,
    belly: 0x41557a,
    fin: 0x5cffc8,
    glow: 1,
    body: { height: 0.14, width: 0.06, tail: 0.24, dorsal: 0.07, photophores: 4 },
  },
  {
    key: 'lanternmouth',
    name: '燈籠巨口',
    size: 7,
    minDepth: 350,
    maxDepth: 2000,
    speed: 8,
    school: false,
    hunter: true,
    spawnWeight: 1.6,
    color: 0x17171f,
    belly: 0x2c2c38,
    fin: 0x55eaff,
    glow: 1,
    body: { height: 0.26, width: 0.2, tail: 0.22, dorsal: 0.08, lure: true },
  },
  {
    key: 'leviathan',
    name: '深淵巨獸',
    size: 22,
    minDepth: 450,
    maxDepth: 2000,
    speed: 12,
    school: false,
    hunter: true,
    spawnWeight: 0.45,
    color: 0x12161d,
    belly: 0x2a2f38,
    fin: 0xff3d5e,
    glow: 0.7,
    body: { height: 0.12, width: 0.1, tail: 0.32, dorsal: 0.12, snout: 0.15, photophores: 8 },
  },
]
