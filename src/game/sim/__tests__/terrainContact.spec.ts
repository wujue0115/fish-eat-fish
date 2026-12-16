import { geoOutcropsIn, outcropSdf } from '../geo'
import { SPECIES } from '../species'
import { bodySpan } from '../terrainContact'
import { expect, it } from 'vitest'
import { hull } from '../contact'
import { column, seabedY, setMapSeed, waterSpan, wrecksIn, wreckX } from '../terrain'
import { World } from '../world'

function approach(x: number, y: number, dir: number, size: number) {
  const world = new World(3, { targetPopulation: 0, targetItems: 0 })
  const f = world.addPlayer('p')
  f.size = size
  f.shield = 999
  f.x = f.px = x - dir * size * 1.8
  f.y = f.py = y
  f.vx = dir
  const input = new Map([['p', { x: dir, y: 0, boost: true }]])
  const water: [number, number] = [0, 0]
  let clearance = Infinity
  for (let i = 0; i < 90; i++) {
    world.step(1 / 30, input)
    const { points } = hull(f)
    for (let j = 0; j < points.length; j += 3) {
      const px = f.x + points[j]! + dir * points[j + 2]!
      const py = f.y + points[j + 1]!
      const [lo, hi] = waterSpan(px, py, water)
      clearance = Math.min(clearance, py - lo, hi - py)
    }
  }
  expect(clearance).toBeGreaterThanOrEqual(-0.01)
  expect((x - f.x) * dir).toBeLessThan(size)
  expect((x - f.x) * dir).toBeGreaterThan(size * 0.35)
}

it('衝刺靠近海溝陡壁時魚頭留在水中', () => {
  setMapSeed(0)
  approach(15220, seabedY(15220), 1, 5.71)
})

it.each([-1, 1])('從方向 %i 接近沉船外壁時整個魚身停在船外', (dir) => {
  setMapSeed(0)
  const w = wrecksIn(-80000, 80000).find(
    (w) => (w.bowRight ? 1 : -1) === dir && w.kind === 'freighter',
  )!
  const x = wreckX(w, w.stern * 0.45)
  approach(x, column(x).seabed, dir, 5.65)
})

it('衝刺時不能穿進凸岩的側面', () => {
  setMapSeed(0)
  const o = geoOutcropsIn(300, 30000).find((o) => o.kind === 'pinnacle' && o.top - o.base > 16)!
  const y = (o.base + o.top) / 2
  let x = o.x0
  while (x < o.x && outcropSdf(o, x, y) > 0) x += 0.02
  approach(x, y, 1, 5.71)
})

it('所有水生物種在不同朝向都能檢出穿入斜壁的輪廓', () => {
  setMapSeed(0)
  const w = new World(3, { targetPopulation: 0, targetItems: 0 })
  const span: [number, number] = [0, 0]
  const x = 15220
  const y = seabedY(x)
  for (const [id, sp] of SPECIES.entries()) {
    if (sp.habitat === 'air') continue
    const f = w.spawnFish(id, x, y, 4, 1)
    for (const yaw of [0, Math.PI]) {
      for (const pitch of [-0.45, 0, 0.45]) {
        f.pose = { yaw, pitch, mvx: 0, mvy: 0 }
        const h = hull(f)
        bodySpan(f, x - h.right + 0.4, y, 1, span)
        expect(span[0] > y || span[1] < y, sp.key).toBe(true)
        bodySpan(f, x - h.right - 2, y, 1, span)
        expect(span[0] <= y && span[1] >= y, sp.key).toBe(true)
      }
    }
  }
})
