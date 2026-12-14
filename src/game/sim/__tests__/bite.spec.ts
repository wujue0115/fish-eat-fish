import { describe, expect, it } from 'vitest'
import { BITE_MAX, biteDamage, ferocity, sizeFactor } from '../bite'
import { SPECIES } from '../species'

const sp = (k: string) => SPECIES.find((s) => s.key === k)!

describe('被咬一口扣多少血', () => {
  it('鯊魚比一般的魚兇', () => {
    expect(ferocity(sp('great-white'))).toBeGreaterThan(ferocity(sp('barracuda')))
  })

  it('比你大越多，一口越重，但有上下限', () => {
    expect(sizeFactor(2, 1)).toBeGreaterThan(sizeFactor(1.25, 1))
    expect(sizeFactor(1, 1)).toBe(0.75)
    expect(sizeFactor(100, 1)).toBe(1.75)
  })

  it('滿血時被咬一口絕對不會死，但一口扣很多；大白鯊兩口要命', () => {
    const small = biteDamage(sp('barracuda'), 1.3, 1)
    const shark = biteDamage(sp('great-white'), 4, 1)
    expect(small).toBeGreaterThanOrEqual(0.15)
    expect(small).toBeLessThan(shark)
    expect(shark).toBeGreaterThanOrEqual(0.8)
    expect(shark).toBeLessThanOrEqual(BITE_MAX)
    expect(shark).toBeLessThan(1)
    expect(shark * 2).toBeGreaterThanOrEqual(1)
  })
})
