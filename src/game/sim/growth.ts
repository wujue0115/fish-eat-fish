import { lerp, smoothstep } from './math'

// 所有體長收益先按基準值計算，再統一調整成長節奏。
const GROWTH_RATE = 0.8

// 每隔玩家體長 10% 的獵物對應的公分收益，在相鄰節點間線性插值。
const GAINS_CM = [0, 0.02, 0.06, 0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.5]

/** 體長以遊戲單位表示，一公尺為兩單位。 */
export function growSize(size: number, prey: number): number {
  if (prey <= 0 || size <= 0) return size
  const t = Math.min(9, (10 * prey) / size)
  const i = Math.min(8, Math.floor(t))
  const cm = lerp(GAINS_CM[i]!, GAINS_CM[i + 1]!, t - i)
  const scale = 0.4 + 0.6 * smoothstep(0, 3, size) + 0.2 * smoothstep(8, 24, size)
  return size + (Math.max(0.003, cm * scale) * GROWTH_RATE) / 50
}

/** 各節點間平滑降速，超過當地門檻四倍後維持三成收益。 */
export function habitatFactor(size: number, cap: number): number {
  const r = size / cap
  return (
    1 -
    0.1 * smoothstep(1, 1.25, r) -
    0.15 * smoothstep(1.25, 1.5, r) -
    0.2 * smoothstep(1.5, 2, r) -
    0.2 * smoothstep(2, 3, r) -
    0.05 * smoothstep(3, 4, r)
  )
}

/** 顯示已長完的公分與下一公分進度，避免四捨五入提前跳級。 */
export function lengthDisplay(metres: number) {
  const units = Math.floor(metres * 100000 + 1e-6)
  const cm = Math.floor(units / 1000)
  return {
    value: cm < 100 ? String(cm) : (cm / 100).toFixed(2),
    unit: cm < 100 ? 'cm' : 'm',
    percent: (units % 1000) / 10,
    cm,
  }
}

/** 圖鑑與營養團的固定收益，幼魚依體長縮小，到一公尺取得全額。 */
export function bonusSize(size: number, cm: number): number {
  return (Math.min(1, size / 2) * cm * GROWTH_RATE) / 50
}

export function nutrientSize(size: number): number {
  return bonusSize(size, lerp(0.2, 0.5, smoothstep(2, 10, size)))
}

export function huntFactor(hunter: boolean, rare: boolean, streak: number): number {
  return (rare ? 2 : hunter ? 1.5 : 1) * (1 + Math.min(5, Math.max(0, streak - 1)) * 0.1)
}
