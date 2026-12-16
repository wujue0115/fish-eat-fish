import type { Biome } from '../sim/terrain'

type Piece =
  | 'buttons'
  | 'branch'
  | 'table'
  | 'brain'
  | 'pillar'
  | 'anemone'
  | 'fan'
  | 'barrel'
  | 'tubeSponge'
  | 'eelgrass'
  | 'seagrass'
  | 'broadGrass'
  | 'tubeWorm'
  | 'glassSponge'
  | 'gravel'
  | 'shell'
  | 'pneumatophores'
  | 'leafLitter'
  | 'mussels'
  | 'seaPen'
  | 'rockMossy'
  | 'ledge'
  | 'kelpS'
  | 'kelpM'
  | 'urchin'
type Garden = { groups: number; crown: Piece[]; skirt: Piece[]; colors: number[]; size: number }
const reef = [0xff755f, 0xffb34e, 0xe873ac, 0x84daca, 0xa789d7, 0xff975c]
const stone = [0x96b1ac, 0x72999d, 0x99bfad]
const green = [0xd5ea95, 0x7ec6a2, 0xa1daa4, 0xf2d86a]
const ivory = [0xf6d0ae, 0xbfcbed, 0xff986f, 0xffedda]
const gardens: Partial<Record<Biome, Garden>> = {
  reef: {
    groups: 5,
    crown: ['branch', 'table', 'pillar', 'fan'],
    skirt: ['brain', 'anemone', 'table', 'tubeSponge', 'buttons'],
    colors: reef,
    size: 1.38,
  },
  rocky: {
    groups: 3,
    crown: ['ledge', 'fan', 'rockMossy'],
    skirt: ['urchin', 'anemone', 'tubeSponge'],
    colors: [0xd47650, 0xe8ad61, 0xb88282],
    size: 1.49,
  },
  wreck: {
    groups: 2,
    crown: ['fan', 'tubeSponge'],
    skirt: ['barrel', 'brain', 'anemone'],
    colors: reef,
    size: 1.05,
  },
  meadow: {
    groups: 6,
    crown: ['eelgrass', 'broadGrass'],
    skirt: ['seagrass', 'eelgrass'],
    colors: green,
    size: 1.14,
  },
  kelp: {
    groups: 3,
    crown: ['kelpM', 'kelpS'],
    skirt: ['rockMossy', 'broadGrass', 'urchin', 'anemone'],
    colors: green,
    size: 0.95,
  },
  mangrove: {
    groups: 4,
    crown: ['pneumatophores'],
    skirt: ['leafLitter', 'eelgrass', 'mussels'],
    colors: green,
    size: 1.31,
  },
  sand: {
    groups: 2,
    crown: ['gravel', 'shell'],
    skirt: ['shell', 'gravel'],
    colors: ivory,
    size: 0.48,
  },
  ice: { groups: 2, crown: ['ledge'], skirt: ['gravel', 'urchin'], colors: stone, size: 1.48 },
  coldcoral: {
    groups: 4,
    crown: ['branch', 'fan'],
    skirt: ['pillar', 'tubeSponge', 'branch'],
    colors: ivory,
    size: 1.83,
  },
  sponge: {
    groups: 4,
    crown: ['glassSponge', 'barrel'],
    skirt: ['tubeSponge', 'barrel', 'glassSponge'],
    colors: [0xc1ddf6, 0xcdb0dd, 0xf3bd87],
    size: 1.65,
  },
  vents: {
    groups: 3,
    crown: ['ledge', 'tubeWorm'],
    skirt: ['tubeWorm', 'gravel'],
    colors: stone,
    size: 1.48,
  },
  seep: {
    groups: 3,
    crown: ['tubeWorm', 'mussels'],
    skirt: ['mussels', 'gravel'],
    colors: stone,
    size: 1.15,
  },
  slope: {
    groups: 2,
    crown: ['fan', 'ledge'],
    skirt: ['seaPen', 'tubeSponge'],
    colors: ivory,
    size: 1.64,
  },
  bluehole: {
    groups: 2,
    crown: ['ledge', 'fan'],
    skirt: ['barrel', 'gravel'],
    colors: ivory,
    size: 1.6,
  },
  plain: { groups: 1, crown: ['seaPen'], skirt: ['gravel'], colors: ivory, size: 0.72 },
  hadal: { groups: 1, crown: ['ledge'], skirt: ['gravel'], colors: stone, size: 1.42 },
  whalefall: { groups: 1, crown: ['mussels'], skirt: ['gravel'], colors: ivory, size: 1.06 },
}
type Place = (kind: Piece, x: number, z: number, size: number, tint: number, rot: number) => void

// Each bank has one taller crest, flanked by younger growth low on the sand.
// Vary the gaps and use related hues within a group, leaving the water above open.
export function garden(
  biome: Biome,
  center: number,
  width: number,
  r: (id: number) => number,
  place: Place,
) {
  const g = gardens[biome]
  if (!g) return
  const grassy = biome === 'meadow' || biome === 'mangrove'
  const layers = biome === 'reef' || grassy || biome === 'coldcoral' ? 2 : 1
  for (let layer = 0; layer < layers; layer++) {
    for (let j = 0; j < g.groups; j++) {
      const offset = 6000 + layer * 500 + j * 60
      const pick = (n: number) => r(offset + n)
      const x = center + ((j + 0.2 + pick(0) * 0.6) / g.groups - 0.5) * width
      const z = layer ? -9 - pick(1) * 8 : -2.3 - pick(1) * 2.2
      const size = g.size * (0.7 + pick(2) * 0.61) * (layer ? 1.72 : 1)
      const hue = Math.floor(pick(3) * g.colors.length)
      const crown = g.crown[Math.floor(pick(4) * g.crown.length)]!
      place(crown, x, z, size, g.colors[hue]!, pick(5) * 1.14 - 0.57)
      const count = layer ? 2 : biome === 'reef' || grassy ? 4 : 3
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1
        const k = 6 + i * 6
        const piece = g.skirt[Math.floor(pick(k) * g.skirt.length)]!
        const dx = side * (0.48 + 0.47 * Math.floor(i / 2) + pick(k + 1) * 0.44)
        const color = g.colors[(hue + 1 + Math.floor(pick(k + 2) * 2)) % g.colors.length]!
        place(
          piece,
          x + dx * size,
          Math.min(-1.1, z + 0.53 + pick(k + 3) * 1.58),
          size * (0.37 + pick(k + 4) * 0.43),
          color,
          side * (0.08 + pick(k + 5) * 0.72),
        )
      }
    }
  }
}

// The near apron slopes away from the swimming lane. Keep its growth low, so
// even the smallest player remains readable against the contact line.
export function apron(
  biome: Biome,
  center: number,
  width: number,
  r: (id: number) => number,
  place: Place,
) {
  const g = gardens[biome]
  if (!g) return
  const sparse = biome === 'sand' || biome === 'plain' || biome === 'hadal' || biome === 'whalefall'
  const n = sparse ? 3 : biome === 'meadow' ? 14 : 9
  for (let i = 0; i < n; i++) {
    const k = 7800 + i * 30
    const x = center + width * ((i + 0.1 + r(k) * 0.8) / n - 0.5)
    const z = 2.7 + r(k + 1) * 4.5
    const sc = (0.24 + z * 0.134) * (0.85 + r(k + 25) * 0.47)
    const count = sparse ? 3 : 4
    const hue = Math.floor(r(k + 2) * g.colors.length)
    if (biome === 'reef') {
      // Small patches of rubble anchor the polyps. Leave open sand between patches.
      const side = r(k + 3) < 0.5 ? -1 : 1
      const spread = side * sc
      place('gravel', x, z, sc * 0.85, 0xffffff, side * 0.4)
      if (r(k + 4) < 0.22) continue
      place(
        'seagrass',
        x - spread * 0.48,
        z - 0.14,
        sc * 0.55,
        green[hue % green.length]!,
        side * 0.3,
      )
      const tint = reef[hue]!
      place('anemone', x + spread * 0.18, z, sc * (0.53 + r(k + 5) * 0.3), tint, side)
      if (r(k + 6) < 0.6) place('anemone', x + spread * 0.67, z + 0.18, sc * 0.38, tint, -side)
      continue
    }
    for (let j = 0; j < count; j++) {
      const id = k + 3 + 5 * j
      const kind =
        j === 0 && biome !== 'meadow' ? 'gravel' : g.skirt[Math.floor(g.skirt.length * r(id))]!
      const px = x + (j - 1.5) * 0.64 + (r(id + 1) - 0.5) * 0.55
      place(
        kind,
        px,
        z + (r(id + 2) - 0.5) * 1.57,
        sc * (0.52 + 0.61 * r(id + 3)),
        g.colors[(hue + (j % 2)) % g.colors.length]!,
        r(id + 4) - 0.5,
      )
    }
  }
}
