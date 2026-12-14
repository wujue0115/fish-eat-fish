/**
 * 遊戲介面的版面：每個小視窗、按鈕可以拖到別的位置、放大縮小；整個介面也能一起調大小和透明度。
 * 位置存的是從原本位置移動了多少（CSS 像素），換了螢幕大小時元件還是從各自的角落算起。
 */

export type HudPart = 'status' | 'radar' | 'buttons' | 'gauge' | 'notices' | 'actions'

export const HUD_PARTS: readonly { id: HudPart; name: string; origin: string }[] = [
  { id: 'status', name: '狀態面板', origin: 'top left' },
  { id: 'radar', name: '雷達', origin: 'top right' },
  { id: 'buttons', name: '地圖與設定', origin: 'top right' },
  { id: 'gauge', name: '深度計', origin: 'center left' },
  { id: 'notices', name: '提示訊息', origin: 'top center' },
  { id: 'actions', name: '技能按鈕', origin: 'bottom right' },
]

export interface PartLayout {
  x: number
  y: number
  scale: number
}

export interface HudLayout {
  /** 整個介面的大小倍率。 */
  scale: number
  /** 小視窗的不透明度。 */
  opacity: number
  parts: Partial<Record<HudPart, PartLayout>>
}

export const UI_SCALE: readonly [number, number] = [0.7, 1.5]
export const PART_SCALE: readonly [number, number] = [0.5, 2]
export const UI_OPACITY: readonly [number, number] = [0.35, 1]

export function defaultLayout(): HudLayout {
  return { scale: 1, opacity: 1, parts: {} }
}

function num(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
}

/** 從存檔讀回來：欄位壞掉或超出範圍的用預設值補上。 */
export function readLayout(raw: unknown): HudLayout {
  const out = defaultLayout()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Partial<HudLayout>
  out.scale = num(r.scale, UI_SCALE[0], UI_SCALE[1], 1)
  out.opacity = num(r.opacity, UI_OPACITY[0], UI_OPACITY[1], 1)
  for (const { id } of HUD_PARTS) {
    const p = r.parts?.[id] as Partial<PartLayout> | undefined
    if (!p || typeof p !== 'object') continue
    out.parts[id] = {
      x: num(p.x, -4000, 4000, 0),
      y: num(p.y, -4000, 4000, 0),
      scale: num(p.scale, PART_SCALE[0], PART_SCALE[1], 1),
    }
  }
  return out
}

/** 套用到元件上的樣式：用獨立的 translate / scale 屬性，不會蓋掉元件本來的 transform。 */
export function partStyle(layout: HudLayout, id: HudPart): Record<string, string> {
  const p = layout.parts[id]
  const info = HUD_PARTS.find((h) => h.id === id)!
  const s = layout.scale * (p?.scale ?? 1)
  return {
    translate: `${p?.x ?? 0}px ${p?.y ?? 0}px`,
    scale: String(s),
    transformOrigin: info.origin,
    opacity: String(layout.opacity),
  }
}
