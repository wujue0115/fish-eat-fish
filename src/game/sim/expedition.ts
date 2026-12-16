import { biomeHere, BIOME_NAMES, inCave, waterSpan } from './terrain'
import { growthCapAt } from './threat'
import { LEGEND_RULES, type LegendRule } from './legends'
import { hasTrait, SPECIES } from './species'
import type { Fish, World } from './world'
import { PHENOMENON_INFO, type PhenomenonKind } from './phenomena'

type Point = { x: number; y: number }
export type Route = 'auto' | 'food' | 'legend' | 'giant' | 'fossil' | 'off'
export const routes: Record<Route, string> = {
  auto: '推薦',
  food: '獵場',
  legend: '傳說',
  giant: '巨獸',
  fossil: '化石',
  off: '收起',
}
const span: [number, number] = [0, 0]
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
export function bearing(a: Point, b: Point) {
  const angle = Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 4) / Math.PI)
  return distance(a, b) < 4
    ? '就在附近'
    : '→↗↑↖←↙↓↘'[(angle + 8) % 8] + ' ' + Math.round(distance(a, b)) + ' m'
}

export function eligible(rule: LegendRule, f: Fish, w: World) {
  return (
    !w.legendsMet.has(rule.key) &&
    (!rule.lore || w.loreComplete) &&
    rule.biomes.includes(biomeHere(f.x, f.y)) &&
    -f.y >= rule.minDepth &&
    f.size >= 2 * rule.minLength &&
    (!rule.night || w.light < 0.5)
  )
}
export class Expedition {
  route: Route = 'auto'
  clues = new Map<string, Point[]>()
  studied = new Set<string>()
  following = 0
  seconds = 0
  event?: Point & { kind: PhenomenonKind; until: number }
  fall?: Point & { angle?: number; bottom: number; until: number }
  private hints: Record<Route, string> = {
    auto: '',
    food: '',
    giant: '',
    legend: '',
    fossil: '',
    off: '',
  }
  get text() {
    return this.hints[this.route]
  }
  hunt?: { id: number; count: number; last: number }

  private nextSurvey = 0
  private food?: Point
  private destination?: { rule: LegendRule; point: Point }
  private survey(f: Fish, w: World) {
    this.food = undefined
    this.destination = undefined
    let best = Infinity,
      nearest = Infinity
    const rules = LEGEND_RULES.filter(
      (r) =>
        !w.legendsMet.has(r.key) &&
        r.minLength * 2 <= f.size &&
        (!r.lore || w.loreComplete) &&
        (!r.night || w.light < 0.5),
    )
    for (let i = 0; i <= 120; i++) {
      if (Math.ceil(i / 2) * 60 > Math.max(best, nearest)) break
      const x = f.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 60
      const bottom = -waterSpan(x, 0, span)[0] - 8
      if (bottom < 10) continue
      const d = Math.min(bottom, Math.max(10, -f.y, 200 + 40 * ((f.size * 1.2) / 0.65 - 8)))
      for (const depth of new Set([
        d,
        Math.min(bottom, Math.max(210, d)),
        bottom,
        ...rules.map((r) => Math.min(bottom, Math.max(10, r.minDepth + 5))),
      ])) {
        const point = { x, y: -depth }
        const dist = distance(f, point)
        if (dist < best && growthCapAt(x, depth) >= f.size * 1.1) {
          this.food = point
          best = dist
        }
        if (dist >= nearest) continue
        const biome = biomeHere(x, -depth)
        const rule = rules.find((r) => r.minDepth <= depth && r.biomes.includes(biome))
        if (rule) {
          nearest = dist
          this.destination = { rule, point }
        }
      }
    }
  }

  update(w: World, f: Fish, dt: number) {
    if (f.size < 4) return
    if (w.time >= this.nextSurvey) {
      this.survey(f, w)
      this.nextSurvey = w.time + 2
    }
    const openSea = !inCave(f.x, f.y)
    const rule = LEGEND_RULES.find((r) => eligible(r, f, w))
    let legend = w.legendsMet.has('legend-moon-whale')
      ? '探索深海，尋找新的棲地'
      : '夜訪外洋尋找月光下的巨影'
    if (this.destination) {
      const { rule: r, point } = this.destination
      legend =
        BIOME_NAMES[biomeHere(point.x, point.y)] +
        ' · 傳說線索 ' +
        (this.clues.get(r.key)?.length ?? 0) +
        '/3 ' +
        bearing(f, point)
    } else if (w.legendsMet.size === LEGEND_RULES.length) legend = '本局已遇見全部傳說'
    if (rule) {
      const trail = this.clues.get(rule.key) ?? []
      if (trail.length < 3 && trail.every((p) => distance(p, f) >= 25)) {
        trail.push({ x: f.x, y: f.y })
        this.clues.set(rule.key, trail)
      }
      const name = SPECIES.find((s) => s.key === rule.key)?.name
      const left = Math.ceil(25 - Math.min(...trail.map((p) => distance(f, p))))
      legend =
        name +
        ' ' +
        trail.length +
        '/3 · ' +
        (trail.length === 3 ? '留在此區等待預兆' : '離開舊痕跡 ' + left + ' m')
    }
    const giant = w.fish.find(
      (g) =>
        g.alive &&
        g.playerId === null &&
        g.size >= Math.max(16, f.size * 1.2) &&
        hasTrait(SPECIES[g.species]!, 'filter') &&
        !this.studied.has(SPECIES[g.species]!.key) &&
        distance(f, g) < g.size + 45,
    )
    if (giant?.id !== this.following) {
      this.seconds = 0
      this.following = giant?.id ?? 0
    }
    let follow = '在外洋尋找大型濾食生物'
    if (giant) {
      const sp = SPECIES[giant.species]!
      if (distance(f, giant) < giant.size * 0.6 + 6) this.seconds += dt
      follow = '伴游' + sp.name + ' ' + Math.floor(this.seconds) + '/8 秒 ' + bearing(f, giant)
      if (this.seconds >= 8) {
        this.studied.add(sp.key)
        w.rewardExplorer(f, 2, '完成伴游 · ' + sp.name)
      }
    }
    const net = w.trawl
    const trawl =
      net &&
      (net.inside(f)
        ? '網內覓食 · 往' + (net.dir > 0 ? '右' : '左') + '游出網口'
        : '遠洋漁船 · 拖網入口 ' + bearing(f, net))
    const food =
      trawl ||
      (this.food
        ? BIOME_NAMES[biomeHere(this.food.x, this.food.y)] + '獵場 ' + bearing(f, this.food)
        : '向外海深處尋找大型獵物')
    const event =
      this.event && this.event.until > w.time
        ? PHENOMENON_INFO[this.event.kind].name + ' ' + bearing(f, this.event)
        : ''
    if (this.fall)
      follow =
        (this.fall.y > this.fall.bottom ? '跟隨下沉的鯨體 ' : '鯨落覓食 ') + bearing(f, this.fall)
    const fossil = w.trail.hint(f)
    const auto =
      !openSea && !rule
        ? '洞窟內請循原路回到外海'
        : this.fall || giant
          ? follow
          : trawl ||
            event ||
            (f.size >= 8 && !w.trail.unlocked && !rule
              ? fossil
              : rule
                ? legend
                : f.size >= growthCapAt(f.x, -f.y) * 0.92
                  ? food
                  : legend)
    const prey = w.fish.find((g) => g.id === this.hunt?.id && g.alive)
    if (prey && this.hunt && w.time - this.hunt.last < 20)
      follow = SPECIES[prey.species]!.name + ' · 尾擊 ' + this.hunt.count + '/3 ' + bearing(f, prey)
    else if (!giant && !this.fall && f.size >= 6) {
      const target = w.fish.find((g) => this.canHunt(f, g) && distance(f, g) < 80)
      if (target) follow = '衝刺撞尾 · ' + SPECIES[target.species]!.name + ' ' + bearing(f, target)
    }
    this.hints = { auto, food, legend, giant: follow, fossil, off: '' }
  }
  canHunt(f: Fish, g: Fish) {
    const sp = SPECIES[g.species]!
    return (
      g.alive &&
      g.playerId === null &&
      sp.hunter &&
      !sp.legend &&
      !hasTrait(sp, 'filter') &&
      g.size >= Math.max(8, f.size * 1.1) &&
      g.size <= f.size * 1.8
    )
  }
}
