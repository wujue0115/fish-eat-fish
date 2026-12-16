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
    case 'reptile':
      return sp.key === 'plesiosaurus' || sp.key === 'elasmosaurus' || sp.key === 'pliosaurus'
        ? 'paddle'
        : 'wiggle'
    case 'penguin':
      return 'paddle'
    case 'turtle':
      return 'flipper'
    case 'mammal':
      return 'walk'
    case 'octopus':
      return 'octopus'
    case 'squid':
      return sp.body.variant === 'bigfin' ? 'bigfin' : 'trail'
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

export { poseOf } from '../sim/pose'
