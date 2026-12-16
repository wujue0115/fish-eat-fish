import { expect, it } from 'vitest'
import { fossilGeometry, lostGarden } from '../lostGardens'
import { hash2 } from '../../sim/math'
import { regionWidth } from '../../sim/lostSea'

const reefs = ['archaeocyath', 'layerReef', 'saucer', 'rudist']
function sample(x: number, seed = 0) {
  const result: string[] = []
  lostGarden(
    x,
    (i) => hash2(seed, i, 537),
    (piece, px, z, size) => {
      if (!Number.isFinite(px + z + size) || size <= 0 || (piece !== 'gravel' && z >= 0))
        throw Error(piece)
      if (reefs.includes(piece)) result.push(piece)
    },
  )
  return result
}
it.each([0, 1, 2, 3])('keeps bank %i distinct and mixes only adjacent colonies', (i) => {
  const x = (i - 4) * regionWidth
  expect(sample(x)).toEqual(Array(18).fill(reefs[i]))
  const edge = x + regionWidth / 2
  const mixed = Array.from({ length: 10 }, (_, seed) => sample(edge, seed)).flat()
  expect(new Set(mixed)).toEqual(new Set([reefs[i], reefs[(i + 1) % 4]]))
  expect(sample(edge)).toEqual(sample(edge))
  const geo = fossilGeometry(i)
  for (const key of ['position', 'normal', 'color', 'aGlow', 'aTip']) {
    const attr = geo.getAttribute(key)
    expect(attr.count).toBe(geo.getAttribute('position').count)
    expect(attr.array.every(Number.isFinite)).toBe(true)
  }
  expect(geo.index!.count / 3).toBeLessThan(300)
  geo.dispose()
})
