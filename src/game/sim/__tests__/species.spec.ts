import { describe, expect, it } from 'vitest'
import { buildSpeciesGeometry } from '../../render/fishGeometry'
import { PLAYER_SPECIES, SPECIES, type Species } from '../species'

const CREATURES = SPECIES.filter((_, i) => i !== PLAYER_SPECIES)

/** 不符合條件的物種 key（測試失敗時直接看得到是哪幾種）。 */
function failing(test: (sp: Species) => boolean): string[] {
  return CREATURES.filter((sp) => !test(sp)).map((sp) => sp.key)
}

describe('物種資料', () => {
  it('至少五百八十種，key 與名稱都不重複', () => {
    expect(CREATURES.length).toBeGreaterThanOrEqual(580)
    expect(new Set(SPECIES.map((s) => s.key)).size).toBe(SPECIES.length)
    expect(new Set(SPECIES.map((s) => s.name)).size).toBe(SPECIES.length)
  })

  it('每一種都有體長範圍、深度範圍和圖鑑介紹', () => {
    expect(failing((sp) => sp.length[0] > 0 && sp.length[1] >= sp.length[0])).toEqual([])
    expect(failing((sp) => sp.minSize <= sp.size && sp.size <= sp.maxSize)).toEqual([])
    expect(failing((sp) => sp.minDepth <= sp.maxDepth)).toEqual([])
    expect(
      failing((sp) => sp.look.length > 10 && sp.habit.length > 10 && sp.home.length > 4),
    ).toEqual([])
  })

  it('每一種的模型都建得出來，沒有壞掉的頂點', () => {
    const broken = SPECIES.filter((sp) => {
      const g = buildSpeciesGeometry(sp)
      const pos = g.getAttribute('position')
      const attrsOk = ['color', 'aGlow', 'aOutline', 'aLimb'].every(
        (n) => g.getAttribute(n)?.count === pos.count,
      )
      const finite = (pos.array as Float32Array).every(Number.isFinite)
      g.computeBoundingSphere()
      // 模型大致以體長 1 為準（觸手、長尾可以伸出去一些）
      const sized = g.boundingSphere!.radius < 5
      g.dispose()
      return !(pos.count > 30 && attrsOk && finite && sized)
    }).map((sp) => sp.key)
    expect(broken).toEqual([])
  })
})

it('擴充物種保留既有圖鑑編號，冰洞與海溝都有可生成的居民', () => {
  expect(SPECIES[618]?.key).toBe('berardius-bairdii')
  expect(SPECIES[678]?.key).toBe('pagothenia-borchgrevinki')
  expect(SPECIES[723]?.key).toBe('bythograea-thermydron')
  expect(SPECIES[768]?.key).toBe('sebastes-atrovirens')
  const additions = SPECIES.slice(618, 818)
  expect(additions).toHaveLength(200)
  expect(additions.every((sp) => sp.spawnWeight > 0 && sp.biomes?.length)).toBe(true)
  expect(
    additions.filter((sp) => sp.habitat === 'cave' && sp.biomes?.includes('icecave')).length,
  ).toBeGreaterThanOrEqual(10)
  expect(
    additions.filter(
      (sp) => sp.biomes?.includes('hadal') && sp.minDepth <= 3500 && sp.maxDepth >= 3500,
    ).length,
  ).toBeGreaterThanOrEqual(10)
})
