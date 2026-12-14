import { expect, it } from 'vitest'
import { growthCapAt } from '../threat'
import { biomeAt, seabedY, setMapSeed } from '../terrain'

it('長多大看生態域：淺海一公尺出頭，越外洋、越深越大，不看離出生點多遠', () => {
  setMapSeed(0)
  const caps = new Map<string, number[]>()
  for (let x = -40000; x <= 40000; x += 125) {
    if (Math.abs(x) < 1500) continue
    const floor = -seabedY(x)
    const b = biomeAt(x)
    const cap = growthCapAt(x, Math.max(0, floor - 3)) / 2
    if (!caps.has(b)) caps.set(b, [])
    caps.get(b)!.push(cap)
  }
  const median = (b: string) => {
    const v = [...(caps.get(b) ?? [])].sort((a, c) => a - c)
    return v[Math.floor(v.length / 2)] ?? NaN
  }
  for (const b of ['rocky', 'kelp', 'sand', 'meadow', 'mangrove'])
    if (caps.has(b)) expect(median(b), b).toBeLessThanOrEqual(1.11)
  expect(median('slope')).toBeGreaterThan(3)
  expect(median('plain')).toBeGreaterThan(7)
  expect(median('hadal')).toBeGreaterThan(median('plain'))
  // 同一個生態域，近的和遠的一樣大（交界處會和隔壁取平均，看中位數）
  const at = (x0: number, x1: number) => {
    const v: number[] = []
    for (let x = x0; x <= x1; x += 125)
      if (biomeAt(x) === 'rocky') v.push(growthCapAt(x, Math.max(0, -seabedY(x) - 3)) / 2)
    v.sort((a, c) => a - c)
    return v[Math.floor(v.length / 2)]!
  }
  expect(at(1500, 8000)).toBeCloseTo(at(20000, 40000), 1)
})
