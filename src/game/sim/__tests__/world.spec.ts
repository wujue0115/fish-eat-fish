import { describe, expect, it } from 'vitest'
import { SpatialHash } from '../spatialHash'
import { SPECIES } from '../species'
import { column, floorY, hasRoof, SPAWN_POINT, waterSpan } from '../terrain'
import { growSize, sonarRange, touchesBody, World } from '../world'

const sardine = SPECIES.findIndex((s) => s.key === 'sardine')
const shark = SPECIES.findIndex((s) => s.key === 'shark')

/** 不自動補魚的空世界，方便控制場景。 */
function emptyWorld(): World {
  return new World(42, { targetPopulation: 0 })
}

describe('SpatialHash', () => {
  it('只回傳半徑內的項目', () => {
    const grid = new SpatialHash<{ x: number; y: number }>(10)
    const a = { x: 0, y: 0 }
    const b = { x: 9, y: 0 }
    const c = { x: 30, y: -5 }
    for (const p of [a, b, c]) grid.insert(p)
    expect(grid.query(0, 0, 10, [])).toEqual(expect.arrayContaining([a, b]))
    expect(grid.query(0, 0, 10, [])).not.toContain(c)
    expect(grid.query(-30, -30, 5, [])).toHaveLength(0)
  })
})

describe('World', () => {
  it('玩家吃掉面前比自己小的魚會變大並得分', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 0
    const prey = w.spawnFish(sardine, p.x + 0.5, p.y, 0.45)
    prey.vx = prey.vy = 0
    const events = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(events.some((e) => e.type === 'eat' && e.preyId === prey.id)).toBe(true)
    expect(w.getFish(prey.id)).toBeUndefined()
    expect(p.size).toBeCloseTo(growSize(1, 0.45))
    expect(w.players.get('p1')!.score).toBeGreaterThan(0)
  })

  it('吃不下比自己大的魚', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    const big = w.spawnFish(sardine, p.x + 0.3, p.y, 0.95)
    w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(w.getFish(big.id)).toBeDefined()
  })

  it('大型掠食者會追上並吃掉玩家', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -300 })
    p.y = Math.max(-300, floorY(p.x) + 20)
    p.shield = 0
    w.spawnFish(shark, p.x - 25, p.y, 10, 1)
    let died = false
    for (let i = 0; i < 600 && !died; i++) {
      died = w.step(1 / 60).some((e) => e.type === 'playerDied' && e.playerId === 'p1')
    }
    expect(died).toBe(true)
    expect(w.playerFish('p1')).toBeUndefined()
  })

  it('剛出生有保護，不會被吃', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    w.spawnFish(shark, p.x - 3, p.y, 10, 1)
    for (let i = 0; i < 60; i++) w.step(1 / 60)
    expect(w.playerFish('p1')).toBeDefined()
  })

  it('會在玩家附近維持魚群數量，並移除遠處的魚', () => {
    const w = new World(7, { targetPopulation: 80 })
    w.addPlayer('p1')
    const far = w.spawnFish(sardine, SPAWN_POINT.x + 800, -10)
    w.step(1 / 60)
    expect(w.fish.length).toBeGreaterThanOrEqual(60)
    expect(w.getFish(far.id)).toBeUndefined()
  })

  it('魚不會穿過海床或跳出海面', () => {
    const w = new World(3, { targetPopulation: 110 })
    w.addPlayer('p1')
    for (let i = 0; i < 300; i++) w.step(1 / 60)
    for (const f of w.fish) {
      expect(f.y).toBeLessThanOrEqual(0)
      expect(f.y).toBeGreaterThanOrEqual(floorY(f.x) - 1e-6)
    }
  })

  it('沒有左右邊界：玩家可以一直往同一個方向游', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 1e9
    for (let i = 0; i < 60 * 600; i++)
      w.step(1 / 60, new Map([['p1', { x: -1, y: 0, boost: false }]]))
    expect(p.x).toBeLessThan(-4000)
  })

  it('魚在洞窟裡不會穿進岩層，大魚擠不進窄洞', () => {
    let x = 500
    while (!hasRoof(column(x))) x += 5
    // 走到洞窟中段
    x += 60
    const c = { ...column(x) }
    expect(hasRoof(c)).toBe(true)
    const w = emptyWorld()
    const mid = (c.floor + c.ceil) / 2
    const small = w.spawnFish(sardine, x, mid, 0.45, 1)
    const big = w.spawnFish(shark, x - 200, c.seabed + 15, 10, 1)
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60)
      const span = waterSpan(small.x, small.y, [0, 0])
      expect(small.y).toBeGreaterThanOrEqual(span[0] - 1e-6)
      expect(small.y).toBeLessThanOrEqual(span[1] + 1e-6)
    }
    // 大魚始終在洞頂岩層上方的開放海域（不在岩頂下方）
    const bs = column(big.x)
    expect(!hasRoof(bs) || big.y > bs.ceil).toBe(true)
  })

  it('玩家往上衝夠快會躍出水面，再落回水裡；慢慢游只會停在水面下', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 1e9
    p.y = -6
    let maxY = -Infinity
    let splashes = 0
    for (let i = 0; i < 120; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 1, boost: true }]]))
      splashes += ev.filter((e) => e.type === 'splash').length
      maxY = Math.max(maxY, p.y)
    }
    expect(maxY).toBeGreaterThan(1)
    expect(splashes).toBeGreaterThanOrEqual(2)

    const w2 = new World(1, { targetPopulation: 0 })
    const r = w2.addPlayer('p3')
    r.y = -0.4
    for (let i = 0; i < 60; i++) w2.step(1 / 60, new Map([['p3', { x: 0, y: 0.15, boost: false }]]))
    expect(r.y).toBeLessThanOrEqual(0)
  })

  it('開局之後，新生成的魚不會出現在雷達範圍（也就是畫面）裡', () => {
    const w = new World(5)
    const p = w.addPlayer('p1')
    p.shield = 1e9
    w.step(1 / 60)
    const known = new Set(w.fish.map((f) => f.id))
    let spawned = 0
    for (let i = 0; i < 60 * 40; i++) {
      w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: true }]]))
      for (const f of w.fish) {
        if (known.has(f.id)) continue
        known.add(f.id)
        spawned++
        expect(Math.hypot(f.x - p.x, f.y - p.y)).toBeGreaterThan(sonarRange(p.size))
      }
    }
    expect(spawned).toBeGreaterThan(50)
  })
  it('碰撞照各魚種的身形：細長的鰻和高身的魚，碰得到的範圍不同', () => {
    const w = emptyWorld()
    const sunfish = SPECIES.findIndex((s) => s.key === 'sunfish')
    const moray = SPECIES.findIndex((s) => s.key === 'moray')
    const tall = w.spawnFish(sunfish, 0, -20, 4, 1)
    const thin = w.spawnFish(moray, 100, -20, 4, 1)
    // 身體正上方體長 0.3 倍處：高身的魚碰得到，細長的鰻碰不到
    expect(touchesBody(tall, 0, -20 + 4 * 0.3, 0.05)).toBe(true)
    expect(touchesBody(thin, 100, -20 + 4 * 0.3, 0.05)).toBe(false)
    // 正中央都碰得到；身體前後很遠都碰不到
    expect(touchesBody(thin, 100, -20, 0.05)).toBe(true)
    expect(touchesBody(tall, 4, -20, 0.05)).toBe(false)
  })

  it('嘴巴還沒碰到獵物就不會吃掉牠', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -20 })
    p.size = 2
    p.shield = 1e9
    // 獵物在玩家前方，頭尾之間隔了一個身長，不應該被吃
    const prey = w.spawnFish(sardine, p.x + 2 + 2, p.y, 0.6, 1)
    prey.vx = 0
    w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(w.getFish(prey.id)).toBeDefined()
    // 游過去碰到了才吃得到
    let eaten = false
    for (let i = 0; i < 120 && !eaten; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      eaten = ev.some((e) => e.type === 'eat')
    }
    expect(eaten).toBe(true)
  })
})
