import { sizeLimitAt } from '../threat'
import { expect, it } from 'vitest'
import { PLAYER_SPECIES, SPECIES } from '../species'
import { biomeAt, floorY, setMapSeed, surfaceTemp, waterBiomeAt, waterSpan } from '../terrain'
import { habitatAllows, sonarRange, World } from '../world'

it('珊瑚礁排除全部企鵝、洞穴專屬種及未列入珊瑚礁的限定種', () => {
  setMapSeed(0)
  expect(waterBiomeAt(0, 8)).toBe('reef')
  for (const [index, sp] of SPECIES.entries()) {
    if (index === PLAYER_SPECIES) continue
    const allowed = habitatAllows(sp, 0, -8)
    if (sp.group === 'penguin' || sp.habitat === 'cave') expect(allowed, sp.name).toBe(false)
    expect(sp.biomes?.length, sp.name).toBeGreaterThan(0)
    const t = surfaceTemp(0)
    const suitable = !sp.temp || (t >= sp.temp[0] && t <= sp.temp[1])
    expect(allowed, sp.name).toBe(suitable && sp.biomes!.includes('reef'))
  }
})

it('洪堡企鵝游到海藻林的邊界會折返', () => {
  setMapSeed(0)
  const penguin = SPECIES.find((s) => s.key === 'humboldt-penguin')!
  let x = 220
  // 海藻林在冷水裡，旁邊接的是岩礁、沙地之類企鵝不去的地方（不會再緊鄰熱帶珊瑚礁）
  while (
    x < 20000 &&
    !(
      biomeAt(x) === 'kelp' &&
      !penguin.biomes!.includes(biomeAt(x + 1)) &&
      biomeAt(x + 1) !== 'kelp'
    )
  )
    x++
  expect(x).toBeLessThan(20000)
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  w.addPlayer('p', { x: x - 5, y: -8 }).shield = 10
  const f = w.spawnFish(
    SPECIES.findIndex((s) => s.key === 'humboldt-penguin'),
    x,
    -8,
    1,
    1,
  )
  f.vx = f.dx = 6
  f.thinkTimer = 2
  for (let i = 0; i < 20; i++) {
    w.step(1 / 60)
    expect(waterBiomeAt(f.x, -f.y)).toBe('kelp')
  }
  expect(f.vx).toBeLessThan(0)
})

it('珊瑚礁的沙丁魚風暴不會抽到其他生態域的掠食者', () => {
  setMapSeed(0)
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  const player = w.addPlayer('p', { x: 0, y: -8 })
  player.size = 1
  for (let i = 0; i < 20; i++) w['startPhenomenon']('baitball', 0, -8, 'p')
  const hunters = w.fish.filter((f) => f.playerId === null && SPECIES[f.species]!.hunter)
  expect(hunters.length).toBeGreaterThan(0)
  for (const f of hunters) {
    const sp = SPECIES[f.species]!
    expect(sp.biomes?.includes('reef'), sp.name).toBe(true)
  }
})

it('自然現象的魚群放在雷達外，不會在眼前憑空冒出來', () => {
  setMapSeed(0)
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  const player = w.addPlayer('p', { x: 0, y: -8 })
  player.size = 1
  w['startPhenomenon']('baitball', player.x + 3, -8, 'p')
  const wild = w.fish.filter((f) => f.playerId === null)
  expect(wild.length).toBeGreaterThan(0)
  for (const f of wild)
    expect(Math.hypot(f.x - player.x, f.y - player.y)).toBeGreaterThan(sonarRange(player.size))
})

it('深海的垂直洄游和海雪暴會帶來一群生物和一團道具', () => {
  setMapSeed(0)
  let x = 0
  // 頭上是開闊海水的深海平原（不是平原底下的洞窟）
  const open = (x: number) =>
    biomeAt(x) === 'plain' && floorY(x) < -700 && waterSpan(x, floorY(x) + 4, [0, 0])[1] === 0
  while (!(open(x) && open(x + 500))) x += 50
  for (const kind of ['migration', 'snowfall'] as const) {
    // 洄游在兩百到一千公尺的水層，海雪暴在海底
    const y = kind === 'migration' ? -600 : floorY(x + 500) + 4
    const w = new World(42, { targetPopulation: 0, targetItems: 0 })
    const player = w.addPlayer('p', { x, y: kind === 'migration' ? y : floorY(x) + 40 })
    player.size = 1
    w['startPhenomenon'](kind, x + 500, y, 'p')
    expect(w.fish.filter((f) => f.playerId === null).length, kind).toBeGreaterThan(3)
    expect(w.items.length, kind).toBeGreaterThan(0)
  }
})

it('自然奇景撒的道具不會擠成一堆', () => {
  setMapSeed(0)
  const w = new World(42, { targetPopulation: 0, targetItems: 0 })
  const player = w.addPlayer('p', { x: 0, y: -8 })
  player.size = 1
  w['startPhenomenon']('bloom', 400, -20, 'p')
  const items = w.items
  expect(items.length).toBeGreaterThan(0)
  expect(items.length).toBeLessThanOrEqual(6)
  for (const a of items)
    for (const b of items)
      if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(4)
})

it('中後期的深海有跟玩家差不多大的生物，不是只有小魚和巨獸', () => {
  setMapSeed(0)
  const w = new World(7, { targetPopulation: 0, targetItems: 0 })
  const ps = 3
  for (const [b, d, fd] of [['whalefall', 1200, 1500], ['sponge', 600, 800], ['vents', 1500, 1800]] as const) {
    let mid = 0
    const N = 600
    for (let i = 0; i < N; i++) {
      const k = w['pickSpecies'](d, ps, 0, b, Infinity, fd, 0.6, b, Infinity, ps)
      const rel = SPECIES[k]!.size / ps
      if (rel >= 0.4 && rel <= 2.5) mid++
    }
    expect(mid / N, b).toBeGreaterThan(0.3)
  }
})

it('新物種在實際海域有合適的棲息水深與溫度', () => {
  setMapSeed(0)
  for (const key of ['olive-sea-snake', 'two-spot-octopus']) {
    const sp = SPECIES.find((s) => s.key === key)!
    let found = false
    for (let x = -80000; x < 80000 && !found; x += 10) {
      const floor = waterSpan(x, 0, [0, 0])[0]
      const y = sp.bottom ? floor + 1 : -5
      const depth = sp.bottom ? -floor : -y
      found =
        y > floor && y < 0 &&
        depth >= sp.minDepth && depth <= sp.maxDepth &&
        sp.size < sizeLimitAt(x, -y) * 1.25 && habitatAllows(sp, x, y)
    }
    expect(found, key).toBe(true)
  }
})
