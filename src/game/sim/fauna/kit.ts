import type { BodyShape } from '../species'
import { BIRDS } from './birds'
import { CAVES } from './caves'
import { CEPHALOPODS } from './cephalopods'
import { CETACEANS } from './cetaceans'
import { CRUSTACEANS } from './crustaceans'
import { DEEP_SEA } from './deep'
import { JELLIES } from './jellies'
import { MAMMALS } from './mammals'
import { PELAGIC } from './pelagic'
import { PENGUINS } from './penguins'
import { POLAR } from './polar'
import { RAYS } from './rays'
import { REEF } from './reef'
import { REPTILES } from './reptiles'
import { SHARKS } from './sharks'
import type { Def } from './types'

export const BASE: ReadonlyMap<string, Def> = new Map(
  [
    ...REEF,
    ...PELAGIC,
    ...SHARKS,
    ...RAYS,
    ...DEEP_SEA,
    ...CAVES,
    ...POLAR,
    ...CEPHALOPODS,
    ...CRUSTACEANS,
    ...JELLIES,
    ...CETACEANS,
    ...MAMMALS,
    ...PENGUINS,
    ...REPTILES,
    ...BIRDS,
  ].map((d) => [d.key, d]),
)

/**
 * 借用一個近親的體型，再改掉不一樣的地方。
 * 同一科的魚體型很接近（例如各種雀鯛、各種石斑），這樣寫比較短，也比較不會出錯。
 */
export function like(key: string, patch: Partial<BodyShape> = {}): BodyShape {
  const d = BASE.get(key)
  if (!d) throw new Error(`找不到可以參考的物種：${key}`)
  return { ...d.body, ...patch }
}
