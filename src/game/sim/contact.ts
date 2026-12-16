import { circles, CONTACT_SCALE } from './contactData'
import { initialPose, poseOf } from './pose'
import { SPECIES } from './species'
import { snoutReach } from './bodyShape'
import type { Fish } from './world'

// 在同一模擬步中，同一條魚可能被多個捕食者查詢；僅在姿勢或尺寸變動後更新相對座標。
class Hull {
  readonly points: Float64Array
  front = -Infinity
  pitch = NaN
  yaw = NaN
  size = NaN
  puff = NaN
  left = 0
  right = 0
  bottom = 0
  top = 0
  constructor(readonly local: number[]) {
    this.points = new Float64Array(local.length)
    for (let i = 0; i < local.length; i += 3)
      this.front = Math.max(this.front, local[i]! + local[i + 2]!)
  }
}
const cache = new WeakMap<Fish, Hull>()

export function hull(f: Fish) {
  const sp = SPECIES[f.species]!
  const ball = f.puff >= 0.5 && circles[sp.key + '-inflated']
  const local = ball || circles[sp.key]!
  let h = cache.get(f)
  if (!h || h.local !== local) {
    h = new Hull(local)
    cache.set(f, h)
  }
  const { pitch, yaw } = f.pose ?? initialPose(f, poseOf(sp))
  if (h.pitch === pitch && h.yaw === yaw && h.size === f.size && h.puff === f.puff) return h
  h.pitch = pitch
  h.yaw = yaw
  h.size = f.size
  h.puff = f.puff
  const scale = (f.size * (ball ? 0.85 + 0.15 * f.puff : 1)) / CONTACT_SCALE
  const stretch = ball ? 1 : 1 + f.puff * 0.9
  const side = Math.cos(yaw)
  const c = Math.cos(pitch),
    s = Math.sin(pitch)
  h.left = h.bottom = Infinity
  h.right = h.top = -Infinity
  for (let i = 0; i < local.length; i += 3) {
    const z = local[i]! * scale,
      v = local[i + 1]! * scale * stretch
    const x = (z * c - v * s) * side,
      y = z * s + v * c,
      r = local[i + 2]! * scale
    h.points[i] = x
    h.points[i + 1] = y
    h.points[i + 2] = r
    h.left = Math.min(h.left, x - r)
    h.right = Math.max(h.right, x + r)
    h.bottom = Math.min(h.bottom, y - r)
    h.top = Math.max(h.top, y + r)
  }
  return h
}

function overlaps(h: Hull, x: number, y: number, r: number) {
  if (x + r <= h.left || x - r >= h.right || y + r <= h.bottom || y - r >= h.top) return false
  for (let i = 0; i < h.points.length; i += 3) {
    const dx = h.points[i]! - x,
      dy = h.points[i + 1]! - y
    if (dx * dx + dy * dy < (r + h.points[i + 2]!) ** 2) return true
  }
  return false
}

export function circleContact(f: Fish, x: number, y: number, r: number) {
  return overlaps(hull(f), x - f.x, y - f.y, r)
}

/** 一般接觸檢查全部輪廓；咬擊限定吻部附近的實體，不能隔空咬到。 */
export function contact(a: Fish, b: Fish, bite?: number) {
  const dx = a.x - b.x,
    dy = a.y - b.y
  const A = hull(a),
    B = hull(b)
  if (
    dx + A.right <= B.left ||
    dx + A.left >= B.right ||
    dy + A.top <= B.bottom ||
    dy + A.bottom >= B.top
  )
    return false
  const tip =
    bite === undefined ? 0 : Math.min(A.front, snoutReach(SPECIES[a.species]!) * CONTACT_SCALE)
  const reach = (bite ?? 0) * CONTACT_SCALE
  for (let i = 0; i < A.points.length; i += 3) {
    if (bite !== undefined && A.local[i]! + A.local[i + 2]! < tip - reach * 1.5) continue
    if (overlaps(B, dx + A.points[i]!, dy + A.points[i + 1]!, A.points[i + 2]!)) return true
  }
  return false
}
