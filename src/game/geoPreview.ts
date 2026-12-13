import { outcropsIn, rockSdf, systemsIn, type CaveNode } from './sim/geo'
import { seabedY } from './sim/terrain'

/**
 * 開發用的地質預覽：在海洋地圖上畫出新一代的岩體與洞窟網路，用來調整生成結果。
 * 只在岩體和洞窟的範圍裡逐點取樣，地圖拉遠時取樣點也跟著變少。
 */
export interface GeoView {
  W: number
  top: number
  h: number
  x0: number
  x1: number
  maxDepth: number
}

/** 預覽時縱軸要多深：看得到的海床和洞窟最深的地方。 */
export function geoPreviewDepth(x0: number, x1: number): number {
  let deep = 60
  for (let x = x0; x <= x1; x += (x1 - x0) / 200) deep = Math.max(deep, -seabedY(x))
  for (const s of systemsIn(x0, x1)) deep = Math.max(deep, -s.y0)
  return deep * 1.08
}

const ROCK = '#5c4a3a'
const ROCK_EDGE = '#8a7058'
const CAVE = '#0d2c48'
const ENTRANCE_LABEL: Record<string, string> = { side: '側', skylight: '天', wall: '壁', pit: '坑' }
const ROOM_LABEL: Record<string, string> = {
  room: '洞室',
  crystal: '晶洞',
  cavern: '大洞室',
  undersea: '地底海',
}

export function drawGeoPreview(ctx: CanvasRenderingContext2D, v: GeoView): void {
  const span = v.x1 - v.x0
  const toX = (x: number) => ((x - v.x0) / span) * v.W
  const toY = (y: number) => v.top + Math.sqrt(Math.max(0, -y) / v.maxDepth) * v.h
  const fromY = (py: number) => -(((py - v.top) / v.h) ** 2) * v.maxDepth
  const fromX = (px: number) => v.x0 + (px / v.W) * span
  const step = 2

  /** 在一個範圍裡逐點取樣上色。 */
  const paint = (bx0: number, bx1: number, by0: number, by1: number, cave: boolean) => {
    const px0 = Math.max(0, Math.floor(toX(bx0)))
    const px1 = Math.min(v.W, Math.ceil(toX(bx1)))
    const py0 = Math.max(v.top, Math.floor(toY(by1)))
    const py1 = Math.min(v.top + v.h, Math.ceil(toY(by0)))
    for (let px = px0; px < px1; px += step) {
      const x = fromX(px + step / 2)
      const ground = seabedY(x)
      for (let py = py0; py < py1; py += step) {
        const y = fromY(py + step / 2)
        const d = rockSdf(x, y)
        if (cave) {
          if (y < ground && d > 0) {
            ctx.fillStyle = CAVE
            ctx.fillRect(px, py, step, step)
          }
        } else if (y > ground && d < 0) {
          ctx.fillStyle = d > -0.8 ? ROCK_EDGE : ROCK
          ctx.fillRect(px, py, step, step)
        }
      }
    }
  }

  for (const o of outcropsIn(v.x0, v.x1)) {
    // 太小（不到兩個像素）的就畫一個點
    if (toX(o.x1) - toX(o.x0) < 2) {
      ctx.fillStyle = ROCK_EDGE
      ctx.fillRect(toX(o.x) - 1, toY(o.top), 2, Math.max(2, toY(o.base) - toY(o.top)))
      continue
    }
    paint(o.x0, o.x1, o.y0, o.y1, false)
  }
  const systems = systemsIn(v.x0, v.x1)
  for (const s of systems) paint(s.x0, s.x1, s.y0, s.y1, true)

  // 節點
  ctx.font = 'bold 10px system-ui'
  ctx.textAlign = 'center'
  for (const s of systems) {
    for (const n of s.nodes) label(ctx, n, toX(n.x), toY(n.y))
    // 系統的編號與範圍
    ctx.strokeStyle = 'rgba(94, 230, 216, 0.25)'
    ctx.setLineDash([4, 4])
    ctx.strokeRect(toX(s.x0), toY(s.y1), toX(s.x1) - toX(s.x0), toY(s.y0) - toY(s.y1))
    ctx.setLineDash([])
  }
}

function label(ctx: CanvasRenderingContext2D, n: CaveNode, x: number, y: number): void {
  if (n.kind === 'entrance') {
    ctx.fillStyle = '#7dff9a'
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillText(ENTRANCE_LABEL[n.entrance ?? 'pit']!, x, y - 7)
  } else if (n.kind === 'deadend') {
    ctx.fillStyle = '#ffd76a'
    ctx.fillRect(x - 3, y - 3, 6, 6)
  } else if (n.room) {
    ctx.fillStyle = 'rgba(234, 246, 255, 0.85)'
    ctx.fillText(ROOM_LABEL[n.room.kind]!, x, y + 3)
  }
}
