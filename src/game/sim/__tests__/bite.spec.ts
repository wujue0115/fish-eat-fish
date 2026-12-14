import { describe, expect, it } from 'vitest'
import { biteDamage, ferocity, sizeFactor } from '../bite'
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

  it('一般的魚剛好吃得下你時，咬一口還活得下來；大白鯊大你好幾倍就是一口斃命', () => {
    expect(biteDamage(sp('barracuda'), 1.3, 1)).toBeLessThan(1)
    expect(biteDamage(sp('great-white'), 4, 1)).toBeGreaterThanOrEqual(1)
  })
})
