import { expect, it } from 'vitest'
import { PLAYER_SPECIES, SPECIES } from '../species'
import { biomeAt, setMapSeed, waterBiomeAt } from '../terrain'
import { habitatAllows, World } from '../world'

it('珊瑚礁排除全部企鵝、洞穴專屬種及未列入珊瑚礁的限定種', () => {
  setMapSeed(0)
  expect(waterBiomeAt(0, 8)).toBe('reef')
  for (const [index, sp] of SPECIES.entries()) {
    if (index === PLAYER_SPECIES) continue
    const allowed = habitatAllows(sp, 0, -8)
    if (sp.group === 'penguin' || sp.habitat === 'cave') expect(allowed, sp.name).toBe(false)
    if (sp.biomes) expect(allowed, sp.name).toBe(sp.biomes.includes('reef'))
  }
})

it('洪堡企鵝從海藻林向珊瑚礁游時會在邊界折返', () => {
  setMapSeed(0)
  let x = 220
  while (x < 20000 && !(biomeAt(x) === 'kelp' && biomeAt(x + 1) === 'reef')) x++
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
    expect(sp.biomes === undefined || sp.biomes.includes('reef'), sp.name).toBe(true)
  }
})
