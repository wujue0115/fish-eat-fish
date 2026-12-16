import { expect, it } from 'vitest'
import { BedShadows } from '../seabed'
import { BIOME_NAMES } from '../../sim/terrain'
import { BIOME_LOOKS, LookBlend } from '../biomeLook'
import {
  moundGeometry,
  softCoralGeometry,
  plateCoralGeometry,
  ribbonGrassGeometry,
  ribbonKelpGeometry,
  withTip,
} from '../plants'
import {
  breathingRoots,
  cavePillarGeometry,
  mangroveBank,
  mangroveLitter,
  mangroveCrown,
  ROOT_DEPTH,
  mangroveGeometry,
  rockGeometry,
  sargassumGeometry,
} from '../props'

it('造景模型的頂點、法線、色彩和發光資訊完整', () => {
  for (const g of [
    withTip(cavePillarGeometry(), 0),
    moundGeometry(),
    softCoralGeometry(39, { colony: true }),
    plateCoralGeometry(3),
    ribbonGrassGeometry(47, 0.61, 0.27),
    ribbonGrassGeometry(71, 1.55, -0.18),
    withTip(mangroveGeometry(28)),
    withTip(mangroveBank()),
    withTip(mangroveBank(234)),
    withTip(mangroveLitter()),
    withTip(mangroveCrown(28)),
    withTip(breathingRoots()),
    withTip(rockGeometry(13, false)),
    withTip(sargassumGeometry(5)),
    ...[7, 13, 20].map((h) => ribbonKelpGeometry(h, 11)),
  ]) {
    const count = g.getAttribute('position').count
    expect(count).toBeGreaterThan(0)
    for (const name of ['position', 'normal', 'color', 'aGlow', 'aTip']) {
      const attr = g.getAttribute(name)
      expect(attr.count).toBe(count)
      expect(attr.array.every(Number.isFinite)).toBe(true)
    }
    g.dispose()
  }
})

it('巨藻錨定海床，浮囊和側葉保留水面淨空', () => {
  for (const [h, seed] of [
    [7, 11],
    [13, 23],
    [20, 37],
  ] as const) {
    const g = ribbonKelpGeometry(h, seed)
    g.computeBoundingBox()
    expect(g.boundingBox!.min.y).toBeLessThan(0.1)
    expect(g.boundingBox!.max.y).toBeGreaterThanOrEqual(h)
    expect(g.boundingBox!.max.y).toBeLessThan(h + 1)
    g.dispose()
  }
})

it('每個生態域均有水色，跨區混色後保有正的能見距離', () => {
  expect(Object.keys(BIOME_LOOKS).sort()).toEqual(Object.keys(BIOME_NAMES).sort())
  const blend = new LookBlend()
  for (const look of Object.values(BIOME_LOOKS)) {
    expect(look.tint).toBeGreaterThan(0)
    blend.approach(look, 0.6)
    expect(blend.clarity).toBeGreaterThan(0)
    expect(blend.water.toArray().every(Number.isFinite)).toBe(true)
  }
})

it('接地陰影隨區塊平移，重疊不加黑，重建時清空', () => {
  const shadows = new BedShadows()
  const pixels = shadows.map.image.data as Uint8Array
  shadows.reset(0)
  shadows.stamp(2, -3, 1.5)
  const first = pixels.slice()
  expect(first.some((n) => n > 0)).toBe(true)
  shadows.stamp(2, -3, 1.5)
  expect(pixels.every((v, i) => v === first[i])).toBe(true)
  shadows.reset(28000)
  expect(pixels.every((n) => n === 0)).toBe(true)
  shadows.stamp(28002, -3, 1.5)
  expect(pixels.every((v, i) => v === first[i])).toBe(true)
  shadows.map.dispose()
})

it('紅樹的根與樹冠在水線交疊，根腳埋進泥灘', () => {
  for (const seed of [3, 28]) {
    const trunk = mangroveGeometry(seed)
    const crown = mangroveCrown(seed)
    trunk.computeBoundingBox()
    crown.computeBoundingBox()
    expect(trunk.boundingBox!.min.y).toBeLessThan(-ROOT_DEPTH)
    expect(trunk.boundingBox!.max.y).toBeGreaterThan(0)
    expect(crown.boundingBox!.min.y).toBeLessThan(0)
    expect(crown.boundingBox!.max.y).toBeGreaterThan(4)
    trunk.dispose()
    crown.dispose()
  }
})

it('遠岸變體保留不同的根系輪廓，換區後仍按種子重建', () => {
  const a = mangroveBank(81)
  const b = mangroveBank(234)
  const again = mangroveBank(81)
  const vertices = a.getAttribute('position').array
  const repeated = again.getAttribute('position').array
  const other = b.getAttribute('position').array
  expect(vertices.length).toBe(repeated.length)
  expect(vertices.every((v, i) => v === repeated[i])).toBe(true)
  expect(vertices.some((v, i) => v !== other[i])).toBe(true)
  for (const g of [a, b, again]) g.dispose()
})
