/**
 * 自然奇景：隔幾分鐘，海裡偶爾發生一次短暫的大事，先有預兆，幾秒後在玩家前方發生。
 * - baitball 沙丁魚風暴：一大群小魚擠成一團，掠食者圍上來，誰都可以分一口；
 * - spawning 珊瑚產卵：夜裡的淺海，珊瑚一起釋放卵團，滿滿都是營養；
 * - bloom 夜光藻大發光：夜裡一大片海水被攪動就發出藍綠色的光；
 * - eruption 熱泉噴發：深海熱泉一口氣噴出大量氣泡和礦物；
 * - carcass 鯨落：一具鯨魚的屍體從上方沉下來，食腐動物蜂擁而至；
 * - migration 垂直洄游：入夜後，一大群深海小魚從深處往上游，掠食者跟在後面；
 * - snowfall 海雪暴：上層的大發生沉下來，深海海底一下子鋪滿了有機碎屑。
 */
export type PhenomenonKind =
  | 'baitball'
  | 'spawning'
  | 'bloom'
  | 'eruption'
  | 'carcass'
  | 'migration'
  | 'snowfall'

export const PHENOMENON_KINDS: readonly PhenomenonKind[] = [
  'baitball',
  'spawning',
  'bloom',
  'eruption',
  'carcass',
  'migration',
  'snowfall',
]

export const PHENOMENON_INFO: Readonly<
  Record<PhenomenonKind, { name: string; omen: string; start: string; where: string }>
> = {
  baitball: {
    name: '沙丁魚風暴',
    omen: '附近的小魚突然都朝同一個方向游……前方的海水在翻騰',
    start: '沙丁魚風暴！一大群小魚擠成一團，快去分一口',
    where: '開闊水域水深 250 公尺內，體長達 2 公尺後可至 300 公尺',
  },
  spawning: {
    name: '珊瑚產卵',
    omen: '今晚的月亮好圓……珊瑚好像要一起產卵了',
    start: '珊瑚產卵了！滿海的卵團都是營養',
    where: '夜裡的淺海珊瑚礁、岩礁、海藻林',
  },
  bloom: {
    name: '夜光藻大發光',
    omen: '海水裡閃過一點一點的藍光，越來越多……',
    start: '夜光藻大發光！整片海都亮了起來',
    where: '夜裡，兩百公尺內的海',
  },
  eruption: {
    name: '熱泉噴發',
    omen: '海底傳來低沉的隆隆聲，水溫一下子升高了',
    start: '熱泉噴發！順著氣泡衝一段',
    where: '深海的熱泉區',
  },
  carcass: {
    name: '鯨落',
    omen: '上方有一大片陰影慢慢沉下來……',
    start: '跟著鯨體下潛，沉到海床時會引來食腐生物',
    where: '三百公尺以下的深海',
  },
  migration: {
    name: '垂直洄游',
    omen: '底下的黑暗裡亮起一點一點的冷光，正一起往上移動……',
    start: '垂直洄游！一大群深海小魚往上游，掠食者跟在後面',
    where: '夜裡，兩百到一千公尺的深海',
  },
  snowfall: {
    name: '海雪暴',
    omen: '上方飄下來的海雪越來越密，像下起了大雪……',
    start: '海雪暴！海底鋪滿了有機碎屑，底棲生物都出來覓食',
    where: '五百公尺以下的深海海底',
  },
}
