import { describe, expect, it } from 'vitest'
import { applyUpgrades, nextCost, pearlsForScore, UPGRADE_BY_ID, UPGRADES } from '../../shop'
import { baseMods } from '../forms'

describe('商店', () => {
  it('永久升級照等級疊上去，沒買就不變', () => {
    expect(applyUpgrades(baseMods(), {})).toEqual(baseMods())
    const m = applyUpgrades(baseMods(), { forage: 3, regen: 2, stamina: 1, armor: 3 })
    expect(m.pickup).toBeCloseTo(1.3)
    expect(m.regen).toBeCloseTo(1.2)
    expect(m.drain).toBeCloseTo(0.94)
    expect(m.armor).toBeCloseTo(0.95 ** 3)
  })

  it('每一級越來越貴，滿級就不能再買', () => {
    for (const u of UPGRADES) {
      for (let i = 1; i < u.costs.length; i++) expect(u.costs[i]!).toBeGreaterThan(u.costs[i - 1]!)
      expect(nextCost(u, u.costs.length)).toBeNull()
    }
    expect(nextCost(UPGRADE_BY_ID.get('regen')!, 0)).toBe(60)
  })

  it('分數換珍珠：每 40 分一顆', () => {
    expect(pearlsForScore(0)).toBe(0)
    expect(pearlsForScore(39)).toBe(0)
    expect(pearlsForScore(1234)).toBe(30)
  })
})
