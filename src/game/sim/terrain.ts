import { fbm2, lerp, smoothstep, valueNoise2 } from './math'

/** 世界是一個垂直切面：x 介於 ±WORLD_HALF 公尺（6 km 寬），y 往下為負。 */
export const WORLD_HALF = 3000
export const SPAWN_POINT = { x: -2200, y: -22 }

/**
 * 遊玩平面上的海床高度（y，負值）。西側是大陸棚淺海（約 38 m），往東逐漸下降成深海平原，
 * 東邊 x≈2100 處有一條海溝。
 */
export function floorY(x: number): number {
  const t = smoothstep(-1500, 1500, x + fbm2(x * 0.0008, 0.37, 3, 11) * 500)
  const base = lerp(-38, -680, t)
  const hills = fbm2(x * 0.006, 1.7, 4, 23) * lerp(12, 60, t)
  const ripples = valueNoise2(x * 0.08, 2.3, 37) * 0.8
  const trench = (1 - smoothstep(0, 220, Math.abs(x - 2100))) * 300
  return base + hills + ripples - trench
}

/**
 * 背景與前景的海床（只用於畫面）。z = 0 是遊玩平面；z < 0 在後方，地勢起伏、慢慢隆起；
 * z > 0 在鏡頭這側，往下斜以免擋住魚。
 */
export function backdropFloorY(x: number, z: number): number {
  const f = floorY(x)
  if (z >= 0) return f - z * 0.15
  const back = -z
  const hills = fbm2(x * 0.004, z * 0.01, 3, 51) * Math.min(1, back / 40) * 40
  return Math.min(-3, f + hills + smoothstep(20, 150, back) * 25)
}

export interface Zone {
  name: string
  /** 此區上緣深度（公尺，正值）。 */
  top: number
}

export const ZONES: readonly Zone[] = [
  { name: '陽光淺海', top: 0 },
  { name: '暮光層', top: 120 },
  { name: '午夜層', top: 300 },
  { name: '深淵', top: 500 },
]

export function zoneIndexAt(depth: number): number {
  let idx = 0
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i]!.top) idx = i
  return idx
}
