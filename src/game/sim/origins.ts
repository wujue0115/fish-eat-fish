import { biomeAt, column, hasRoof, seabedY, type Biome } from './terrain'

/**
 * 出生地：去過的生態域可以選來當下一局的起點。每個起點的節奏都不同，
 * 難度與成長上限都以起點為中心往外算，所以哪裡出生都是從小魚慢慢長大。
 */
export type OriginId = 'reef' | 'mangrove' | 'kelp' | 'meadow' | 'rocky' | 'wreck' | 'ice'

export interface Origin {
  id: OriginId
  biome: Biome
  name: string
  desc: string
}

export const ORIGINS: readonly Origin[] = [
  { id: 'reef', biome: 'reef', name: '珊瑚礁', desc: '小魚最多，最安全的起點' },
  { id: 'mangrove', biome: 'mangrove', name: '紅樹林', desc: '樹根間躲得好，外面的水很淺' },
  { id: 'meadow', biome: 'meadow', name: '海草床', desc: '平坦開闊，海龜和海牛慢慢吃草' },
  { id: 'kelp', biome: 'kelp', name: '海藻林', desc: '高大的海藻擋住視線，到處是埋伏' },
  { id: 'rocky', biome: 'rocky', name: '岩礁', desc: '岩縫裡的章魚、海鱔都不好惹' },
  { id: 'wreck', biome: 'wreck', name: '沉船礁', desc: '大魚愛在船骸附近埋伏' },
  { id: 'ice', biome: 'ice', name: '冰海', desc: '冰冷的極地，獵物少、對手大' },
]

export const ORIGIN_BY_ID: ReadonlyMap<OriginId, Origin> = new Map(ORIGINS.map((o) => [o.id, o]))

/** 這一格是不是適合出生：對的生態域、不在洞窟裡、水不會太深或太淺。 */
function goodSpot(x: number, biome: Biome): boolean {
  if (biomeAt(x) !== biome || hasRoof(column(x))) return false
  const depth = -seabedY(x)
  return depth > 5 && depth < (biome === 'ice' ? 160 : 70)
}

/**
 * 在這張地圖上找出生地：從中間往兩邊找，左右各 60 m 也要是同一個生態域，才不會一出生就在邊界上。
 * 找不到就回傳 null（改在珊瑚礁出生）。
 */
export function findOrigin(id: OriginId): { x: number; y: number } | null {
  if (id === 'reef') return null
  const biome = ORIGIN_BY_ID.get(id)?.biome
  if (!biome) return null
  for (let d = 300; d < 40000; d += 15) {
    for (const x of [d, -d]) {
      if (!goodSpot(x, biome) || !goodSpot(x - 60, biome) || !goodSpot(x + 60, biome)) continue
      const depth = -seabedY(x)
      return { x, y: -Math.min(10, depth * 0.5) }
    }
  }
  return null
}
