import { describe, expect, it } from 'vitest'
import { MobileFrames } from '../../mobileFrames'

describe('mobile frame pacing', () => {
  it.each([60, 90, 120, 144])('paces a %i Hz display', (hz) => {
    const budget = new MobileFrames()
    let frames = 0
    for (let i = 0; i < hz * 5; i++) if (budget.due((i * 1000) / hz, true, false)) frames++
    expect(frames).toBe(300)
  })
  it('resumes immediately after idle and pause', () => {
    const budget = new MobileFrames()
    expect(budget.due(0, false, false)).toBe(true)
    expect(budget.due(17, false, false)).toBe(false)
    expect(budget.due(33, true, true)).toBe(true)
    expect(budget.due(67, true, true)).toBe(false)
    expect(budget.due(68, true, false)).toBe(true)
  })
  it('bounds resolution changes and recovers gradually', () => {
    const budget = new MobileFrames()
    for (let t = 0; t <= 10000; t += 25) if (budget.due(t, true, false)) budget.sample(t)
    expect(budget.pixelRatio).toBe(0.875)
    for (let i = 1; i <= 1260; i++) {
      const t = 10000 + (i * 1000) / 60
      if (budget.due(t, true, false)) budget.sample(t)
    }
    expect(budget.pixelRatio).toBe(1)
  })
})
