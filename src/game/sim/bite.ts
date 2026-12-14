/**
 * 被掠食者咬到：不是一口就被吞掉，而是一次扣一大口血（固定的點數，不是血量上限的比例）；
 * 血扣光了才真的被吃掉。一口有多重看咬的那隻有多兇狠，以及牠比你大多少：
 * 最兇的大鯊魚一口扣八九十點，一般的魚剛好吃得下你時咬一口三十點左右。
 * 長大以後血量上限變高，同樣一口就比較撐得住。 */
import { hasTrait, type Group, type Species } from './species'

/** 各類生物咬一口的兇狠程度（相對值，乘上 BITE_SCALE 才是血量點數）。 */
const GROUP_FEROCITY: Record<Group, number> = {
  shark: 0.85,
  cetacean: 0.8,
  reptile: 0.75,
  mammal: 0.6,
  fish: 0.55,
  cephalopod: 0.5,
  ray: 0.45,
  bird: 0.45,
  penguin: 0.45,
  crustacean: 0.4,
  jelly: 0.35,
}

/** 被咬之後短暫無敵的時間（秒），讓你有機會逃開。 */
export const BITE_SHIELD = 1

/** 這種生物咬一口有多兇。 */
export function ferocity(sp: Species): number {
  let f = GROUP_FEROCITY[sp.group]
  // 大嘴一口吞的魚（鮟鱇、囊鰓鰻）幾乎是整隻吞下去
  if (hasTrait(sp, 'gulp')) f += 0.25
  // 埋伏、誘餌型的掠食者是全力撲上來的
  if (hasTrait(sp, 'ambush') || hasTrait(sp, 'lure')) f += 0.15
  return f
}

/** 體型差的加乘：剛好吃得下時咬得淺，比你大上好幾倍就是一大口。 */
export function sizeFactor(eaterSize: number, preySize: number): number {
  const ratio = eaterSize / Math.max(preySize, 1e-3)
  return Math.min(1.75, Math.max(0.75, 0.75 + 0.5 * Math.log2(ratio)))
}

/** 一口最多、最少扣幾點血。 */
export const BITE_MAX = 90
export const BITE_MIN = 15
/** 兇狠度 × 體型加乘換算成一口扣的血量點數。 */
const BITE_SCALE = 60

/** sp 這種、體型 eaterSize 的掠食者咬體型 preySize 的魚一口，扣幾點血。 */
export function biteDamage(sp: Species, eaterSize: number, preySize: number): number {
  const raw = ferocity(sp) * sizeFactor(eaterSize, preySize) * BITE_SCALE
  return Math.min(BITE_MAX, Math.max(BITE_MIN, raw))
}
