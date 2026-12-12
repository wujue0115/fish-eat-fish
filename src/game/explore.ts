import { clamp } from './sim/math'
import { seabedY, waterSpan } from './sim/terrain'

/**
 * 探索地圖的格子：水平和深度都是 EXPLORE_CELL 公尺一格。
 * 只記下真的看得到的地方：從玩家所在的那片水域往左右延伸，被岩壁隔開就停，
 * 所以在洞頂上面游過，看不到底下的洞窟；藍洞也只看得到視野半徑內的那一段。
 */
export const EXPLORE_CELL = 20

/** 一欄最多幾格深（20 公尺 × 1024 遠超過最深的海溝）。 */
const ROWS = 1024

export function cellKey(col: number, row: number): number {
  return col * ROWS + row
}
export function keyCol(key: number): number {
  return Math.floor(key / ROWS)
}
export function keyRow(key: number): number {
  return key - keyCol(key) * ROWS
}
/** y（負的是水下）落在第幾格深。 */
export function depthRow(y: number): number {
  return clamp(Math.floor(-y / EXPLORE_CELL), 0, ROWS - 1)
}

/** 往左右延伸時每次走幾公尺（洞道再窄也不會一步跨過牆）。 */
const STEP = 4
/** 水域上下再多看幾公尺：牆壁、海床和洞頂的岩面也畫得出來。 */
const EDGE = 8

const span: [number, number] = [0, 0]

/** 在 x 這一欄找一段和 [lo, hi] 連得起來的水域；找不到就是被牆擋住了。 */
function connected(x: number, lo: number, hi: number, ref: number): [number, number] | null {
  for (const y of [ref, (lo + hi) / 2, lo + 0.5, hi - 0.5]) {
    const s = waterSpan(x, y, span)
    if (s[1] - s[0] > 0.3 && s[0] < hi + 0.5 && s[1] > lo - 0.5) return [s[0], s[1]]
  }
  return null
}

function mark(x: number, lo: number, hi: number, into: Set<number>): void {
  if (hi < lo) return
  const col = Math.floor(x / EXPLORE_CELL)
  for (let r = depthRow(hi); r <= depthRow(lo); r++) into.add(cellKey(col, r))
}

/** 記下 (x, y) 周圍半徑 r 內看得到的格子。 */
export function revealAround(x: number, y: number, r: number, into: Set<number>): void {
  const here = waterSpan(x, Math.min(y, -0.1), span)
  const lo0 = here[0]
  const hi0 = here[1]
  mark(x, Math.max(lo0 - EDGE, y - r), Math.min(hi0 + EDGE, y + r), into)
  for (const dir of [-1, 1]) {
    let lo = lo0
    let hi = hi0
    let ref = clamp(y, lo, hi)
    for (let d = STEP; d <= r; d += STEP) {
      const cx = x + dir * d
      const s = connected(cx, lo, hi, ref)
      if (!s) break
      ;[lo, hi] = s
      ref = clamp(ref, lo, hi)
      const half = Math.sqrt(r * r - d * d)
      mark(cx, Math.max(lo - EDGE, y - half), Math.min(hi + EDGE, y + half), into)
    }
  }
}

/** 舊存檔只記了水平方向：整欄從海面到海床都算看過（照舊的樣子）。 */
export function fromColumns(cols: Iterable<number>, into: Set<number>): void {
  for (const c of cols) {
    const x = (c + 0.5) * EXPLORE_CELL
    const bottom = depthRow(seabedY(x) - EDGE)
    for (let r = 0; r <= bottom; r++) into.add(cellKey(c, r))
  }
}
