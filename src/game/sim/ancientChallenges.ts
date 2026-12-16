import { bearing } from './expedition'
import { nearestRegion, regions } from './lostSea'
import { waterSpan } from './terrain'
import type { Fish } from './world'

const names = ['海床巡查', '泰坦魚隨行', '利茲魚伴游', '峽谷往返']
const span: [number, number] = [0, 0]
export type ProcessionKind = 'migration' | 'hunt' | 'passage'
export interface Procession {
  members: Fish[]
  kind: ProcessionKind
  until: number
  direction: number
  depth: number
  origin: number
}

export class AncientChallenges {
  readonly cleared = new Set<number>()
  private region = -1
  private start?: number
  private seconds = 0
  private distance = 0
  private floor = 0
  private descended = false
  subject?: Fish
  get progress() {
    return this.seconds / (this.region === 1 ? 4 : 6)
  }
  get journal() {
    return names.map((n, i) => (this.cleared.has(i) ? '✓' : '○') + n).join(' ')
  }
  reset() {
    this.region = -1
    this.start = undefined
    this.seconds = 0
    this.distance = 0
    this.descended = false
    this.subject = undefined
  }
  restore(ids: number[]) {
    this.reset()
    this.cleared.clear()
    for (const id of ids)
      if (Number.isInteger(id) && id >= 0 && id < names.length) this.cleared.add(id)
  }
  hint(f: Fish, area: number) {
    if (this.cleared.has(area)) {
      let best = Infinity,
        label = '四區挑戰完成'
      for (let i = 0; i < names.length; i++) {
        if (this.cleared.has(i)) continue
        const x = nearestRegion(f.x, i)
        if (Math.abs(f.x - x) < best) {
          best = Math.abs(f.x - x)
          label = regions[i] + ' ' + bearing(f, { x, y: -24 })
        }
      }
      return label
    }
    if (area === 0)
      return this.start === undefined
        ? '靠近海床 ↓ ' + Math.round(Math.abs(f.y - this.floor)) + ' m'
        : '沿海床游 ' + Math.floor(this.distance) + '/40 m'
    if (area === 3)
      return this.descended
        ? '返回 80 m 以淺 ↑'
        : '下潛至 500 m ' + bearing(f, { x: nearestRegion(f.x, 3), y: -500 })
    const name = area === 1 ? '泰坦魚' : '利茲魚'
    if (!this.subject?.alive)
      return f.y < -85 ? '上浮至 30 m 等候 ↑' : '等候' + name + '通過 · 水深 30 m'
    if (this.seconds === 0) return name + ' ' + bearing(f, this.subject)
    return name + '伴游 ' + Math.floor(this.seconds * 10) / 10 + '/' + (area === 1 ? 4 : 6) + ' 秒'
  }
  update(f: Fish, area: number, dt: number, event?: Procession) {
    if (this.region !== area || !f.alive) this.reset()
    if (!f.alive) return
    this.region = area
    if (this.cleared.has(area)) return
    if (area === 0) {
      this.floor = waterSpan(f.x, f.y, span)[0]
      if (f.y - this.floor > Math.max(12, f.size * 0.8)) {
        this.start = undefined
        this.distance = 0
        return
      }
      this.start ??= f.x
      this.distance = Math.abs(f.x - this.start)
      if (this.distance < 40) return
    } else if (area === 3) {
      if (f.y <= -500) this.descended = true
      if (!this.descended || f.y < -80) return
    } else {
      const matching =
        event?.origin === area && event.kind === (area === 1 ? 'migration' : 'passage')
      let best = Infinity
      this.subject = undefined
      if (matching)
        for (const g of event.members) {
          if (!g.alive) continue
          const d = Math.hypot(f.x - g.x, f.y - g.y)
          if (d < best) {
            best = d
            this.subject = g
          }
        }
      const near = this.subject && best <= Math.max(22, (f.size + this.subject.size) * 0.5 + 9)
      this.seconds = near ? this.seconds + dt : 0
      if (this.progress + 1e-8 < 1) return
    }
    this.cleared.add(area)
    this.reset()
    return names[area]
  }
}
