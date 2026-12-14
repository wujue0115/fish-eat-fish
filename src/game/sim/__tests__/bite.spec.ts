import { describe, expect, it } from 'vitest'
import { BITE_MAX, BITE_MIN, biteDamage, bodyFactor, ferocity, sizeFactor } from '../bite'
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

  it('一口扣固定的一大口血：一般的魚三十點上下', () => {
    const small = biteDamage(sp('barracuda'), 1.3, 1)
    expect(small).toBeGreaterThanOrEqual(BITE_MIN)
    expect(small).toBeLessThan(40)
  })

  it('大型掠食者看體型，越大咬越重', () => {
    const shark4 = biteDamage(sp('great-white'), 4, 1)
    const shark10 = biteDamage(sp('great-white'), 10, 1)
    expect(shark4).toBeGreaterThan(100)
    expect(shark10).toBeGreaterThan(shark4 * 1.3)
    expect(shark10).toBeLessThanOrEqual(BITE_MAX)
    expect(bodyFactor(1)).toBe(1)
    expect(bodyFactor(8)).toBe(2)
  })
})
