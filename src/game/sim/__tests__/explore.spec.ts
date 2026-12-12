import { describe, expect, it } from 'vitest'
import { cellKey, depthRow, EXPLORE_CELL, revealAround } from '../../explore'
import { column, hasRoof, inBlueHole, seabedY, setMapSeed } from '../terrain'

/** 找一個洞頂離海床夠厚、洞道在海床下面夠深的洞窟欄位。 */
function deepCave(): number {
  for (let x = 600; x < 60000; x += 7) {
    const c = column(x)
    if (hasRoof(c) && c.seabed - c.ceil > 30 && c.ceil - c.floor > 4 && !c.isle) return x
  }
  throw new Error('找不到洞窟')
}

describe('探索地圖', () => {
  setMapSeed(0)

  it('在洞頂上面游過，看不到底下的洞窟', () => {
    const x = deepCave()
    const c = column(x)
    const seen = new Set<number>()
    revealAround(x, seabedY(x) + 3, 60, seen)
    const col = Math.floor(x / EXPLORE_CELL)
    const caveRow = depthRow((c.floor + c.ceil) / 2)
    expect(seen.has(cellKey(col, depthRow(seabedY(x) + 3)))).toBe(true)
    expect(seen.has(cellKey(col, caveRow))).toBe(false)
  })

  it('游進洞窟裡才看得到洞窟', () => {
    const x = deepCave()
    const c = column(x)
    const seen = new Set<number>()
    const y = (c.floor + c.ceil) / 2
    revealAround(x, y, 60, seen)
    const col = Math.floor(x / EXPLORE_CELL)
    expect(seen.has(cellKey(col, depthRow(y)))).toBe(true)
    // 洞頂上方的開放海域（隔著厚厚的岩層）看不到
    expect(seen.has(cellKey(col, depthRow(seabedY(x) + 5)))).toBe(false)
  })

  it('藍洞只看得到視野半徑內的那一段', () => {
    let x = 0
    for (let t = 800; t < 60000 && !x; t += 2) if (inBlueHole(t) && seabedY(t) < -150) x = t
    expect(x).toBeGreaterThan(0)
    const seen = new Set<number>()
    revealAround(x, -5, 40, seen)
    const col = Math.floor(x / EXPLORE_CELL)
    expect(seen.has(cellKey(col, 0))).toBe(true)
    expect(seen.has(cellKey(col, depthRow(seabedY(x) + 2)))).toBe(false)
  })
})
