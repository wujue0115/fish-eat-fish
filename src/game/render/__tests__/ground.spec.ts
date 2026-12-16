import { expect, it } from 'vitest'
import { buildSpeciesGeometry } from '../fishGeometry'
import { SPECIES } from '../../sim/species'
import { whaleLanding, WHALE_SIZE } from '../../sim/placement'
import { setMapSeed, waterSpan } from '../../sim/terrain'

it('藍鯨翻肚後頭尾、背鰭都在斜坡外，且身體觸底', () => {
  const g = buildSpeciesGeometry(SPECIES.find((s) => s.key === 'blue-whale')!)
  const p = g.getAttribute('position')
  const span: [number, number] = [0, 0]
  setMapSeed(0)
  const seen = new Set<number>()
  for (let x = 1000; x < 80000 && seen.size < 3; x += 15) {
    const l = waterSpan(x - 10, -0.1, span)[0]
    const r = waterSpan(x + 10, -0.1, span)[0]
    if (l > -350 || r > -350) continue
    const slope = (r - l) / 20
    if (Math.abs(slope) > 0.05 && Math.abs(slope) < 0.85) continue
    const dir = Math.abs(slope) < 0.05 ? 0 : Math.sign(slope)
    if (seen.has(dir)) continue
    const fit = whaleLanding(x)
    if (!fit) continue
    seen.add(dir)
    const { angle, bottom } = fit
    const c = Math.cos(angle),
      s = Math.sin(angle)
    let gap = Infinity
    for (let i = 0; i < p.count; i++) {
      const u = p.getZ(i) * WHALE_SIZE,
        h = p.getY(i) * WHALE_SIZE
      const floor = waterSpan(x + u * c + h * s, -0.1, span)[0]
      gap = Math.min(gap, bottom + u * s - h * c - floor)
    }
    expect(Math.abs(angle - Math.atan(slope))).toBeLessThan(0.2)
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(0.65)
  }
  expect(seen.size).toBe(3)
  g.dispose()
})
