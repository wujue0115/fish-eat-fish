import { systemAt } from '../sim/geo'
import { caveBounds, waterSpan } from '../sim/terrain'
import { smoothstep } from '../sim/math'

export interface Opening {
  x: number
  y: number
  strength: number
}

// 從洞內朝入口取樣，遇到洞頂、岩島或地板即停止。只影響畫面，不改遊戲的黑暗判定。
export function openingLight(x: number, y: number, spanAt = waterSpan): Opening | null {
  if (y < -130) return null
  const sys = systemAt(x)
  const bounds = sys ? null : caveBounds(x)
  if (!sys && !bounds) return null
  let target = x
  let distance = 48
  if (sys) {
    for (const node of sys.nodes) {
      if (node.kind !== 'entrance') continue
      const d = Math.hypot(node.x - x, node.y - y)
      if (d < distance) {
        distance = d
        target = node.x
      }
    }
  } else if (bounds) {
    target = x - bounds.x0 < bounds.x1 - x ? bounds.x0 : bounds.x1
    distance = Math.abs(target - x)
  }
  if (distance >= 48) return null
  return traceOpening(x, y, target, spanAt)
}

export function traceOpening(
  x: number,
  y: number,
  target: number,
  spanAt: typeof waterSpan,
): Opening | null {
  const span: [number, number] = [0, 0]
  const dir = target < x ? -1 : 1
  // 斜向上尋找通到海面的水柱，水平通道也保留較弱的散射光。
  for (const slope of [0.48, 0.08]) {
    for (let i = 0; i <= Math.min(48, Math.ceil(Math.abs(target - x)) + 2); i++) {
      const px = x + dir * i
      const py = y + i * slope
      const [lo, hi] = spanAt(px, py, span)
      if (py <= lo || py >= hi) break
      if (hi === 0) {
        return {
          x: px,
          y: py,
          strength:
            (1 - smoothstep(6, 48, i)) * (1 - smoothstep(18, 130, -py)) * (slope > 0.1 ? 1 : 0.65),
        }
      }
    }
  }
  return null
}
