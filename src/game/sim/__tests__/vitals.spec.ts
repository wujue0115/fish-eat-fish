import { describe, expect, it } from 'vitest'
import { baseMods } from '../forms'
import { biomeHere, caveBiomeAt, column, hasRoof, setMapSeed, waterSpan } from '../terrain'
import { vitalsIn } from '../vitals'
import { World } from '../world'

describe('永久道具', () => {
  it('只在特別的環境出現，而且很稀有', () => {
    for (const seed of [0, 1, 2]) {
      setMapSeed(seed)
      const all = vitalsIn(-60000, 60000)
      const hearts = all.filter((v) => v.kind === 'heart')
      const currents = all.filter((v) => v.kind === 'current')
      // 120 公里裡每種大約五到十五個
      expect(hearts.length).toBeGreaterThan(2)
      expect(hearts.length).toBeLessThan(20)
      expect(currents.length).toBeGreaterThan(2)
      expect(currents.length).toBeLessThan(20)
      const bad = all.filter((v) => {
        const roof = hasRoof(column(v.x))
        if (v.kind === 'heart')
          return (
            !roof ||
            ![
              'crystal',
              'lavatube',
              'icecave',
              'glowcave',
              'wreckhold',
              'cavern',
              'undersea',
            ].includes(caveBiomeAt(v.x))
          )
        return (
          roof ||
          ![
            'vents',
            'seep',
            'whalefall',
            'hadal',
            'bluehole',
            'coldcoral',
            'sponge',
          ].includes(biomeHere(v.x, v.y))
        )
      })
      expect(bad).toEqual([])
    }
    setMapSeed(0)
  })

  it('撿到一次就不見；撿滿的種類碰到也不撿', () => {
    setMapSeed(0)
    const v = vitalsIn(-60000, 60000)[0]!
    const world = new World(5, { targetPopulation: 0, targetItems: 0 })
    const p = world.addPlayer('p1')
    p.size = 0.4
    const got: number[] = []
    const swim = () => {
      for (let i = 0; i < 30; i++) {
        p.x = p.px = v.x
        p.y = p.py = v.y
        p.shield = 1
        for (const ev of world.step(1 / 60)) if (ev.type === 'vital') got.push(ev.id)
      }
    }
    world.vitalFull = new Set([v.kind])
    swim()
    expect(got).toEqual([])
    world.vitalFull = new Set()
    swim()
    swim()
    expect(got).toEqual([v.id])
  })
})

describe('血量與體力的上限', () => {
  it('上限越高，同樣的傷害和衝刺扣掉的比例越小', () => {
    const run = (maxHp: number, maxStamina: number) => {
      const world = new World(5, { targetPopulation: 0, targetItems: 0 })
      const p = world.addPlayer('p1', { x: 2000, y: -30 }, 'classic', {
        ...baseMods(),
        maxHp,
        maxStamina,
      })
      const input = new Map([['p1', { x: 3000, y: -30, boost: true }]])
      for (let i = 0; i < 60; i++) {
        p.y = p.py = -30
        world.step(1 / 60, input)
      }
      return 1 - p.stamina
    }
    const used100 = run(100, 100)
    const used200 = run(200, 200)
    expect(used100).toBeGreaterThan(0)
    expect(used200).toBeCloseTo(used100 / 2, 2)
  })
})

it('赤心珊瑚長在寬敞的洞裡：三公尺多的大魚也游得到旁邊撿起來', () => {
  for (const seed of [0, 1, 2]) {
    setMapSeed(seed)
    const hearts = vitalsIn(-60000, 60000).filter((v) => v.kind === 'heart')
    expect(hearts.length).toBeGreaterThan(2)
    for (const v of hearts) {
      const world = new World(5, { targetPopulation: 0, targetItems: 0 })
      const p = world.addPlayer('p1')
      p.size = 6.7
      p.shield = 99
      // 貼著洞底游到珊瑚上方
      const y = waterSpan(v.x, v.y, [0, 0])[0] + p.size * 0.25
      expect(world['fits'](p.size, v.x, y), `x=${v.x}`).not.toBe(0)
      p.x = p.px = v.x
      p.y = p.py = y
      world.step(1 / 60)
      expect(world.vitalsTaken.has(v.id), `x=${v.x}`).toBe(true)
    }
  }
  setMapSeed(0)
})
