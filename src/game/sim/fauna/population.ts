import { BASE } from './kit'
import type { Def } from './types'

// 體長與深度是遊戲選用的估計生成範圍，不代表完整的野外紀錄。
// 分群只共用棲地。用學名建立穩定識別碼，近親提供模型骨架和游動方式。
type Entry = [
  scientific: string,
  name: string,
  model: string,
  length: Def['len'],
  depth: Def['depth'],
  color: number,
  heightPercent: number,
  habit: string,
  overrides?: Partial<
    Pick<Def, 'bottom' | 'hunter' | 'traits' | 'school' | 'glow' | 'active' | 'w' | 'speed'>
  > & { shape?: Partial<Def['body']> },
]
function tint(c: number, target: number, fraction: number) {
  let result = 0
  for (const shift of [0, 8, 16]) {
    const channel = (c >> shift) & 255
    result |= Math.round(channel + (target - channel) * fraction) << shift
  }
  return result
}
export function population(
  home: string,
  biomes: NonNullable<Def['biomes']>,
  entries: Entry[],
): Def[] {
  return entries.map(([scientific, name, model, len, depth, color, height, habit, options]) => {
    const ref = BASE.get(model)
    if (!ref) throw Error(model)
    const { shape, ...traits } = options ?? {}
    const cave = biomes.every((b) =>
      [
        'icecave',
        'seacave',
        'cave',
        'undersea',
        'crystal',
        'glowcave',
        'cavern',
        'lavatube',
        'wreckhold',
      ].includes(b),
    )
    const luminosity = ((color >> 16) + ((color >> 8) & 255) + (color & 255)) / 3
    const tone = luminosity < 70 ? '深色' : luminosity > 170 ? '淺色' : '中等明度的'
    return {
      key: scientific.toLowerCase().replace(' ', '-'),
      name,
      group: ref.group,
      len,
      depth,
      biomes,
      color,
      belly: tint(color, 246, 0.44),
      fin: tint(color, 16, 0.24),
      body: { ...ref.body, height: height / 100, ...shape },
      speed: ref.speed,
      school: ref.school,
      hunter: ref.hunter,
      bottom: ref.bottom,
      traits: ref.traits,
      glow: ref.glow,
      habitat: cave ? 'cave' : undefined,
      w: cave ? 3 : len[1] >= 4 ? 0.46 : 1.15,
      look:
        scientific +
        '。' +
        tone +
        '體表，' +
        (height < 12
          ? '輪廓低而修長。'
          : height < 21
            ? '身形略呈紡錘狀。'
            : '輪廓較高，側面飽滿。'),
      habit: habit + '。',
      home: home + '。',
      ...traits,
    }
  })
}
