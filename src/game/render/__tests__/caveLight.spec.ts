import { describe, it, expect } from 'vitest'
import { traceOpening, openingLight } from '../caveLight'
import { column, hasRoof, setMapSeed } from '../../sim/terrain'

describe('洞口採光', () => {
  it('兩側入口都能照入，岩壁與岩島會擋光', () => {
    for (const dir of [1, -1]) {
      const open = (x: number): [number, number] => [-32, Math.abs(x) >= 9 ? 0 : -10]
      expect(traceOpening(0, -20, dir * 16, open)?.x).toBe(dir * 9)
      expect(
        traceOpening(0, -20, dir * 16, (x) => (Math.abs(x) === 4 ? [-12, -8] : open(x))),
      ).toBeNull()
      expect(
        traceOpening(0, -20, dir * 16, (x) => (Math.abs(x) === 4 ? [-28, -24] : open(x))),
      ).toBeNull()
    }
  })
  it('無法照到深水或密閉通道', () => {
    expect(openingLight(0, -200)).toBeNull()
    expect(traceOpening(0, -30, 15, () => [-50, -6])).toBeNull()
  })
  it('固定地圖能找到有透光的真實洞口', () => {
    setMapSeed(0)
    let lit = false
    for (let x = -30000; x < 30000 && !lit; x += 2) {
      const c = column(x)
      if (hasRoof(c) && c.ceil > -80 && c.ceil - c.floor > 3) lit = !!openingLight(x, c.ceil - 2)
    }
    expect(lit).toBe(true)
  })
})
