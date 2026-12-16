import { fitsWater } from './placement'
import { biomeHere, waterSpan } from './terrain'
import { SPECIES, sizeAt } from './species'
import type { Fish, World } from './world'

export const NET_LENGTH = 22
export const NET_Y = -14
export const netRadius = (x: number) => 7 + (4.5 * x) / NET_LENGTH
const span: [number, number] = [0, 0]
const schools = ['sardine', 'mackerel', 'jack-mackerel', 'tuna'].map((k) =>
  SPECIES.findIndex((s) => s.key === k),
)

// x 是網口，船往正方向拖，網袋在後面。正負方向共用同一個局部座標。
export class Trawl {
  readonly y = NET_Y
  readonly catchIds = new Set<number>()
  age = 0
  previous: number
  constructor(
    public x: number,
    readonly dir: number,
  ) {
    this.previous = x
  }
  private local(x: number) {
    return (x - this.x) * this.dir
  }
  inside(f: Fish) {
    const u = this.local(f.x)
    return u <= 0 && u >= -NET_LENGTH && Math.abs(f.y - this.y) <= netRadius(u)
  }
  separates(a: Fish, b: Fish) {
    return this.inside(a) !== this.inside(b)
  }
  stock(w: World, rng: () => number) {
    for (let i = 0; i < 24; i++) {
      const species = schools[i % schools.length]!
      const u = -20 + (i % 8) * 2.25 + rng() * 1.5
      const y = this.y + (Math.floor(i / 8) - 1 + (rng() - 0.5) * 0.7) * netRadius(u) * 0.56
      const x = this.x + u * this.dir
      const size = Math.min(2.4, sizeAt(SPECIES[species]!, rng()))
      if (!fitsWater(x, y, size * 0.56, size * 0.25)) continue
      const f = w.spawnFish(species, x, y, size, this.dir)
      this.catchIds.add(f.id)
    }
  }
  // 移動中的網壁，依上一幀所在側推回。船頭方向保留整個開口。
  constrain(f: Fish) {
    const px = (f.px - this.previous) * this.dir,
      py = f.py - this.y
    let u = this.local(f.x),
      v = f.y - this.y
    const caught = this.catchIds.has(f.id)
    const r = Math.min(1.8, f.size * 0.17)
    if (!caught && (u > 28 || u < -NET_LENGTH - 5 || Math.abs(v) > 24)) return
    if (u > 6 && u < 26 && f.y > -1.7 - r && f.y < 1) {
      f.y = -1.7 - r
      f.vy = Math.min(f.vy, 0)
      return
    }
    if (caught || (px <= 0 && px >= -NET_LENGTH && Math.abs(py) <= netRadius(px))) {
      if (caught && u > -1) {
        u = -1
        f.vx = -this.dir
      }
      if (u > 0) return
      if (u < -NET_LENGTH + r) {
        u = -NET_LENGTH + r
        f.vx = this.dir * 2
      }
      const h = netRadius(u) - r
      if (Math.abs(v) > h) {
        f.vy = -Math.sign(v)
        v = Math.sign(v) * h
      }
    } else {
      if (u > 0) return
      if (px < -NET_LENGTH) {
        if (Math.abs(v) > netRadius(-NET_LENGTH) + r || u < -NET_LENGTH - r) return
        u = -NET_LENGTH - r
      } else if (u >= -NET_LENGTH) {
        if (px > 0 && Math.abs(v) < netRadius(u) - r) return
        const limit = netRadius(u) + r
        if (Math.abs(v) >= limit) return
        v = (Math.sign(py) || 1) * limit
        f.vy = 0
      } else return
    }
    f.x = this.x + this.dir * u
    f.y = this.y + v
  }
}

export function offshore(x: number) {
  const b = biomeHere(x, -10)
  return (b === 'ocean' || b === 'sargassum') && waterSpan(x, 0, span)[0] < -36
}
export function trawlLane(x: number, dir: number) {
  for (let i = -26; i <= 30; i += 2) if (!offshore(x + i * dir)) return false
  return true
}
