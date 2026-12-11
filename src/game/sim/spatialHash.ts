export interface Positioned {
  x: number
  y: number
}

const OFFSET = 1 << 20
const SPAN = 1 << 21

/** 均勻格子的 2D 空間雜湊，讓鄰近查詢不必兩兩比對所有魚。 */
export class SpatialHash<T extends Positioned> {
  private readonly cells = new Map<number, T[]>()

  constructor(private readonly cellSize: number) {}

  private key(cx: number, cy: number): number {
    return (cx + OFFSET) * SPAN + (cy + OFFSET)
  }

  clear(): void {
    if (this.cells.size > 20000) {
      this.cells.clear()
      return
    }
    for (const cell of this.cells.values()) cell.length = 0
  }

  insert(item: T): void {
    const s = this.cellSize
    const k = this.key(Math.floor(item.x / s), Math.floor(item.y / s))
    let cell = this.cells.get(k)
    if (!cell) {
      cell = []
      this.cells.set(k, cell)
    }
    cell.push(item)
  }

  /** 回傳距離 (x,y) 不超過 r 的項目，寫入並回傳 out。 */
  query(x: number, y: number, r: number, out: T[]): T[] {
    out.length = 0
    const s = this.cellSize
    const r2 = r * r
    const x0 = Math.floor((x - r) / s)
    const x1 = Math.floor((x + r) / s)
    const y0 = Math.floor((y - r) / s)
    const y1 = Math.floor((y + r) / s)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const cell = this.cells.get(this.key(cx, cy))
        if (!cell) continue
        for (const item of cell) {
          const dx = item.x - x
          const dy = item.y - y
          if (dx * dx + dy * dy <= r2) out.push(item)
        }
      }
    }
    return out
  }
}
