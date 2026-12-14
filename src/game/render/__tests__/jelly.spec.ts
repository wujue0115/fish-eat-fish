import { it, expect } from 'vitest'
import { SPECIES } from '../../sim/species'
import { buildSpeciesGeometry } from '../fishGeometry'
import { deformOf } from '../kinds'
it('水母保留透光傘體和較實的口腕或櫛板', () => {
  for (const sp of SPECIES.filter((s) => s.body.kind === 'jelly')) {
    const g = buildSpeciesGeometry(sp),
      c = g.getAttribute('color')
    expect(c.itemSize, sp.key).toBe(4)
    let low = 1,
      high = 0
    for (let i = 0; i < c.count; i++) {
      low = Math.min(low, c.getW(i))
      high = Math.max(high, c.getW(i))
    }
    expect(low, sp.key).toBeGreaterThan(0.45)
    expect(low, sp.key).toBeLessThan(0.7)
    expect(high, sp.key).toBeGreaterThan(0.9)
    g.dispose()
  }
})
it('水母收傘、仙后水母反向搏動，櫛水母不收傘', () => {
  const mode = (key: string) => deformOf(SPECIES.find((s) => s.key === key)!)
  expect(mode('moon-jelly')).toBe('jelly')
  expect(mode('upside-down-jelly')).toBe('inverted')
  expect(mode('comb-jelly')).toBe('drift')
})
