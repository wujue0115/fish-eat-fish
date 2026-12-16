import { describe, expect, it } from 'vitest'
import { circles, CONTACT_SCALE } from '../contactData'
import { advancePose, initialPose, poseOf } from '../pose'
import { hasTrait, SPECIES } from '../species'
import { bodiesTouch, mouthTouches, touchesBody, World } from '../world'

const empty = () => new World(42, { targetPopulation: 0, targetItems: 0 })
const key = (name: string) => SPECIES.findIndex((sp) => sp.key === name)

describe('生物碰撞輪廓', () => {
  it.each([
    ['giant-squid', 12, 4.72],
    ['oarfish', 6, 4.8],
  ] as const)('%s 抬頭或急轉時不能被瞬間速度掃到', (name, length, size) => {
    const w = empty()
    const p = w.addPlayer('p', { x: 0, y: -20 })
    p.size = size
    p.vx = p.vy = 0
    const f = w.spawnFish(key(name), -length * 0.21, p.y + 2.5, length, 1)
    const style = poseOf(SPECIES[f.species]!)
    f.vy = 0
    f.pose = initialPose(f, style)
    f.vx = 0.1
    f.vy = -10
    f.py = f.y + 10 / 60
    advancePose(f, style, 1 / 60, false)
    expect(bodiesTouch(p, f)).toBe(false)
    expect(bodiesTouch(f, p)).toBe(false)
    expect(mouthTouches(f, p)).toBe(false)
    f.y = p.y + 0.5
    expect(bodiesTouch(f, p)).toBe(true)
  })
  it('大白鯊歪尾下方的空隙不會扣血，靠上葉才接觸', () => {
    const w = empty()
    const p = w.addPlayer('p', { x: 2000, y: -30 })
    p.shield = 0
    p.vx = p.vy = 0
    const shark = w.spawnFish(key('great-white'), p.x + 4, p.y, 5, 1)
    shark.vx = 0.01
    shark.restTime = 100
    expect(bodiesTouch(shark, p)).toBe(false)
    expect(w.step(1 / 60).some((e) => e.type === 'hurt')).toBe(false)
    expect(p.hp).toBe(1)
    shark.x = p.x + 3.4
    shark.y = p.y - 0.7
    expect(bodiesTouch(shark, p)).toBe(true)
    expect(mouthTouches(shark, p)).toBe(false)
  })
  it('全部生物與膨脹模型都有有效輪廓，兩個方向結果一致，隔著空隙不受傷', () => {
    const w = empty()
    const p = w.addPlayer('p', { x: 0, y: -30 })
    p.size = 0.1
    p.vx = 0
    const f = w.spawnFish(0, 0, 0, 1, 1)
    for (const [i, sp] of SPECIES.entries()) {
      f.species = i
      for (const puff of hasTrait(sp, 'puff') ? [0, 1] : [0]) {
        f.puff = puff
        const local = circles[sp.key + (puff ? '-inflated' : '')]!
        expect(local.length).toBeGreaterThan(0)
        expect(local.length % 3).toBe(0)
        let top = -Infinity
        for (let j = 0; j < local.length; j += 3) {
          expect(local[j + 2]).toBeGreaterThan(0)
          top = Math.max(top, local[j + 1]! + local[j + 2]!)
        }
        for (const sign of [-1, 1]) {
          f.vx = sign
          f.pose = initialPose(f, poseOf(sp))
          p.x = (Math.cos(f.pose.yaw) * local[0]!) / CONTACT_SCALE
          p.y = local[1]! / CONTACT_SCALE
          expect(touchesBody(f, p.x, p.y, 0)).toBe(true)
          expect(bodiesTouch(p, f)).toBe(true)
          expect(bodiesTouch(f, p)).toBe(true)
          p.y = top / CONTACT_SCALE + 0.08
          expect(bodiesTouch(p, f)).toBe(false)
          expect(bodiesTouch(f, p)).toBe(false)
          expect(mouthTouches(f, p)).toBe(false)
        }
      }
    }
  })
})
