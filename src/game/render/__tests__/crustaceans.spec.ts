import { expect, it } from 'vitest'
import { SPECIES } from '../../sim/species'
import { buildSpeciesGeometry } from '../fishGeometry'
import { LIMB } from '../geoParts'

it('甲殼類圖鑑與遊戲模型有完整的頂點資料', () => {
  const species = SPECIES.filter((s) => s.group === 'crustacean')
  expect(species.length).toBeGreaterThanOrEqual(52)
  for (const sp of species) {
    const g = buildSpeciesGeometry(sp)
    const count = g.getAttribute('position').count
    expect(count).toBeGreaterThan(0)
    for (const name of ['position', 'normal', 'color', 'aLimb', 'aGlow', 'aOutline']) {
      const attr = g.getAttribute(name)
      expect(attr.count).toBe(count)
      expect(attr.array.every(Number.isFinite)).toBe(true)
    }
    g.dispose()
  }
})

it('螃蟹與蝦類的步足分成兩組交替移動', () => {
  for (const key of ['king-crab', 'fiddler-crab', 'american-lobster', 'cleaner-shrimp']) {
    const g = buildSpeciesGeometry(SPECIES.find((s) => s.key === key)!)
    const roles = new Set(g.getAttribute('aLimb').array)
    expect(roles.has(LIMB.stepA) && roles.has(LIMB.stepB)).toBe(true)
    g.dispose()
  }
})
it('海螢保留殼瓣間的發光部位', () => {
  const g = buildSpeciesGeometry(SPECIES.find((s) => s.key === 'sea-firefly')!)
  expect(g.getAttribute('aGlow').array.some((x) => x > 1)).toBe(true)
  g.dispose()
})
