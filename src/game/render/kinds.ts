import { ribbonType } from './ribbon'
import { pulses } from './jelly'
import type { Species } from '../sim/species'
import type { Deform } from './style'

/** 各種身體用哪一種頂點動畫。 */
export function deformOf(sp: Species): Deform {
  const b = sp.body
  const ribbon = ribbonType(sp)
  if (ribbon) return ribbon === 'oar' ? 'oar' : 'serpentine'
  switch (b.kind ?? 'fish') {
    case 'bird':
      return 'flap'
    case 'flat':
    case 'cetacean':
      return 'undulate'
    case 'ray':
      return 'ray'
    case 'seal':
      return b.variant ? 'wiggle' : 'seal'
    case 'penguin':
      return 'paddle'
    case 'turtle':
      return 'flipper'
    case 'mammal':
      return 'walk'
    case 'octopus':
      return 'octopus'
    case 'squid':
    case 'nautilus':
      return 'trail'
    case 'jelly':
      return !pulses(sp.key) ? 'drift' : sp.key === 'upside-down-jelly' ? 'inverted' : 'jelly'
    case 'crab':
    case 'lobster':
    case 'shrimp':
      return 'crawl'
    case 'seahorse':
      return b.variant === 'pipefish' ? 'wiggle' : 'bob'
    default:
      return 'wiggle'
  }
}

export interface PoseStyle {
  /** 身體上下傾斜的上限（弧度）。 */
  maxPitch: number
  /** 背往鏡頭側過來的角度（魟、比目魚）。 */
  roll: number
  /** 永遠面向鏡頭橫著走（螃蟹）。 */
  front: boolean
}

const SWIM: PoseStyle = { maxPitch: 1.1, roll: 0, front: false }
const styles = new WeakMap<Species, PoseStyle>()

/** 畫面上怎麼擺這種生物的身體。 */
export function poseOf(sp: Species): PoseStyle {
  let s = styles.get(sp)
  if (s) return s
  const b = sp.body
  const kind = b.kind ?? 'fish'
  s = SWIM
  if (kind === 'penguin') s = { maxPitch: 0.95, roll: 0.32, front: false }
  else if (kind === 'seal') s = { maxPitch: 0.95, roll: 0.28, front: false }
  else if (sp.key === 'oarfish') s = { maxPitch: 1.52, roll: 0, front: false }
  else if (kind === 'ray') s = { maxPitch: 0.5, roll: 0.75, front: false }
  // 海龜背稍微朝鏡頭側過來，看得到像翅膀一樣張開的鰭肢
  else if (kind === 'turtle') s = { maxPitch: 0.7, roll: 0.4, front: false }
  else if (kind === 'flat') s = { maxPitch: 0.4, roll: 0.9, front: false }
  else if (kind === 'jelly' || (kind === 'seahorse' && b.variant !== 'pipefish'))
    s = { maxPitch: 0, roll: 0, front: false }
  else if (kind === 'crab' && b.variant !== 'horseshoe') s = { maxPitch: 0, roll: 0, front: true }
  else if (kind === 'crab' || kind === 'lobster' || (kind === 'shrimp' && sp.bottom))
    s = { maxPitch: 0.3, roll: 0, front: false }
  else if (sp.bottom) s = { maxPitch: 0.45, roll: 0, front: false }
  styles.set(sp, s)
  return s
}
