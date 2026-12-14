import { expect, it } from 'vitest'
import { Trawl, trawlLane, NET_Y } from '../trawl'
import { World } from '../world'
import { setMapSeed } from '../terrain'

function lane() {
  setMapSeed(0)
  for (let x = 3500; x < 80000; x += 50) if (trawlLane(x, 1)) return x
  throw Error('沒有外海')
}
it('拖網兩側不可穿越，網口能進出，左右航向相同', () => {
  for (const dir of [-1, 1]) {
    const f = new World(1).addPlayer('p')
    const n = new Trawl(0, dir)
    f.x = f.px = -11 * dir
    f.py = -8
    f.y = -10
    n.constrain(f)
    expect(n.inside(f)).toBe(false)
    f.px = dir
    f.x = -dir
    f.y = f.py = NET_Y
    n.constrain(f)
    expect(n.inside(f)).toBe(true)
    f.px = -dir
    f.x = dir
    n.constrain(f)
    expect(n.inside(f)).toBe(false)
  }
})
it('網內吃到的魚計入分數與成長', () => {
  const x = lane(),
    w = new World(1, { targetPopulation: 0, targetItems: 0 })
  const f = w.addPlayer('p')
  f.size = 4
  f.x = x - 8
  f.y = NET_Y
  const n = (w.trawl = new Trawl(x, 1))
  n.stock(w, () => 0.5)
  const prey = w.fish.find((o) => n.catchIds.has(o.id))!
  prey.x = f.x
  prey.y = f.y
  const events = w.step(1 / 60)
  expect(events.some((e) => e.type === 'eat' && e.preyId === prey.id && e.playerId === 'p')).toBe(
    true,
  )
  expect(f.size).toBeGreaterThan(4)
  expect(w.players.get('p')!.score).toBeGreaterThan(0)
})
