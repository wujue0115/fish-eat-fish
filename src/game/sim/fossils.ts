import {
  biomeAt,
  caveBiomeAt,
  column,
  getMapSeed,
  hasRoof,
  waterSpan,
  wreckAt,
  type Biome,
} from './terrain'
import { fitsWater, floorFit } from './placement'
import { hash2 } from './math'
import type { Fish } from './world'

export const fossils = [
  '三葉蟲',
  '菊石',
  '遠古魚頭骨',
  '巨型鯊齒',
  '巨型脊椎骨',
  '海生爬行類',
  '遠古甲殼',
] as const
export const required = 5
const deposits: Partial<Record<Biome, number[]>> = {
  rocky: [0, 1],
  cave: [0, 2],
  crystal: [0, 2],
  seacave: [0, 2],
  cavern: [2],
  undersea: [2],
  icecave: [2],
  glowcave: [2],
  slope: [1, 5],
  coldcoral: [1],
  sponge: [1],
  sand: [3],
  hadal: [3, 5],
  plain: [4],
  whalefall: [4],
  vents: [6],
  lavatube: [6],
  bluehole: [1, 5],
  seep: [4, 6],
}
export type Site = { x: number; y: number; kind: number; angle: number }
export type Passage = { stage?: number; devonian?: boolean; seed: number; x: number; y: number }
const storageKey = 'fish-eat-fish:fossils-v1'
export class FossilTrail {
  found = new Set<number>()
  unlocked = false
  witnessedMigration = false
  naturalist = false
  get badges() {
    return (
      (this.witnessedMigration ? '　✦ 遷徙目擊者' : '') +
      (this.naturalist ? '　✦ 失落之海博物家' : '')
    )
  }
  passage?: Passage
  sites: Site[] = []
  gate?: Site
  private origin = Infinity
  private cursor = 0
  private seed = NaN
  private span: [number, number] = [0, 0]
  read() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      if (Array.isArray(data?.found))
        for (const k of data.found) if (Number.isInteger(k) && fossils[k]) this.found.add(k)
      this.witnessedMigration = data?.witnessedMigration === true
      this.naturalist = data?.naturalist === true
      this.unlocked = data?.unlocked === true && this.found.size >= required
    } catch {
      /* storage unavailable */
    }
  }
  save() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          found: [...this.found],
          unlocked: this.unlocked,
          witnessedMigration: this.witnessedMigration,
          naturalist: this.naturalist,
        }),
      )
      return true
    } catch {
      return false
    }
  }
  get journal() {
    return (
      '化石 ' +
      this.found.size +
      '/7 · ' +
      (this.unlocked ? '失落之海已解鎖' : '任選 5 種') +
      this.badges +
      '\n' +
      fossils.map((s, i) => (this.found.has(i) ? '✓' : '○') + s).join('  ')
    )
  }
  canEnter(size: number) {
    return size >= 14 && this.found.size >= required
  }
  collect(site: Site, f: Fish) {
    if (
      Math.abs(f.x - site.x) > Math.max(4, f.size * 0.54) ||
      f.size < 8 ||
      !fossils[site.kind] ||
      this.found.has(site.kind) ||
      this.passage
    )
      return false
    if (Math.hypot(f.x - site.x, f.y - site.y) > Math.max(4, f.size * 0.54)) return false
    // Do not collect through a roof or the other side of a thin pillar.
    for (let i = 1; i < 10; i++) {
      const x = f.x + ((site.x - f.x) * i) / 10,
        y = f.y + ((site.y - f.y) * i) / 10
      const [lo, hi] = waterSpan(x, y, this.span)
      if (y < lo || y > hi) return false
    }
    this.found.add(site.kind)
    return true
  }
  // Survey a few deterministic columns per tick, with a bounded cache.
  survey(f: Fish) {
    if (f.size < 8 && !this.passage) return
    const cell = Math.round(f.x / 48)
    if (this.seed !== getMapSeed()) {
      this.seed = getMapSeed()
      this.sites = []
      this.gate = undefined
      this.origin = Infinity
    }
    if (this.passage) {
      this.gate = { x: 0, y: -24, angle: 0, kind: -1 }
      return
    }
    if (Math.abs(cell - this.origin) > 8) {
      this.origin = cell
      this.cursor = 0
      this.sites = this.sites.filter((p) => Math.abs(p.x - f.x) < 16000)
    }
    for (let n = 0; n < 3 && this.cursor < 640; n++) {
      const i = this.cursor++,
        k = this.origin + (i % 2 ? 1 : -1) * Math.ceil(i / 2)
      const x = k * 48 + hash2(k, 1, this.seed) * 16
      if (wreckAt(x)) continue
      const floor = waterSpan(x, 0, this.span)[0]
      const biome = biomeAt(x)
      if (
        floor < -90 &&
        ['slope', 'bluehole', 'hadal', 'coldcoral', 'sponge'].includes(biome) &&
        (!this.gate || Math.abs(x - f.x) < Math.abs(this.gate.x - f.x)) &&
        fitsWater(x, floor + 20, 12, 12)
      )
        this.gate = { x, y: floor + 20, kind: -1, angle: 0 }
      if (this.sites.some((s) => s.x === x)) continue
      const c = column(x)
      const cave = hasRoof(c) && c.ceil - c.floor > 14
      const y = cave ? c.floor : floor
      const choices = deposits[cave ? caveBiomeAt(x, y + 2) : biome]
      if (!choices || y > -10) continue
      const kind = choices[Math.floor(hash2(k, 2, this.seed) * choices.length)]!
      const fit = floorFit(x, y, 1.2, 2.5)
      if (!fit || !fitsWater(x, y + 5, 4, 2.5)) continue
      this.sites.push({ x, y: y + fit.lift, kind, angle: Math.atan(fit.slope) })
    }
  }
  hint(f: Fish, locate = false) {
    if (f.size < 8 && !this.passage) return '體長 4 m 開始尋找化石'
    const distance = (p: Site) => Math.hypot(f.x - p.x, f.y - p.y)
    const bearing = (p: Site) =>
      '→↗↑↖←↙↓↘'[(Math.round((Math.atan2(p.y - f.y, p.x - f.x) * 4) / Math.PI) + 8) % 8] +
      ' ' +
      Math.round(distance(p)) +
      ' m'
    if (this.passage || this.found.size >= required || locate) {
      if (!this.passage && f.size < 12) return '化石已足夠 · 6 m 定位裂谷'
      if (!this.gate) return '搜尋遠古裂谷…'
      const name = this.passage ? '返回現代' : f.size < 14 ? '裂谷 · 7 m 進入' : '遠古裂谷'
      return (
        name +
        ' ' +
        (distance(this.gate) < 7 && (this.passage || this.canEnter(f.size))
          ? '衝刺穿越'
          : bearing(this.gate))
      )
    }
    let target: Site | undefined
    for (const s of this.sites)
      if (!this.found.has(s.kind) && (!target || distance(s) < distance(target))) target = s
    return (
      this.found.size +
      '/5 ' +
      (target ? fossils[target.kind] + ' ' + bearing(target) : '搜尋化石中…')
    )
  }
}
