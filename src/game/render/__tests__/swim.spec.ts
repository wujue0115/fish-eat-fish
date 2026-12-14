import { expect, it } from 'vitest'
import { SPECIES } from '../../sim/species'
import { buildSpeciesGeometry } from '../fishGeometry'
import { deformOf } from '../kinds'
it('企鵝及海豹在身體到鰭尖有連續的動畫權重', () => {
  for (const sp of SPECIES.filter(
    (s) => s.body.kind === 'penguin' || (s.body.kind === 'seal' && !s.body.variant),
  )) {
    const g = buildSpeciesGeometry(sp),
      a = g.getAttribute('aLimb')
    expect(new Set(a.array).size, sp.key).toBeGreaterThan(5)
    expect(g.getAttribute('normal').array.every(Number.isFinite)).toBe(true)
    g.dispose()
  }
})
it('皇帶魚的背鰭、蛇鰻的全身波動、章魚的腕足使用不同動畫', () => {
  for (const [key, mode] of [
    ['oarfish', 'oar'],
    ['sea-krait', 'serpentine'],
    ['moray', 'serpentine'],
    ['octopus', 'octopus'],
  ]) {
    expect(deformOf(SPECIES.find((s) => s.key === key)!)).toBe(mode)
  }
})
