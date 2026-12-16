import { DEVONIAN } from './fauna/devonian'
import { CAMBRIAN } from './fauna/cambrian'
import { SPECIES } from './species'
import { bearing } from './expedition'
import type { Fish } from './world'

export const surveyRoutes = { auto: '觀察', fossil: '返程', off: '收起' }
const duration = 3
export const devonianGate = { x: 86, y: -26, angle: 0, kind: -2 }
const idsOf = (defs: typeof CAMBRIAN) =>
  defs.map((d) => SPECIES.findIndex((sp) => sp.key === d.key))
const first = idsOf(CAMBRIAN),
  second = idsOf(DEVONIAN)
export const ancientIds = [...first, ...second]
export class AncientSurvey {
  devonian = false
  get ids() {
    return this.devonian ? second : first
  }
  get era() {
    return this.devonian ? '泥盆紀' : '寒武紀'
  }
  get roster() {
    return this.devonian ? DEVONIAN : CAMBRIAN
  }
  get onward() {
    return !this.devonian && this.complete
  }
  get count() {
    return this.roster.reduce((n, d) => n + Number(this.completed.has(d.key)), 0)
  }
  readonly completed = new Set<string>()
  target?: Fish
  elapsed = 0
  route: keyof typeof surveyRoutes = 'auto'
  get progress() {
    return this.elapsed / duration
  }
  get complete() {
    return this.count === this.ids.length
  }
  get journal() {
    return (
      this.era +
      '觀察 ' +
      this.count +
      '/' +
      this.ids.length +
      ' · ' +
      this.roster.map((d) => (this.completed.has(d.key) ? '✓' : '○') + d.name).join('  ')
    )
  }
  resetTarget() {
    this.target = undefined
    this.elapsed = 0
  }
  restore(keys: string[]) {
    this.completed.clear()
    for (const d of [...CAMBRIAN, ...DEVONIAN]) if (keys.includes(d.key)) this.completed.add(d.key)
    this.resetTarget()
  }
  private near(f: Fish, g: Fish) {
    return Math.hypot(g.x - f.x, g.y - f.y) <= Math.max(13, f.size * 0.94)
  }
  hint(f: Fish, home: string) {
    if (this.route === 'off') return ''
    if (this.route === 'fossil') return home
    if (this.onward)
      return (
        '泥盆紀 ' +
        (Math.hypot(f.x - devonianGate.x, f.y - devonianGate.y) <= 7
          ? '衝刺穿越'
          : bearing(f, devonianGate))
      )
    if (this.complete) return home
    const g = this.target
    if (!g?.alive) return '搜尋古生物…'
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
          !this.ids.includes(g.species) ||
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
    this.completed.add(sp.key)
    this.resetTarget()
    return {
      pearls: this.complete ? 6 : 2,
      label: this.complete ? this.era + '觀察完成 · ' + sp.name : '完成觀察 · ' + sp.name,
    }
  }
}
