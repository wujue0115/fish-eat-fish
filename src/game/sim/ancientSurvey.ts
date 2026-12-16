import { AncientChallenges } from './ancientChallenges'
import { secondWave } from './fauna/lostSea2'
import { bankFauna } from './fauna/lostSea'
import { regions, regionAt, nearestRegion } from './lostSea'
import { JURASSIC, CRETACEOUS } from './fauna/mesozoic'
import { DEVONIAN } from './fauna/devonian'
import { CAMBRIAN } from './fauna/cambrian'
import { SPECIES } from './species'
import { bearing } from './expedition'
import type { Fish } from './world'

export const surveyRoutes = { auto: '觀察', giant: '挑戰', fossil: '返程', off: '收起' }
const duration = 3

const idsOf = (defs: typeof CAMBRIAN) =>
  defs.map((d) => SPECIES.findIndex((sp) => sp.key === d.key))

const rosters = [CAMBRIAN, DEVONIAN, JURASSIC, CRETACEOUS].map((defs, i) => [
  ...defs,
  ...bankFauna[i]!,
  ...secondWave[i]!,
])
export const indices = rosters.map(idsOf)
export const ancientIds = indices.flat()
export class AncientSurvey {
  readonly challenges = new AncientChallenges()
  region = 0
  get ids() {
    return indices[this.region]!
  }
  get era() {
    return regions[this.region]!
  }
  countIn(region: number) {
    return rosters[region]!.reduce((n, d) => n + Number(this.completed.has(d.key)), 0)
  }
  get count() {
    return this.countIn(this.region)
  }
  readonly visited = new Set<number>()
  readonly completed = new Set<string>()
  target?: Fish
  elapsed = 0
  route: keyof typeof surveyRoutes = 'auto'
  get subject() {
    return this.route === 'giant' ? this.challenges.subject : this.target
  }
  get progress() {
    if (this.route === 'giant') return this.challenges.progress
    return this.elapsed / duration
  }
  get complete() {
    return this.completed.size === ancientIds.length
  }
  get journal() {
    return (
      this.challenges.journal +
      '　失落之海 · ' +
      this.completed.size +
      '/' +
      ancientIds.length +
      ' · ' +
      regions.map((name, i) => name + ' ' + this.countIn(i) + '/' + rosters[i]!.length).join('　') +
      '　' +
      rosters[this.region]!.map((d) => (this.completed.has(d.key) ? '✓' : '○') + d.name).join(' ')
    )
  }
  resetTarget() {
    this.target = undefined
    this.elapsed = 0
  }
  restore(keys: string[]) {
    this.completed.clear()
    for (const d of rosters.flat()) if (keys.includes(d.key)) this.completed.add(d.key)
    this.resetTarget()
  }
  private near(f: Fish, g: Fish) {
    return (
      Math.hypot(g.x - f.x, g.y - f.y) <=
      Math.max(13, f.size * 0.94, g.size * 0.5 + f.size * 0.5 + 5)
    )
  }
  hint(f: Fish, home: string) {
    if (this.route === 'off') return ''
    if (this.route === 'fossil') return home
    if (this.route === 'giant') return this.challenges.hint(f, this.region)
    if (this.complete) return home
    const g = this.target
    if (!g?.alive) {
      if (this.count < this.ids.length) return '搜尋古生物…'
      let best = Infinity,
        label = ''
      for (let i = 0; i < 4; i++) {
        if (this.countIn(i) === indices[i]!.length) continue
        const x = nearestRegion(f.x, i)
        if (Math.abs(x - f.x) < best) {
          best = Math.abs(x - f.x)
          label = regions[i] + ' ' + bearing(f, { x, y: -24 })
        }
      }
      return label
    }
    const name = SPECIES[g.species]!.name
    if (!this.near(f, g)) return name + ' ' + bearing(f, g)
    return (
      name +
      ' · ' +
      (f.boosting ? '放開衝刺' : '觀察 ' + Math.floor((this.elapsed / duration) * 100) + '%')
    )
  }
  // Keep the same individual in focus while following it, even if another crosses its path.
  update(f: Fish, fish: Fish[], dt: number) {
    this.region = regionAt(f.x)
    if (this.complete || this.route !== 'auto' || !f.alive) {
      this.resetTarget()
      return
    }
    if (!this.target?.alive || !this.near(f, this.target)) {
      this.resetTarget()
      let best = Infinity
      for (const g of fish) {
        if (
          !g.alive ||
          g.playerId !== null ||
          !ancientIds.includes(g.species) ||
          this.completed.has(SPECIES[g.species]!.key)
        )
          continue
        const d = Math.hypot(g.x - f.x, g.y - f.y)
        if (d < best) {
          this.target = g
          best = d
        }
      }
    }
    const g = this.target
    if (!g || !this.near(f, g) || f.boosting) {
      this.elapsed = 0
      return
    }
    this.elapsed += dt
    if (this.elapsed + 1e-8 < duration) return
    const sp = SPECIES[g.species]!
    const origin = indices.findIndex((ids) => ids.includes(g.species))
    this.completed.add(sp.key)
    const count = this.countIn(origin)
    const done = count === indices[origin]!.length
    this.resetTarget()
    return {
      pearls: count === 3 ? 6 : count === 5 ? 4 : done ? 6 : 2,
      label: this.complete
        ? '失落之海全觀察 · ' + sp.name
        : done
          ? regions[origin] + '觀察完成 · ' + sp.name
          : '完成觀察 · ' + sp.name,
    }
  }
}
