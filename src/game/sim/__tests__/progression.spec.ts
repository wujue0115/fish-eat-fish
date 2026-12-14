import { describe, expect, it } from 'vitest'
import { SPECIES } from '../species'
import { floorY, setMapSeed, setSpawnPoint, biomeAt, column, hasRoof } from '../terrain'
import { formSpecies, FORMS } from '../forms'
import {
  restorePerkStage,
  PERK_LENGTHS,
  computeMods,
  offerPerks,
  PERK_MAX,
  PERKS,
  type PerkId,
} from '../perks'
import { findOrigin, ORIGINS } from '../origins'
import { relicsIn } from '../relics'
import { LEGEND_RULES } from '../legends'
import { MASTERY_SPEED, World, type WorldEvent } from '../world'
import { BIOME_MEMBERS } from '../../biomeInfo'
import { LORE, LORE_TOTAL } from '../../lore'
import {
  FORM_UNLOCK,
  formUnlocked,
  originUnlocked,
  RESEARCH_LEVELS,
  researchLevel,
  researchOf,
} from '../../meta'
import { biomeHere } from '../terrain'

const key = (k: string) => SPECIES.findIndex((s) => s.key === k)

function emptyWorld(): World {
  return new World(7, { targetPopulation: 0, targetItems: 0 })
}

function stepFor(w: World, id: string, frames: number, skill = false): WorldEvent[] {
  const all: WorldEvent[] = []
  for (let i = 0; i < frames; i++)
    all.push(...w.step(1 / 60, new Map([[id, { x: 0, y: 0, boost: false, skill }]])))
  return all
}

describe('形態', () => {
  it('每個形態都對得到一個物種，解鎖條件也都有', () => {
    for (const f of FORMS) {
      expect(SPECIES[formSpecies(f.id)]).toBeDefined()
      expect(FORM_UNLOCK[f.id]).toBeDefined()
    }
    // 小橘魚以外的形態都換成別的生物
    const others = FORMS.filter((f) => f.id !== 'classic').map((f) => formSpecies(f.id))
    expect(others).not.toContain(0)
  })

  it('玩家用形態的模型出生，能力倍率照形態', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -8 }, 'tuna')
    expect(p.species).toBe(key('tuna'))
    expect(p.mods?.speed).toBeGreaterThan(1)
  })

  it('河豚形態按技能會鼓起來，冷卻好之前不能再用', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -8 }, 'puffer')
    const ev = stepFor(w, 'p1', 20, true)
    expect(ev.filter((e) => e.type === 'skill')).toHaveLength(1)
    expect(p.puff).toBeGreaterThan(0.5)
    expect(p.cooldown).toBeGreaterThan(5)
  })

  it('烏賊噴墨讓盯上自己的掠食者跟丟', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -8 }, 'cuttle')
    const hunter = w.spawnFish(key('great-white'), p.x - 6, p.y, 3)
    hunter.targetId = p.id
    stepFor(w, 'p1', 1, true)
    expect(hunter.targetId).toBe(-1)
    expect(hunter.restTime).toBeGreaterThan(0)
  })

  it('電鰩放電麻痺身邊的生物', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -8 }, 'ray')
    p.shield = 0
    const o = w.spawnFish(key('great-white'), p.x + 3, p.y, 1)
    stepFor(w, 'p1', 1, true)
    expect(o.stun).toBeGreaterThan(0)
  })

  it('沒有技能的形態按技能鍵什麼都不會發生', () => {
    const w = emptyWorld()
    w.addPlayer('p1', { x: 0, y: -8 }, 'classic')
    expect(stepFor(w, 'p1', 5, true).some((e) => e.type === 'skill')).toBe(false)
  })
})

describe('演化天賦', () => {
  it('天賦疊在形態上', () => {
    const base = computeMods('classic', [])
    const fast = computeMods('classic', ['fins', 'fins'])
    expect(fast.speed).toBeCloseTo(base.speed * 1.08 * 1.08)
    expect(computeMods('classic', ['scales']).armor).toBeLessThan(1)
  })

  it('三選一不重複，疊滿的與用不到的不會出現', () => {
    const maxed: PerkId[] = Array.from({ length: PERK_MAX }, () => 'fins' as const)
    for (let i = 0; i < 50; i++) {
      const offer = offerPerks('classic', maxed)
      expect(new Set(offer).size).toBe(offer.length)
      expect(offer).not.toContain('fins')
      // 小橘魚沒有技能，「專注」不會出現
      expect(offer).not.toContain('focus')
    }
    expect(PERKS.length * PERK_MAX).toBeGreaterThan(11)
  })

  it('硬鱗讓受到的傷害變少', () => {
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: 0, y: -8 }, 'classic', computeMods('classic', ['scales']))
    p.shield = 0
    const jelly = w.spawnFish(key('box-jelly'), p.x + 0.1, p.y, 0.6)
    jelly.vx = jelly.vy = 0
    stepFor(w, 'p1', 2)
    expect(p.hp).toBeGreaterThan(1 - 0.25)
  })
})

describe('出生地', () => {
  it('找得到的出生地在對的生態域、不在洞窟裡', () => {
    setMapSeed(1234)
    for (const o of ORIGINS) {
      const pos = findOrigin(o.id)
      if (!pos) continue
      expect(biomeAt(pos.x)).toBe(o.biome)
      expect(hasRoof(column(pos.x))).toBe(false)
      expect(pos.y).toBeGreaterThan(floorY(pos.x))
    }
    setMapSeed(0)
  })

  it('去過的生態域才能當出生地', () => {
    const ctx = { eaten: {}, visited: ['kelp'], maxLength: 0, maxDepth: 0, lore: 0, species: 0 }
    expect(originUnlocked('reef', ctx)).toBe(true)
    expect(originUnlocked('kelp', ctx)).toBe(true)
    expect(originUnlocked('ice', ctx)).toBe(false)
    expect(formUnlocked('classic', ctx)).toBe(true)
    expect(formUnlocked('coelacanth', ctx)).toBe(false)
    expect(formUnlocked('coelacanth', { ...ctx, lore: LORE_TOTAL })).toBe(true)
  })
})

describe('遠古遺跡', () => {
  it('同一張地圖的遺跡位置固定，換地圖就換位置', () => {
    setMapSeed(99)
    const a = relicsIn(-20000, 20000)
    expect(a.length).toBeGreaterThan(3)
    expect(relicsIn(-20000, 20000)).toEqual(a)
    setMapSeed(100)
    expect(relicsIn(-20000, 20000)).not.toEqual(a)
    setMapSeed(0)
  })

  it('游到石碑旁邊讀到一次，同一局不會再讀', () => {
    setMapSeed(99)
    setSpawnPoint(0, -8)
    const relic = relicsIn(-20000, 20000)[0]!
    const w = emptyWorld()
    const p = w.addPlayer('p1', { x: relic.x, y: relic.y })
    p.x = p.px = relic.x
    p.y = p.py = relic.y
    const ev = stepFor(w, 'p1', 10)
    expect(ev.filter((e) => e.type === 'relic' && e.id === relic.id)).toHaveLength(1)
    expect(w.relicsTaken.has(relic.id)).toBe(true)
    setMapSeed(0)
  })

  it('每一卷的段落數加起來是 12', () => {
    expect(LORE.map((c) => c.site).sort()).toEqual(['abyss', 'caves', 'shallows'])
    expect(LORE_TOTAL).toBe(12)
  })
})

describe('傳說生物', () => {
  it('每一條規則都有對應的傳說物種，平常不會生成，也不算在生態域的收集裡', () => {
    for (const r of LEGEND_RULES) {
      const sp = SPECIES[key(r.key)]
      expect(sp?.legend).toBe(true)
      expect(sp?.spawnWeight).toBe(0)
      for (const list of BIOME_MEMBERS.values()) expect(list).not.toContain(r.key)
    }
  })

  it('條件對了會先有預兆，幾秒後從雷達外游過來', () => {
    setMapSeed(0)
    const w = emptyWorld()
    // 找一片熱泉區
    let x = 3000
    while (biomeAt(x) !== 'vents' && x < 200000) x += 25
    expect(biomeAt(x)).toBe('vents')
    const p = w.addPlayer('p1', { x, y: floorY(x) + 30 })
    p.x = p.px = x
    p.y = p.py = floorY(x) + 30
    p.size = 8
    p.shield = 999
    const ev: WorldEvent[] = []
    for (let i = 0; i < 60 * 600 && !ev.some((e) => e.type === 'legend'); i++)
      ev.push(...w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]])))
    const omen = ev.find((e) => e.type === 'omen' && e.legend !== undefined)
    const legend = ev.find((e) => e.type === 'legend')
    expect(omen).toBeDefined()
    expect(legend && legend.type === 'legend' && SPECIES[legend.species]?.key).toBe(
      'legend-vent-serpent',
    )
  })
})

describe('自然奇景', () => {
  it('淺海裡過一陣子會有沙丁魚風暴之類的奇景，先有預兆', () => {
    setMapSeed(0)
    setSpawnPoint(0, -8)
    const w = new World(3, { targetPopulation: 0, targetItems: 0 })
    const p = w.addPlayer('p1', { x: 0, y: -8 })
    p.shield = 999
    const ev: WorldEvent[] = []
    for (let i = 0; i < 60 * 400 && !ev.some((e) => e.type === 'phenomenon'); i++)
      ev.push(...w.step(1 / 60, new Map([['p1', { x: 0, y: 0, boost: false }]])))
    const omen = ev.findIndex((e) => e.type === 'omen' && e.phenomenon)
    const start = ev.findIndex((e) => e.type === 'phenomenon')
    expect(omen).toBeGreaterThanOrEqual(0)
    expect(start).toBeGreaterThan(omen)
  })
})

describe('研究員等級與生態域專精', () => {
  it('收集越多等級越高，每一級都有新能力', () => {
    expect(researchLevel(0)).toBe(0)
    expect(researchLevel(24)).toBe(0)
    expect(researchLevel(25)).toBe(1)
    expect(researchLevel(10_000)).toBe(RESEARCH_LEVELS.length)
    expect(researchOf(0)).toEqual({ startPerk: false, rerolls: 0, choices: 3, startShell: false })
    expect(researchOf(5)).toEqual({ startPerk: true, rerolls: 1, choices: 4, startShell: true })
  })

  it('天賦可以一次給四個選項', () => {
    const offer = offerPerks('classic', [], Math.random, 4)
    expect(offer).toHaveLength(4)
    expect(new Set(offer).size).toBe(4)
  })

  it('灰鯖鮫要研究員 Lv.5 才解鎖', () => {
    const ctx = { eaten: {}, visited: [], maxLength: 0, maxDepth: 0, lore: 0 }
    expect(formUnlocked('mako', { ...ctx, species: 499 })).toBe(false)
    expect(formUnlocked('mako', { ...ctx, species: 500 })).toBe(true)
  })

  it('在專精的生態域裡游得比較快', () => {
    const speedIn = (mastered: boolean): number => {
      const w = emptyWorld()
      w.addPlayer('p', { x: 0, y: -8 })
      const f = w.playerFish('p')!
      if (mastered) w.mastered = new Set([biomeHere(f.x, f.y)])
      const start = f.x
      for (let i = 0; i < 60; i++) w.step(1 / 60, new Map([['p', { x: 1, y: 0, boost: false }]]))
      return f.x - start
    }
    expect(speedIn(true) / speedIn(false)).toBeCloseTo(MASTERY_SPEED, 1)
  })
})

describe('碰撞', () => {
  const bump = (otherSize: number): { me: number; other: number } => {
    const w = emptyWorld()
    w.addPlayer('p', { x: 0, y: -8 })
    const p = w.playerFish('p')!
    p.size = 0.5
    p.vx = 0
    p.vy = 0
    const o = w.spawnFish(key('tuna'), 0.4, -8, otherSize)
    o.vx = 0
    o.vy = 0
    ;(w as unknown as { nudge: (a: typeof p, b: typeof o) => void }).nudge(p, o)
    return { me: Math.hypot(p.vx, p.vy), other: Math.hypot(o.vx, o.vy) }
  }

  it('體型差不多就各退一點', () => {
    const { me, other } = bump(0.5)
    expect(me).toBeGreaterThan(0)
    expect(me).toBeCloseTo(other, 5)
  })

  it('撞到大傢伙，被彈開的是自己', () => {
    const { me, other } = bump(4)
    expect(me).toBeGreaterThan(other * 50)
  })

  it('撞到比自己小的，被撞開的是對方', () => {
    const { me, other } = bump(0.3)
    expect(other).toBeGreaterThan(me * 3)
  })
})

it('沿用舊天賦並跳過已超過的新增門檻，保留未選完的新版門檻', () => {
  expect(PERK_LENGTHS[restorePerkStage(2.3, 3)]).toBe(3)
  expect(PERK_LENGTHS[restorePerkStage(4.1, 4)]).toBe(5.5)
  expect(PERK_LENGTHS[restorePerkStage(9, 5)]).toBe(10)
  expect(PERK_LENGTHS[restorePerkStage(12.1, 6)]).toBe(13.5)
  expect(PERK_LENGTHS[restorePerkStage(3.01, 3, 2)]).toBe(3)
  expect(PERK_LENGTHS[restorePerkStage(3.01, 4, 2)]).toBe(4)
})
