import { expect, it } from 'vitest'
import {
  bonusSize,
  nutrientSize,
  huntFactor,
  lengthDisplay,
  growSize,
  habitatFactor,
} from '../growth'

it('各級獵物與最低收益均降為原本的八成', () => {
  const gains = [0, 0.02, 0.06, 0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.5]
  gains.forEach((cm, i) => expect((growSize(6, (6 * i) / 10) - 6) * 50).toBeCloseTo(cm * 0.8, 7))
  expect((growSize(6, 0.001) - 6) * 50).toBeCloseTo(0.0024, 7)
})
it('超過門檻平滑衰減，換海域不會完全停止成長', () => {
  ;[1, 1.25, 1.5, 2, 3, 4, 10].forEach((r, i) =>
    expect(habitatFactor(r, 1)).toBeCloseTo([1, 0.9, 0.75, 0.55, 0.35, 0.3, 0.3][i]!),
  )
})
it('幼魚到巨魚吃同比例獵物沒有中期斷崖', () => {
  let last = 0
  for (let s = 0.2; s <= 30; s += 0.1) {
    const delta = growSize(s, s * 0.4) - s
    expect(delta + 1e-10).toBeGreaterThanOrEqual(last)
    expect(growSize(s, 0.001)).toBeGreaterThan(s)
    last = delta
  }
})

it('公分進度與體長同時跨級', () => {
  expect(lengthDisplay(0.999999)).toMatchObject({ value: '99', unit: 'cm', percent: 99.9 })
  expect(lengthDisplay(1)).toMatchObject({ value: '1.00', unit: 'm', percent: 0 })
  expect(lengthDisplay(2.30057)).toMatchObject({ value: '2.30', percent: 5.7 })
})

it('首吃、首訪及營養團依體長縮放', () => {
  expect(bonusSize(0.2, 0.5) * 50).toBeCloseTo(0.04)
  expect(bonusSize(4, 0.5) * 50).toBeCloseTo(0.4)
  expect(bonusSize(4, 1) * 50).toBeCloseTo(0.8)
  expect(nutrientSize(2) * 50).toBeCloseTo(0.16)
  expect(nutrientSize(10) * 50).toBeCloseTo(0.4)
})
it('連吃第六隻封頂，稀有倍率優先於掠食者', () => {
  expect(huntFactor(false, false, 1)).toBe(1)
  expect(huntFactor(false, false, 6)).toBe(1.5)
  expect(huntFactor(false, false, 10)).toBe(1.5)
  expect(huntFactor(true, false, 0)).toBe(1.5)
  expect(huntFactor(true, true, 0)).toBe(2)
})
