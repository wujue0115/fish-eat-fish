import { expect, it } from 'vitest'
import { coverLevel, inKelp, kelpBank, screened } from '../kelp'
import { SPECIES } from '../species'
import { World, wouldEat } from '../world'

function setup() {
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  const p = w.addPlayer('p')
  for (let cell = 0; cell < 2000; cell++) {
    const s = kelpBank(cell)[0]
    if (!s) continue
    p.x = s.x
    p.y = s.bottom + s.height * s.scale * 0.5
    p.size = 1
    p.shield = p.vx = p.vy = 0
    return { w, p, s }
  }
  throw Error('No kelp')
}

it('巨藻前排遮蔽範圍受植株高度和魚體大小限制', () => {
  const { p, s } = setup()
  expect(inKelp(p.x, p.y, 1)).toBe(true)
  expect(inKelp(p.x, s.bottom + 1 + s.height * s.scale, 1)).toBe(false)
  expect(inKelp(p.x, s.bottom - 2, 1)).toBe(false)
  expect(inKelp(p.x, p.y, 6)).toBe(false)
})

it('追兵跟丟藏身的玩家，但仍可近身捕食', () => {
  const { w, p } = setup()
  const hunter = w.spawnFish(
    SPECIES.findIndex((s) => s.key === 'great-white'),
    p.x - 7,
    p.y,
    3,
    1,
  )
  hunter.stalkId = hunter.targetId = p.id
  hunter.thinkTimer = 0
  w.step(1 / 60)
  expect(coverLevel(p)).toBe(2)
  expect(hunter.targetId).toBe(-1)
  expect(hunter.stalkId).toBe(-1)
  expect(screened(hunter, p, 1)).toBe(false)
  expect(wouldEat(hunter, p)).toBe(true)
})

it('伏擊讓小魚靠近，游動降低遮蔽，衝刺與發光會暴露位置', () => {
  const { w, p } = setup()
  const prey = w.spawnFish(
    SPECIES.findIndex((s) => s.key === 'sardine'),
    p.x + 1,
    p.y,
    0.25,
    1,
  )
  prey.thinkTimer = 0
  w.step(1 / 60)
  expect(prey.fleeing).toBe(false)
  expect(screened(prey, p, 1)).toBe(true)
  p.vx = 2
  expect(coverLevel(p)).toBe(1)
  expect(screened(prey, p, 1)).toBe(false)
  expect(screened(prey, p, 5)).toBe(true)
  p.boosting = true
  expect(screened(prey, p, 5)).toBe(false)
  p.boosting = false
  p.glowTime = 1
  expect(screened(prey, p, 5)).toBe(false)
})
