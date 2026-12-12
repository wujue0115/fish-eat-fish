import { it } from 'vitest'
import { SPECIES } from '../species'
const WARM = ['reef', 'mangrove', 'wreck', 'sargassum']
it('list', () => {
  const rows = SPECIES.filter(
    (s) =>
      s.biomes &&
      s.minDepth < 150 &&
      s.habitat !== 'cave' &&
      !s.biomes.some((b) => WARM.includes(b) || b === 'kelp' || b === 'ice'),
  )
  process.stderr.write(
    '\nN ' +
      rows.length +
      '\n' +
      rows.map((s) => `${s.key}|${s.name}|${s.biomes!.join(',')}`).join('\n'),
  )
})
