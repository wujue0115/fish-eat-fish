import { expect, it } from 'vitest'
import { growthCapAt } from '../threat'
import { seabedY, setMapSeed } from '../terrain'

it('淺海大陸棚再遠也只長到一公尺出頭，過了陸棚邊緣才放開', () => {
  setMapSeed(0)
  let shelf = 0
  let deep = 0
  for (let x = -20000; x <= 20000; x += 250) {
    const floor = -seabedY(x)
    const cap = growthCapAt(x, Math.max(0, floor - 3)) / 2
    if (floor < 150) {
      shelf++
      expect(cap, `x=${x}`).toBeLessThanOrEqual(1.11)
    } else if (floor > 400 && Math.abs(x) > 2000) {
      deep++
      expect(cap, `x=${x}`).toBeGreaterThan(3)
    }
  }
  expect(shelf).toBeGreaterThan(10)
  expect(deep).toBeGreaterThan(10)
})
