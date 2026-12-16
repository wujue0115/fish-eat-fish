import { describe, expect, it } from 'vitest'
import { SpatialHash } from '../spatialHash'
import { SPECIES } from '../species'
import { column, floorY, hasRoof, inBlueHole, seabedY, SPAWN_POINT, waterSpan } from '../terrain'
import { snoutReach } from '../bodyShape'
import { DAY_LENGTH } from '../daylight'
import {
  habitatAllows,
  giveGuard,
  GUARD_TIME,
  growSize,
  leapHeight,
  mouthTouches,
  PLAYER_START_SIZE,
  playerSpeed,
  screenHalfWidth,
  senseRange,
  sonarRange,
  spawnRange,
  touchesBody,
  World,
  wouldEat,
  STARE_TIME,
} from '../world'

const sardine = SPECIES.findIndex((s) => s.key === 'sardine')
const shark = SPECIES.findIndex((s) => s.key === 'great-white')
const key = (k: string) => SPECIES.findIndex((s) => s.key === k)

/** 不自動補魚的空世界，方便控制場景。 */
function emptyWorld(): World {
  return new World(42, { targetPopulation: 0, targetItems: 0 })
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
    const prey = w.spawnFish(sardine, p.x + 0.15, p.y, 0.1)
    prey.vx = prey.vy = 0
    const events = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(events.some((e) => e.type === 'eat' && e.preyId === prey.id)).toBe(true)
    expect(w.getFish(prey.id)).toBeUndefined()
    expect(p.size).toBeCloseTo(growSize(PLAYER_START_SIZE, 0.1))
    expect(w.players.get('p1')!.score).toBeGreaterThan(0)
  })

  it('2.30 m 回到淺海，吃掉 50 cm 的魚仍能累積下一公分的進度', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 0
    p.size = 4.601
    const prey = w.spawnFish(sardine, p.x + snoutReach(SPECIES[p.species]!) * p.size, p.y, 1)
    prey.vx = prey.vy = 0
    const events = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(events.some((e) => e.type === 'eat' && e.preyId === prey.id)).toBe(true)
    // 起始進度為 5%，這一口原本增加 2～3 個百分點。
    const gain = (p.size - 4.601) * 50 * 100
    expect(gain).toBeGreaterThan(1.6)
    expect(gain).toBeLessThan(2.4)
  })

  it('連吃魚群加成在第六隻封頂，間隔超過三秒重算', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 0
    const bite = () => {
      const before = p.size
      const prey = w.spawnFish(sardine, p.x + snoutReach(SPECIES[p.species]!) * before, p.y, 0.1)
      prey.vx = prey.vy = 0
      const events = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      expect(events.some((e) => e.type === 'eat' && e.preyId === prey.id)).toBe(true)
      return (p.size - before) / ((growSize(before, 0.1) - before) * p.mods!.growth)
    }
    for (const factor of [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.5]) expect(bite()).toBeCloseTo(factor)
    w.time += 3.1
    expect(bite()).toBeCloseTo(1)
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
    p.size = 0.6
    // 餓著的掠食者
    const hunter = w.spawnFish(shark, p.x - 25, p.y, 10, 1)
    hunter.restTime = 0
    let approachSpeed = 0
    let attackSpeed = 0
    let died = false
    for (let i = 0; i < 600 && !died; i++) {
      died = w.step(1 / 60).some((e) => e.type === 'playerDied' && e.playerId === 'p1')
      if (hunter.targetId === p.id) {
        const speed = Math.hypot(hunter.dx, hunter.dy)
        if (!approachSpeed) approachSpeed = speed
        attackSpeed = Math.max(attackSpeed, speed)
      }
    }
    expect(approachSpeed).toBeGreaterThan(0)
    expect(attackSpeed).toBeGreaterThan(approachSpeed * 1.5)
    expect(died).toBe(true)
    expect(w.playerFish('p1')).toBeUndefined()
  })

  it('被沒那麼兇的魚咬到會扣一大口血、被甩開，不會馬上被吃掉；血扣光了才被吃掉', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -300 })
    p.y = Math.max(-300, floorY(p.x) + 20)
    p.shield = 0
    p.size = 0.6
    const hunter = w.spawnFish(key('barracuda'), p.x - 6, p.y, 1.1, 1)
    hunter.restTime = 0
    let firstBite: { alive: boolean; hp: number; shield: number } | undefined
    let died = false
    for (let i = 0; i < 1200 && !died; i++) {
      const ev = w.step(1 / 60)
      if (
        !firstBite &&
        ev.some((e) => e.type === 'hurt' && e.kind === 'bite' && e.playerId === 'p1')
      ) {
        firstBite = { alive: p.alive, hp: p.hp, shield: p.shield }
        // 下一口就要命
        p.hp = 0.05
      }
      died = ev.some((e) => e.type === 'playerDied' && e.playerId === 'p1')
    }
    expect(firstBite?.alive).toBe(true)
    expect(firstBite?.hp).toBeLessThan(1)
    expect(firstBite?.shield).toBeGreaterThan(0)
    expect(died).toBe(true)
  })

  it('細長的大型掠食者要真的用嘴碰到才吃得到', () => {
    // 30 公尺長的管水母、5 公尺長的鯙：獵物在吻端上方離頭兩公尺，看起來沒碰到
    for (const [k, size] of [
      ['siphonophore', 30],
      ['moray', 5],
      ['great-white', 5],
    ] as const) {
      const w = emptyWorld()
      const a = w.spawnFish(key(k), 0, -300, size, 1)
      a.vx = 1
      a.vy = 0
      const prey = w.spawnFish(sardine, 0, -300, 0.3, 1)
      prey.x = a.x + snoutReach(SPECIES[a.species]!) * size
      prey.y = a.y + 2.2
      expect([k, mouthTouches(a, prey)]).toEqual([k, false])
      // 正對著嘴就咬得到
      prey.y = a.y
      expect([k, mouthTouches(a, prey)]).toEqual([k, true])
    }
  })

  it('路過的獵食魚群順嘴碰到玩家不會一口吃掉', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.shield = 0
    p.size = 0.15
    // 一隻沒在追任何東西的倒牙魣，嘴巴正好碰到玩家
    const fish = w.spawnFish(key('chevron-barracuda'), p.x, p.y, 0.6, 1)
    fish.vx = 3
    fish.vy = 0
    fish.x = p.x - snoutReach(SPECIES[fish.species]!) * 0.6
    fish.targetId = -1
    fish.restTime = 0
    expect(wouldEat(fish, p)).toBe(true)
    expect(mouthTouches(fish, p)).toBe(true)
    const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(ev.some((e) => e.type === 'playerDied')).toBe(false)
  })

  it('躲在海底的玩家還是會被撲下來的掠食者吃掉', () => {
    let deaths = 0
    for (const x0 of [0, 400, 900, -500]) {
      const w = emptyWorld()
      const p = w.addPlayer('p1', { x: x0, y: -300 })
      p.y = waterSpan(p.x, -300, [0, 0])[0] + 0.4
      p.shield = 0
      p.size = 0.6
      const hunter = w.spawnFish(shark, p.x - 25, p.y + 12, 10, 1)
      hunter.restTime = 0
      for (let i = 0; i < 900; i++) {
        // 玩家不動，一直趴在海底
        const me = w.playerFish('p1')
        if (!me) break
        me.vx = me.vy = 0
        if (w.step(1 / 60).some((e) => e.type === 'playerDied')) {
          deaths++
          break
        }
      }
    }
    expect(deaths).toBeGreaterThan(0)
  })

  it('餓著的大魚會在雷達範圍內遠遠盯上玩家，慢慢游過去，靠近才加速', () => {
    const w = emptyWorld()
    // 整段追逐路徑都要在大白鯊能活動的深水區。
    const far = sonarRange(3) * 0.95
    const x = 9100
    for (let d = 0; d <= far; d += 5) {
      expect(floorY(x - d)).toBeLessThan(-50)
      expect(habitatAllows(SPECIES[shark]!, x - d, -30)).toBe(true)
    }
    const p = w.addPlayer('p1', { x, y: -30 })
    p.shield = 0
    // 大一點的玩家雷達看得比較遠，鯊魚在雷達內、但還在牠自己的視野外
    p.size = 3
    const hunter = w.spawnFish(shark, p.x - far, p.y, 9, 1)
    expect(far).toBeGreaterThan(senseRange(SPECIES[shark]!, hunter.size))
    hunter.restTime = 0
    const hold = (f: typeof p) => {
      f.x = f.px
      f.y = f.py
      f.vx = f.vy = 0
    }
    // 先把鯊魚定在原地：遲早會注意到雷達範圍內的玩家
    let noticed = false
    for (let i = 0; i < 60 * 120 && !noticed; i++) {
      w.step(1 / 60)
      hold(p)
      hold(hunter)
      noticed = hunter.stalkId === p.id
    }
    expect(noticed).toBe(true)
    // 放開之後朝玩家游過去：遠處慢，靠近了才加速
    let farSpeed = 0
    let nearSpeed = 0
    let towards = true
    for (let i = 0; i < 60 * 30 && !nearSpeed; i++) {
      w.step(1 / 60)
      hold(p)
      const d = Math.hypot(p.x - hunter.x, p.y - hunter.y)
      if (hunter.stalkId !== p.id) continue
      if (d > screenHalfWidth(p.size) * 1.6) {
        farSpeed ||= Math.hypot(hunter.dx, hunter.dy)
        towards &&= hunter.dx > 0
      } else if (hunter.targetId === p.id) nearSpeed = Math.hypot(hunter.dx, hunter.dy)
    }
    expect(farSpeed).toBeGreaterThan(0)
    expect(towards).toBe(true)
    expect(nearSpeed).toBeGreaterThan(farSpeed)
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

  it('魚不會穿過海床，跳出水面的魚和海鳥也不會飛得太高', () => {
    const w = new World(3, { targetPopulation: 110 })
    w.addPlayer('p1')
    for (let i = 0; i < 300; i++) {
      w.step(1 / 60)
      for (const f of w.fish) {
        expect(f.y).toBeGreaterThanOrEqual(floorY(f.x) - 1e-6)
        // 海鳥最高飛到 30 m；躍出水面的魚往上衝的速度有限，跳不了多高
        const ceiling = SPECIES[f.species]!.habitat === 'air' ? 30 : 25
        expect(f.y).toBeLessThanOrEqual(ceiling)
      }
    }
  })

  it('沒有左右邊界：玩家可以一直往同一個方向游', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 1e9
    p.size = 0.6
    for (let i = 0; i < 60 * 600; i++)
      w.step(1 / 60, new Map([['p1', { x: -1, y: 0, boost: false }]]))
    expect(p.x).toBeLessThan(-1500)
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

  it('玩家衝刺往上會躍出水面，再落回水裡；不衝刺只會停在水面下', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 1e9
    p.size = 0.6
    p.y = -6
    let maxY = -Infinity
    let splashes = 0
    for (let i = 0; i < 240; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 1, boost: true }]]))
      splashes += ev.filter((e) => e.type === 'splash').length
      maxY = Math.max(maxY, p.y)
    }
    expect(maxY).toBeGreaterThan(1)
    expect(splashes).toBeGreaterThanOrEqual(2)

    const w2 = new World(1, { targetPopulation: 0 })
    const r = w2.addPlayer('p3')
    r.y = -0.4
    // 全速往上游但不衝刺：停在水面下，不會在水面上一直彈跳
    let out = 0
    for (let i = 0; i < 120; i++) {
      out += w2
        .step(1 / 60, new Map([['p3', { x: 0, y: 1, boost: false }]]))
        .filter((e) => e.type === 'splash').length
    }
    expect(out).toBe(0)
    expect(r.y).toBeLessThanOrEqual(0)
  })

  it('落回水裡後會順著慣性往下鑽一段，而不是馬上被拉回水面', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1')
    p.shield = 1e9
    // 整體放慢後小魚衝刺的體力撐不了六公尺，從近一點的地方往上衝
    p.y = -3
    let entered = false
    let minAfter = Infinity
    for (let i = 0; i < 240; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 1, boost: true }]]))
      const back = ev.some((e) => e.type === 'splash' && p.vy <= 0)
      if (back) entered = true
      if (entered) minAfter = Math.min(minAfter, p.y)
    }
    expect(entered).toBe(true)
    // 一直按著往上，落水後仍會先往下沉超過一個身長
    expect(minAfter).toBeLessThan(-0.2 - p.size * 0.15 - p.size)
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
        expect(Math.hypot(f.x - p.x, f.y - p.y)).toBeGreaterThan(spawnRange(p.size))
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

  it('還沒碰到獵物就不會吃掉牠', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 2
    p.shield = 1e9
    // 獵物在玩家前方，頭尾之間隔了一個身長，不應該被吃
    const prey = w.spawnFish(sardine, p.x + 2 + 2, p.y, 0.6, 1)
    prey.vx = 0
    w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(w.getFish(prey.id)).toBeDefined()
    // 衝刺過去碰到了才吃得到
    let eaten = false
    for (let i = 0; i < 120 && !eaten; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: true }]]))
      eaten = ev.some((e) => e.type === 'eat')
    }
    expect(eaten).toBe(true)
  })

  it('河豚被大魚逼近會膨脹，膨脹後咬下去會被刺傷扣血', () => {
    const w = emptyWorld()
    const puffer = SPECIES.findIndex((s) => s.key === 'puffer')
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 3
    p.shield = 0
    const pf = w.spawnFish(puffer, p.x + 6, p.y, 0.8, 1)
    pf.vx = 0
    // 慢慢游過去：河豚來得及鼓起來
    const events: string[] = []
    let hurt = false
    for (let i = 0; i < 240 && !hurt; i++) {
      for (const ev of w.step(1 / 60, new Map([['p1', { x: 0.5, y: 0, boost: false }]]))) {
        events.push(ev.type)
        if (ev.type === 'hurt' && ev.kind === 'spike') hurt = true
      }
    }
    expect(events).toContain('puff')
    expect(hurt).toBe(true)
    expect(w.getFish(pf.id)).toBeDefined()
    expect(p.hp).toBeLessThan(1)
  })

  it('河豚鼓完一次要休息一陣子：天敵一直在旁邊也會消下去，這時候吃得掉', () => {
    const w = emptyWorld()
    const puffer = SPECIES.findIndex((s) => s.key === 'puffer')
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 3
    p.shield = 1e9
    p.hp = 1
    const pf = w.spawnFish(puffer, p.x + 2.5, p.y, 0.8, 1)
    // 玩家一直待在河豚旁邊（不咬牠）
    let puffs = 0
    let maxPuff = 0
    let deflated = false
    for (let i = 0; i < 60 * 8; i++) {
      p.x = p.px = 2000
      p.y = p.py = -20
      pf.x = pf.px = 2002.5
      pf.y = pf.py = -20
      for (const ev of w.step(1 / 60)) if (ev.type === 'puff') puffs++
      maxPuff = Math.max(maxPuff, pf.puff)
      if (maxPuff > 0.9 && pf.puff < 0.05) deflated = true
    }
    expect(maxPuff).toBeGreaterThan(0.9)
    // 撐了幾秒就消下去，休息時間內沒有再鼓
    expect(deflated).toBe(true)
    expect(puffs).toBe(1)
    expect(pf.puff).toBeLessThan(0.05)
    expect(pf.puffRest).toBeGreaterThan(0)
    // 消下去的時候咬得掉
    let eaten = false
    for (let i = 0; i < 120 && !eaten; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      eaten = ev.some((e) => e.type === 'eat' && e.preyId === pf.id)
    }
    expect(eaten).toBe(true)
  })

  it('吃下有毒的魚會中毒變慢；大上三倍以上就沒事', () => {
    const w = emptyWorld()
    const lionfish = SPECIES.findIndex((s) => s.key === 'lionfish')
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 1.2
    p.shield = 0
    const lf = w.spawnFish(lionfish, p.x + 0.9, p.y, 0.9, 1)
    lf.vx = 0
    let poisoned = false
    for (let i = 0; i < 120 && !poisoned; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      poisoned = ev.some((e) => e.type === 'hurt' && e.kind === 'venom')
    }
    expect(poisoned).toBe(true)
    expect(p.poison).toBeGreaterThan(0)

    const w2 = emptyWorld()
    const big = w2.addPlayer('p1', { x: 2000, y: -20 })
    big.size = 4
    big.shield = 0
    const lf2 = w2.spawnFish(lionfish, big.x + 2.5, big.y, 0.9, 1)
    lf2.vx = 0
    let ate = false
    for (let i = 0; i < 120 && !ate; i++) {
      const ev = w2.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      ate = ev.some((e) => e.type === 'eat')
    }
    expect(ate).toBe(true)
    expect(big.poison).toBe(0)
  })

  it('電鰩被大魚靠近會放電，讓對方麻痺', () => {
    const w = emptyWorld()
    const eel = SPECIES.findIndex((s) => s.key === 'electric-ray')
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 3
    p.shield = 0
    w.spawnFish(eel, p.x + 5, p.y, 1.3, 1)
    let shocked = false
    for (let i = 0; i < 120 && !shocked; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      shocked = ev.some((e) => e.type === 'shock')
    }
    expect(shocked).toBe(true)
    expect(p.stun).toBeGreaterThan(0)
  })

  it('身體任何部位碰到就能吃，不一定要用嘴', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 2
    p.shield = 1e9
    p.vx = 1
    // 獵物貼在玩家的尾巴後面
    const prey = w.spawnFish(sardine, p.x - 0.9, p.y, 0.5, 1)
    prey.vx = 0
    const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(ev.some((e) => e.type === 'eat')).toBe(true)
    expect(w.getFish(prey.id)).toBeUndefined()
  })

  it('會跳的魚靠近水面時會自己躍出海面', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -60 })
    p.shield = 1e9
    // 玩家大一點，魚群範圍才涵蓋得到遠處的測試對象
    p.size = 3
    const ff = w.spawnFish(key('flyingfish'), p.x + 20, -1.5, 0.45, 1)
    let maxY = -Infinity
    for (let i = 0; i < 1800; i++) {
      w.step(1 / 60)
      if (!ff.alive) break
      maxY = Math.max(maxY, ff.y)
    }
    expect(maxY).toBeGreaterThan(0.5)
  })

  it('夠大的玩家衝出水面可以吃掉天上的海鳥', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -4 })
    p.size = 3
    p.shield = 1e9
    const gull = w.spawnFish(key('gull'), p.x + 0.5, 3, 0.6, 1)
    let ate = false
    for (let i = 0; i < 120 && !ate; i++) {
      gull.x = p.x + 0.5
      gull.y = 3
      gull.vx = gull.vy = 0
      const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 1, boost: true }]]))
      ate = ev.some((e) => e.type === 'eat' && e.preySpecies === key('gull'))
    }
    expect(ate).toBe(true)
  })

  it('海鳥會俯衝下來抓水面附近的小魚，之後再飛回天上', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -80 })
    p.shield = 1e9
    // 玩家大一點，魚群範圍才涵蓋得到遠處的測試對象
    p.size = 3
    const bird = w.spawnFish(key('gannet'), p.x, 10, 1.1, 1)
    bird.restTime = 0
    const fish = w.spawnFish(sardine, p.x + 4, -1.5, 0.3, 1)
    let ate = false
    for (let i = 0; i < 900 && !ate; i++) {
      const ev = w.step(1 / 60)
      ate = ev.some((e) => e.type === 'eat' && e.preyId === fish.id)
    }
    expect(ate).toBe(true)
    for (let i = 0; i < 900; i++) w.step(1 / 60)
    expect(bird.y).toBeGreaterThan(0)
  })

  it('咬盲鰻會被黏液噎住麻痺，盲鰻趁機溜走', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 2
    p.shield = 0
    const hf = w.spawnFish(key('hagfish'), p.x + 1.6, p.y, 0.8, 1)
    hf.vx = 0
    let slimed = false
    for (let i = 0; i < 120 && !slimed; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      slimed = ev.some((e) => e.type === 'hurt' && e.kind === 'slime')
    }
    expect(slimed).toBe(true)
    expect(p.stun).toBeGreaterThan(0)
    expect(w.getFish(hf.id)).toBeDefined()
  })

  it('鯨鯊是濾食性的，碰到玩家也不會吃掉', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 2
    p.shield = 0
    w.spawnFish(key('whaleshark'), p.x + 6, p.y, 16, -1)
    let died = false
    for (let i = 0; i < 240 && !died; i++) {
      died = w.step(1 / 60).some((e) => e.type === 'playerDied')
    }
    expect(died).toBe(false)
  })

  it('生成的生物體型落在牠的體長範圍裡，而且大小不一', () => {
    const w = new World(7)
    w.addPlayer('p1')
    w.step(1 / 60)
    const sizes = new Map<number, number[]>()
    for (const f of w.fish) {
      if (f.playerId !== null) continue
      const sp = SPECIES[f.species]!
      expect(f.size).toBeGreaterThanOrEqual(sp.minSize - 1e-9)
      expect(f.size).toBeLessThanOrEqual(sp.maxSize + 1e-9)
      sizes.set(f.species, [...(sizes.get(f.species) ?? []), f.size])
    }
    const varied = [...sizes.values()].some((l) => new Set(l).size > 1)
    expect(varied).toBe(true)
  })

  it('底棲的螃蟹會回到海床上', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: SPAWN_POINT.x, y: -5 })
    p.shield = 1e9
    // 玩家大一點，魚群範圍才涵蓋得到遠處的測試對象
    p.size = 3
    const x = SPAWN_POINT.x + 30
    const floor = floorY(x)
    const crab = w.spawnFish(key('swimming-crab'), x, floor + 6, 0.5, 1)
    for (let i = 0; i < 600; i++) w.step(1 / 60)
    expect(crab.y - floorY(crab.x)).toBeLessThan(1.5)
  })

  it('咬到軟絲時牠會噴墨逃走，不會被吃掉', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 1.5
    p.shield = 0
    const squid = w.spawnFish(key('reef-squid'), p.x + 0.6, p.y, 0.6, 1)
    squid.vx = 0
    let inked = false
    for (let i = 0; i < 10 && !inked; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
      inked = ev.some((e) => e.type === 'ink')
    }
    expect(inked).toBe(true)
    expect(squid.alive).toBe(true)
  })

  it('咬到螳螂蝦會被一拳打傷扣血', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 1
    p.shield = 0
    const mantis = w.spawnFish(key('mantis-shrimp'), p.x + 0.5, p.y, 0.4, 1)
    mantis.vx = 0
    const ev = w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(ev.some((e) => e.type === 'hurt' && e.kind === 'punch')).toBe(true)
    expect(mantis.alive).toBe(true)
    expect(p.hp).toBeLessThan(1)
  })

  it('夜行性的生物晚上才醒著，會洄游的晚上浮到表層', () => {
    const w = emptyWorld()
    const reefShark = SPECIES[key('whitetip-reef')]!
    const lantern = SPECIES[key('lanternfish')]!
    // 開局是早上
    expect(w.light).toBeGreaterThan(0.9)
    expect(w.awake(reefShark)).toBe(false)
    expect(w.depthRange(lantern)[0]).toBe(lantern.minDepth)
    // 走到半夜
    w.time = DAY_LENGTH * 0.7
    expect(w.light).toBeLessThan(0.1)
    expect(w.awake(reefShark)).toBe(true)
    expect(w.depthRange(lantern)[0]).toBe(0)
  })

  it('撞到休息中的紅魚尾巴會扣血並彈開，短時間不重複扣血', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 0
    p.vx = p.vy = 0
    // 大白鯊的歪尾上葉位於身體中心後方 0.68、上方 0.14 個體長。
    const shark = w.spawnFish(key('great-white'), p.x + 3.4, p.y - 0.7, 5, 1)
    shark.vx = 0.01
    shark.restTime = 100
    const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(ev.some((e) => e.type === 'playerDied')).toBe(false)
    expect(p.alive).toBe(true)
    expect(p.hp).toBeCloseTo(0.8)
    expect(ev.some((e) => e.type === 'hurt' && e.kind === 'bump')).toBe(true)
    w.step(1 / 60)
    expect(p.hp).toBeCloseTo(0.8)
    // 鯊魚在右邊：玩家被輕輕往左推開
    expect(p.vx).toBeLessThan(0)
  })

  it.each([0, 30])('只有捕獵中的掠食者會咬嘴邊的玩家，休息秒數 %i', (rest) => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 0
    p.vx = p.vy = 0
    // 鯊魚頭朝右，嘴巴正對著玩家
    const reach = snoutReach(SPECIES[key('great-white')]!) * 5
    const shark = w.spawnFish(key('great-white'), p.x - reach - 0.3, p.y, 5, 1)
    shark.restTime = rest
    shark.vx = 3
    let bitten = false
    // 要先盯上、追一下（BITE_NOTICE）才會咬
    for (let i = 0; i < 120 && !bitten; i++) {
      const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
      bitten = ev.some((e) => (e.type === 'hurt' && e.kind === 'bite') || e.type === 'playerDied')
    }
    // 被咬之前可能先被身體撞到扣了一點血，這一口就可能要命：只看有沒有咬
    expect(bitten).toBe(rest === 0)
    const attackedWhileResting = rest > 0 && (shark.targetId === p.id || !p.alive)
    expect(attackedWhileResting).toBe(false)
  })

  it('大魚突然出現在嘴邊，也要先盯著一陣子才會衝刺、咬下去', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 0
    const reach = snoutReach(SPECIES[key('great-white')]!) * 5
    const shark = w.spawnFish(key('great-white'), p.x - reach - 0.3, p.y, 5, 1)
    shark.restTime = 0
    shark.vx = 3
    const still = new Map([['p1', { x: 0, y: 0, boost: false }]])
    let dashed = false
    let diedAt = -1
    for (let i = 0; i < 60 * 5 && diedAt < 0; i++) {
      if (w.step(1 / 60, still).some((e) => e.type === 'playerDied')) diedAt = i / 60
      if (i / 60 < STARE_TIME - 0.2) dashed ||= shark.dash > 0
    }
    // 盯著的這段時間不衝刺、不咬；盯完才咬
    expect(dashed).toBe(false)
    expect(diedAt).toBeGreaterThan(STARE_TIME - 0.2)
  })

  it('碰到有毒又吞不下的生物會被螫，扣血加中毒', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.size = 0.5
    p.shield = 0
    p.vx = p.vy = 0
    const jelly = w.spawnFish(key('box-jelly'), p.x + 0.3, p.y, 1, 1)
    jelly.vx = jelly.vy = 0
    w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(p.hp).toBeLessThan(1)
    expect(p.poison).toBeGreaterThan(0)
  })

  it('血量扣光就死掉；沒在衝刺時會慢慢回血，衝刺時不會', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -20 })
    p.shield = 0
    p.hp = 0.5
    for (let i = 0; i < 60; i++) w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: true }]]))
    expect(p.hp).toBeCloseTo(0.5)
    for (let i = 0; i < 60; i++) w.step(1 / 60, new Map([['p1', { x: 1, y: 0, boost: false }]]))
    expect(p.hp).toBeGreaterThan(0.5)

    p.hp = 0.1
    p.hurtTimer = 0
    const jelly = w.spawnFish(key('box-jelly'), p.x + 0.3, p.y, 1, 1)
    jelly.vx = jelly.vy = 0
    p.vx = p.vy = 0
    const ev = w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]]))
    expect(ev.some((e) => e.type === 'playerDied' && e.killerSpecies === jelly.species)).toBe(true)
    expect(p.alive).toBe(false)
  })

  it('離岸越遠海越深，最深處超過兩千公尺', () => {
    let deepest = 0
    for (let x = 0; x < 40000; x += 25) deepest = Math.max(deepest, -seabedY(x))
    expect(deepest).toBeGreaterThan(2000)
  })

  it('洞窟會上下蜿蜒，不是一條直線', () => {
    let found = false
    for (let x = -30000; x < 30000 && !found; x += 4) {
      const c = column(x)
      if (!hasRoof(c)) continue
      // 沿著這個洞往前走，量洞頂起伏的範圍
      let lo = Infinity
      let hi = -Infinity
      let n = 0
      let cx = x
      for (; n < 400; n++, cx += 2) {
        const d = column(cx)
        if (!hasRoof(d)) break
        lo = Math.min(lo, d.ceil)
        hi = Math.max(hi, d.ceil)
      }
      x = cx
      if (n > 150 && hi - lo > 25) found = true
    }
    expect(found).toBe(true)
  })
})

describe('道具', () => {
  it('只在雷達外生成，數量很少', () => {
    const w = new World(7, { targetPopulation: 0 })
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    for (let i = 0; i < 60; i++) w.step(1 / 10)
    expect(w.items.length).toBeGreaterThan(0)
    expect(w.items.length).toBeLessThanOrEqual(6)
    const me = w.playerFish('p1')!
    for (const it of w.items)
      expect(Math.abs(it.x - me.x)).toBeGreaterThan(spawnRange(me.size) * 0.95)
    expect(p).toBeDefined()
  })

  it('碰到就撿起來生效：幼魚按體長獲得營養團加成', () => {
    const w = emptyWorld()
    w.addPlayer('p1', { x: 2000, y: -30 })
    const me = w.playerFish('p1')!
    me.stamina = 0.1
    const before = me.size
    w.items.push({ id: 1, kind: 'nutrient', x: me.x, y: me.y, alive: true })
    const events = w.step(1 / 60)
    expect(events.some((e) => e.type === 'item' && e.kind === 'nutrient')).toBe(true)
    expect(w.items).toHaveLength(0)
    // 不是一口氣回滿，而是之後一段時間持續回
    expect(me.stamina).toBeLessThan(0.2)
    expect(me.vigor).toBeGreaterThan(11)
    expect(me.size).toBeGreaterThan(before)
    expect((me.size - before) * 50).toBeCloseTo(0.016, 6)
  })

  it('撿到氧氣泡，氧氣立刻補滿', () => {
    const w = emptyWorld()
    w.addPlayer('p1', { x: 2000, y: -30 })
    const me = w.playerFish('p1')!
    me.oxygen = 0.1
    w.items.push({ id: 1, kind: 'air', x: me.x, y: me.y, alive: true })
    const events = w.step(1 / 60)
    expect(events.some((e) => e.type === 'item' && e.kind === 'air')).toBe(true)
    expect(me.oxygen).toBeCloseTo(1, 1)
  })

  it('營養團的效果時間內持續回體力，衝刺時也回，衝得比較久', () => {
    const sprint = (nutrient: boolean) => {
      const w = emptyWorld()
      w.addPlayer('p1', { x: 2000, y: -30 })
      const me = w.playerFish('p1')!
      me.shield = 999
      if (nutrient) w.items.push({ id: 1, kind: 'nutrient', x: me.x, y: me.y, alive: true })
      w.step(1 / 60)
      me.stamina = 1
      const input = new Map([['p1', { x: 1, y: 0, boost: true }]])
      let t = 0
      while (!me.tired && t < 20) {
        w.step(1 / 60, input)
        t += 1 / 60
      }
      return t
    }
    expect(sprint(true)).toBeGreaterThan(sprint(false) * 1.3)
    // 停下來休息：體力回得比平常快很多
    const w = emptyWorld()
    w.addPlayer('p1', { x: 2000, y: -30 })
    const me = w.playerFish('p1')!
    me.stamina = 0
    w.items.push({ id: 1, kind: 'nutrient', x: me.x, y: me.y, alive: true })
    for (let i = 0; i < 60 * 3; i++) w.step(1 / 60)
    expect(me.stamina).toBeGreaterThan(0.9)
  })

  it('背著空貝殼被咬會擋下來', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -300 })
    p.y = Math.max(-300, floorY(p.x) + 20)
    p.shield = 0
    p.size = 0.6
    giveGuard(p)
    const hunter = w.spawnFish(shark, p.x - 25, p.y, 10, 1)
    hunter.restTime = 0
    let guarded = false
    for (let i = 0; i < 600 && !guarded; i++)
      guarded = w.step(1 / 60).some((e) => e.type === 'guard' && e.playerId === 'p1')
    expect(guarded).toBe(true)
    expect(w.playerFish('p1')?.alive).toBe(true)
    expect(p.guard).toBe(false)
  })

  it('疊了兩個貝殼也只擋一次：疊加的是時間', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -300 })
    p.y = Math.max(-300, floorY(p.x) + 20)
    p.shield = 0
    p.size = 0.6
    giveGuard(p)
    giveGuard(p)
    const hunter = w.spawnFish(shark, p.x - 25, p.y, 10, 1)
    hunter.restTime = 0
    let guarded = false
    for (let i = 0; i < 600 && !guarded; i++)
      guarded = w.step(1 / 60).some((e) => e.type === 'guard' && e.playerId === 'p1')
    expect(guarded).toBe(true)
    expect(p.guard).toBe(false)
    expect(p.guardTime).toBe(0)
  })

  it('身上有發光藻時，比自己小很多的魚會被光吸引游過來', () => {
    const run = (glow: boolean) => {
      const w = emptyWorld()
      const p = w.addPlayer('p1', { x: 2000, y: -30 })
      p.size = 1
      p.shield = 1e9
      p.glowTime = glow ? 30 : 0
      const sardine = SPECIES.findIndex((sp) => sp.key === 'sardine')
      const fish = w.spawnFish(sardine, p.x + 8, p.y, 0.15, 1)
      for (let i = 0; i < 60 * 5; i++) {
        p.x = p.px = 2000
        p.y = p.py = -30
        p.glowTime = glow ? 30 : 0
        w.step(1 / 60)
      }
      return Math.hypot(fish.x - p.x, fish.y - p.y)
    }
    // 被光吸引的游到嘴邊；沒有光的照樣游走或逃開
    expect(run(true)).toBeLessThan(3)
    expect(run(false)).toBeGreaterThan(6)
  })
})

describe('地形碰撞', () => {
  it('游向藍洞的井壁會停住，不會被推到牆頂上', () => {
    let cx = 0
    for (let x = 800; x < 20000 && !cx; x += 2) if (inBlueHole(x)) cx = x + 40
    expect(cx).toBeGreaterThan(0)
    const w = new World(1, { targetPopulation: 0, targetItems: 0 })
    w.addPlayer('p', { x: cx, y: -20 })
    const me = w.playerFish('p')!
    me.shield = 1e9
    me.x = me.px = cx
    me.y = me.py = seabedY(cx) * 0.7
    let worst = 0
    for (let i = 0; i < 60 * 30; i++) {
      const y0 = me.y
      w.step(1 / 60, new Map([['p', { x: 1, y: 0, boost: true }]]))
      worst = Math.max(worst, me.y - y0)
    }
    // 往上最多是正常的游速，不會一幀被推上好幾公尺
    expect(worst).toBeLessThan(0.15)
  })
})

describe('體力', () => {
  it('體力用光後一直按衝刺也只是正常速度，回復三成才能再衝', () => {
    const w = emptyWorld()
    w.addPlayer('p1', { x: 2000, y: -30 })
    const me = w.playerFish('p1')!
    me.y = me.py = Math.max(-30, floorY(me.x) + 10)
    const hold = new Map([['p1', { x: 1, y: 0, boost: true }]])
    // 衝到沒體力
    for (let i = 0; i < 60 * 3; i++) w.step(1 / 60, hold)
    expect(me.tired).toBe(true)
    // 累了以後繼續按：不衝刺，速度回到一般游速
    let boosted = 0
    for (let i = 0; i < 60; i++) {
      w.step(1 / 60, hold)
      if (me.boosting) boosted++
    }
    expect(boosted).toBe(0)
    expect(Math.abs(me.vx)).toBeLessThan(playerSpeed(me.size) * 1.05)
    // 回復到三成以後可以再衝
    for (let i = 0; i < 60 * 2 && me.tired; i++) w.step(1 / 60, hold)
    expect(me.tired).toBe(false)
    expect(me.boosting).toBe(true)
  })
})

describe('撿道具、追玩家、跳出水面', () => {
  it('道具要碰到魚身才撿得到，不會隔一段距離就被吃掉', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 1e9
    p.size = PLAYER_START_SIZE
    // 在魚身前方 0.4 公尺（畫面上明顯還沒碰到）放一個營養團
    const far = { id: 1, kind: 'nutrient' as const, x: 0, y: 0, alive: true }
    const near = { id: 2, kind: 'nutrient' as const, x: 0, y: 0, alive: true }
    w.items.push(far, near)
    for (let i = 0; i < 30; i++) {
      p.x = p.px = 2000
      p.y = p.py = -30
      p.vx = 0.01
      p.vy = 0
      far.x = 2000.4
      far.y = -30
      near.x = 2000.05
      near.y = -30
      w.step(1 / 60)
    }
    expect(far.alive).toBe(true)
    expect(near.alive).toBe(false)
  })

  it('追玩家的大魚不會比玩家衝刺快太多', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 0
    p.size = 0.6
    const hunter = w.spawnFish(shark, p.x - 30, p.y, 10, 1)
    hunter.restTime = 0
    let fastest = 0
    let locked = 0
    for (let i = 0; i < 300; i++) {
      p.x = p.px = 2000
      p.y = p.py = -30
      w.step(1 / 60)
      // 剛鎖定時還帶著原本的游速，過一下才算
      if (hunter.targetId === p.id && ++locked > 60)
        fastest = Math.max(fastest, Math.hypot(hunter.vx, hunter.vy))
    }
    expect(fastest).toBeGreaterThan(0)
    expect(fastest).toBeLessThan(playerSpeed(p.size) * 1.6 * 1.2)
  })

  it('跳出水面的魚不會飛得不合理地高', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -60 })
    p.shield = 1e9
    p.size = 3
    const ff = w.spawnFish(key('flyingfish'), p.x + 20, -1.5, 0.45, 1)
    const big = w.spawnFish(shark, p.x - 20, -2, 10, 1)
    big.leap = 1.2
    let ffTop = -Infinity
    let bigTop = -Infinity
    for (let i = 0; i < 1800; i++) {
      w.step(1 / 60)
      if (ff.alive) ffTop = Math.max(ffTop, ff.y)
      if (big.alive) bigTop = Math.max(bigTop, big.y)
    }
    expect(ffTop).toBeGreaterThan(0.5)
    expect(ffTop).toBeLessThan(leapHeight(0.45) + 1)
    expect(bigTop).toBeLessThan(leapHeight(10) + 1)
  })
})

describe('空貝殼', () => {
  it('背 60 秒就掉了，再撿一個時間會疊加', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 2000, y: -30 })
    p.shield = 1e9
    giveGuard(p)
    const pin = () => {
      p.x = p.px = 2000
      p.y = p.py = -30
    }
    for (let i = 0; i < 30 * 60; i++) {
      pin()
      w.step(1 / 60)
    }
    expect(p.guard).toBe(true)
    // 背到一半再撿一個：剩下的 30 秒再加 60 秒
    giveGuard(p)
    expect(p.guardTime).toBeCloseTo(GUARD_TIME * 1.5, 3)
    for (let i = 0; i < (GUARD_TIME * 1.5 - 1) * 60; i++) {
      pin()
      w.step(1 / 60)
    }
    expect(p.guard).toBe(true)
    for (let i = 0; i < 2 * 60; i++) {
      pin()
      w.step(1 / 60)
    }
    expect(p.guard).toBe(false)
  })
})
