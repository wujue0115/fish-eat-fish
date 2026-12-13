import { describe, expect, it } from 'vitest'
import { defaultLayout, partStyle, readLayout } from '../hudLayout'

describe('介面版面', () => {
  it('壞掉或超出範圍的存檔用預設值補上', () => {
    expect(readLayout(null)).toEqual(defaultLayout())
    expect(readLayout('x')).toEqual(defaultLayout())
    const l = readLayout({
      scale: 9,
      opacity: -1,
      parts: { status: { x: 20, y: 'a', scale: 0.1 }, nope: { x: 1 } },
    })
    expect(l.scale).toBe(1.5)
    expect(l.opacity).toBe(0.35)
    expect(l.parts).toEqual({ status: { x: 20, y: 0, scale: 0.5 } })
  })

  it('元件的大小是整體大小乘上自己的大小，位置照拖曳的距離', () => {
    const l = readLayout({ scale: 1.2, parts: { radar: { x: -30, y: 12, scale: 1.5 } } })
    const s = partStyle(l, 'radar')
    expect(s.translate).toBe('-30px 12px')
    expect(Number(s.scale)).toBeCloseTo(1.8)
    expect(s.transformOrigin).toBe('top right')
    expect(partStyle(l, 'status').translate).toBe('0px 0px')
  })
})
