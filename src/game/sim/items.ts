/**
 * 海裡可以撿的道具：都是海裡本來就有的東西，游過去碰到就生效。
 * - nutrient 營養團：一團發光的浮游生物，十二秒內持續回體力（衝刺時也回），回一點血、長大一丁點；
 * - bubbles 氣泡串：從海底或熱泉冒上來的氣泡，順著衝一段，十秒內游得比較快；
 * - shell 空貝殼：背著 60 秒，這段時間內擋下一次被咬；再撿一個只疊加時間，還是只擋一次；
 * - glowalgae 發光藻：照亮身邊一大圈，小魚被光吸引游過來，三十秒；可以疊加。
 * - air 氣穴：洞頂困住的一大團空氣，被水流帶下來的一顆大氣泡，碰到就把氧氣補滿。
 *   只在洞窟深處比較空曠的地方偶爾出現。
 */
export type ItemKind = 'nutrient' | 'bubbles' | 'shell' | 'glowalgae' | 'air'

export const ITEM_KINDS: readonly ItemKind[] = ['nutrient', 'bubbles', 'shell', 'glowalgae', 'air']

export interface Item {
  id: number
  kind: ItemKind
  x: number
  y: number
  alive: boolean
}

/** 營養團持續回體力的時間（秒）與每秒回多少（體力上限是 1）：一共回大約一管半。 */
export const VIGOR_TIME = 12
export const VIGOR_RATE = 0.12
/** 氣泡串加速的時間（秒）與倍率。 */
export const HASTE_TIME = 10
export const HASTE_MULTIPLIER = 1.3
/** 發光藻發光的時間（秒）。 */
export const GLOW_TIME = 30
/** 被護殼擋下一次後的無敵時間（秒）。 */
export const GUARD_SHIELD = 2
