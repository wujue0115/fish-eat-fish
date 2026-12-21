import { faultAt, FAULT_DEPTH, SHAFT_X, SHAFT_DEPTH, MOUTH, TUNNEL_Y } from './fault'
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
export type Site = { scale?: number; x: number; y: number; kind: number; angle: number }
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
  // Direction changes at the bottom of the shaft and again at each side mouth.
  galleryHint(f: Fish) {
    if (!this.passage) return ''
    const dx = Math.abs(f.x - SHAFT_X)
    if (dx > MOUTH + 24 || f.y > -350) return ''
    if (dx < 32 && f.y > TUNNEL_Y + 10) return '下潛至岩壁底部的洞口'
    if (dx < MOUTH - 6)
      return dx < 12 ? '沿洞穴往左或右游' : f.x > SHAFT_X ? '沿岩頂往右游' : '沿岩頂往左游'
    return '沿洞口上浮，游出遠古海床'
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
      this.gate = { x: SHAFT_X, y: -SHAFT_DEPTH, angle: 0, kind: -1 }
      return
    }
    this.gate = { x: faultAt(f.x), y: -FAULT_DEPTH, kind: -1, angle: 0 }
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
      if (this.sites.some((s) => s.x === x)) continue
      const c = column(x)
      const cave = hasRoof(c) && c.ceil - c.floor > 14
      const y = cave ? c.floor : floor
      const choices = deposits[cave ? caveBiomeAt(x, y + 2) : biome]
      if (!choices || y > -10) continue
      const kind = choices[Math.floor(hash2(k, 2, this.seed) * choices.length)]!
      const larger = floorFit(x, y, 1.8, 3.75)
      const fit = larger ?? floorFit(x, y, 1.2, 2.5)
      if (!fit || !fitsWater(x, y + 5, 4, 2.5)) continue
      this.sites.push({
        scale: larger ? 1.5 : 1,
        x,
        y: y + fit.lift,
        kind,
        angle: Math.atan(fit.slope),
      })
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
    if (
      !this.passage &&
      this.gate &&
      Math.abs(f.x - this.gate.x) < 80 &&
      f.y < -3800 &&
      !this.canEnter(f.size)
    )
      return '上升流阻擋 · 需 7 m 與 5 種化石'
    if (this.passage || this.found.size >= required || locate) {
      if (!this.passage && f.size < 12) return '化石已足夠 · 6 m 定位斷層'
      if (!this.gate) return '搜尋遠古斷層…'
      const dx = f.x - this.gate.x
      if (this.passage) {
        if (Math.abs(dx) < 18)
          return f.y > -SHAFT_DEPTH ? '下潛至水道後折返' : '返回現代 · 沿上升流上浮'
        const side = Math.sign(dx)
        const outside = Math.abs(dx) > MOUTH + 18
        const via = f.y > TUNNEL_Y + 10 || outside ? MOUTH : 0
        return (
          '返程水道 ' +
          bearing({ ...this.gate, x: SHAFT_X + side * via, y: outside ? -322 : TUNNEL_Y })
        )
      }
      const name = f.size < 14 ? '斷層 · 7 m 進入' : '遠古斷層'
      if (Math.abs(dx) < 40) return name + ' ↓ ' + Math.max(0, Math.round(f.y + FAULT_DEPTH)) + ' m'
      return name + ' ' + bearing({ ...this.gate, y: Math.max(f.y, -100) })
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
