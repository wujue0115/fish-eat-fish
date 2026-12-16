import { clamsIn } from './clams'
import { systemAt } from './geo'
import { hoardsIn } from './hoards'
import { hash2 } from './math'
import { MOUND_CELL, moundIn } from './mounds'
import { floorFit } from './placement'
import {
  biomeAt,
  caveBiomeAt,
  column,
  getMapSeed,
  waterBiomeAt,
  waterSpan,
  wreckAt,
  type Biome,
} from './terrain'

// Interior shelter width and height, not a solid collision box.
const forms = {
  branch: [0.87, 1.48, '珊瑚叢'],
  fan: [0.82, 1.55, '海扇'],
  anemone: [0.47, 0.48, '海葵'],
  broadGrass: [0.72, 1.15, '海草'],
  pneumatophores: [1.08, 0.57, '樹根'],
  tubeSponge: [0.47, 1.12, '海綿'],
  tubeWorm: [0.45, 1.09, '管蟲'],
  tuft: [0.25, 0.47, '洞穴草叢'],
  sargassum: [1.4, 1.8, '馬尾藻'],
} as const
type Form = keyof typeof forms
const residents: Partial<Record<Biome, readonly Form[]>> = {
  reef: ['branch', 'anemone', 'branch', 'fan'],
  rocky: ['fan', 'anemone', 'tubeSponge'],
  meadow: ['broadGrass'],
  mangrove: ['pneumatophores'],
  wreck: ['fan', 'tubeSponge'],
  coldcoral: ['branch', 'fan'],
  sponge: ['tubeSponge'],
  vents: ['tubeWorm'],
  seep: ['tubeWorm'],
  slope: ['fan', 'tubeSponge'],
  seacave: ['anemone', 'tubeSponge'],
  glowcave: ['tuft'],
  cave: ['tuft'],
  cavern: ['tuft'],
}
interface Patch {
  x: number
  y: number
  angle: number
  kind: Form
  scale: number
  color: number
}
const cache = new Map<number, Patch[]>()
let seed = NaN

export function patches(cell: number): readonly Patch[] {
  if (seed !== getMapSeed()) {
    cache.clear()
    seed = getMapSeed()
  }
  const hit = cache.get(cell)
  if (hit) return hit
  const list: Patch[] = []
  if (cache.size >= 4096) cache.clear()
  cache.set(cell, list)
  const r = (i: number) => hash2(cell, i, seed + 5621)
  const center = (cell + 0.5) * MOUND_CELL
  if (waterBiomeAt(center, 1) === 'sargassum' && r(0) < 0.7)
    list.push({ x: center, y: -0.25, angle: 0, kind: 'sargassum', scale: 1.22, color: 0xffffff })
  const mound = moundIn(cell)
  const span: [number, number] = [0, 0]
  const grow = (x: number, probe: number, i: number) => {
    const [floor, roof] = waterSpan(x, probe, span)
    const b = roof < 0 ? caveBiomeAt(x, probe) : biomeAt(x)
    const options = residents[b]
    if (
      !options ||
      wreckAt(x) ||
      roof - floor < 4 ||
      list.some((p) => Math.abs(p.x - x) < 3 && Math.abs(p.y - floor) < 4)
    )
      return
    const kind = options[Math.floor(r(i) * options.length)]!
    const sc = (kind === 'anemone' ? 1.4 : 0.87) + r(i + 1) * 0.5
    const radius =
      kind === 'pneumatophores' ? 1.35 : kind === 'branch' || kind === 'fan' ? 0.15 : 0.4
    const fit = floorFit(x, floor, radius * sc, 2.5 * sc)
    if (!fit || Math.abs(fit.slope) > 0.48) return
    if (
      clamsIn(x - 3, x + 3).some((c) => Math.abs(c.y - floor) < 4) ||
      (roof < 0 && hoardsIn(x - 3, x + 3).some((h) => Math.abs(h.y - floor) < 4))
    )
      return
    let color = 0xffffff
    if (kind === 'branch' || kind === 'fan' || kind === 'anemone') {
      const palette =
        b === 'coldcoral'
          ? [0xe8d3bb, 0xffae84, 0xe8aaaa]
          : [0xff946e, 0xe96b86, 0xeeb85e, 0xc996df]
      color = palette[Math.floor(r(i + 2) * palette.length)]!
    } else if (kind === 'tubeSponge') color = 0xd88c68
    list.push({
      x,
      y: floor + fit.lift - 0.08 * sc,
      angle: Math.atan(fit.slope),
      kind,
      scale: sc,
      color,
    })
  }
  const biome = biomeAt(center)
  if (residents[biome]) {
    grow(mound?.x ?? center + (r(1) - 0.5) * 3, -0.1, 10)
    if (biome === 'meadow' || biome === 'reef' || biome === 'mangrove')
      grow(center + ((mound?.x ?? center + (r(1) - 0.5) * 3) < center ? 4.6 : -4.6), -0.1, 20)
  }
  const c = column(center)
  const caveY = c.cave ? (c.floor + c.ceil) / 2 : undefined
  const sys = systemAt(center)
  const room = sys?.nodes.find((n) => n.room && Math.abs(n.x - center) < n.room.rx * 0.75)
  const y = room?.y ?? caveY
  if (y !== undefined && waterSpan(center, y, span)[1] < 0) grow(center, y, 30)
  return list
}

export function shelterAt(x: number, y: number, size: number) {
  if (size > 3.5) return ''
  for (const p of patches(Math.floor(x / MOUND_CELL))) {
    const dx = x - p.x,
      dy = y - p.y
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) continue
    const c = Math.cos(p.angle),
      s = Math.sin(p.angle)
    const [w, h, label] = forms[p.kind]
    const v = (dy * c - dx * s) * (p.kind === 'sargassum' ? -1 : 1)
    if (
      v >= 0 &&
      v + size * 0.12 < h * p.scale &&
      Math.abs(dx * c + dy * s) + size * 0.38 < w * p.scale
    )
      return label
  }
  return ''
}
