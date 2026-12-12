/**
 * 輸入來源：
 * - 桌機：魚朝滑鼠游過去（按住左鍵衝刺），或用 WASD / 方向鍵＋Space。
 *   不用 Shift 衝刺：Windows 連按 5 次 Shift 會跳出「相黏鍵」視窗。
 * - 手機：TouchControls 元件寫入浮動搖桿；拖出方向圈外就衝刺。
 * - 技能：E 鍵、滑鼠右鍵，或手機上的技能鈕。
 */
export class Controls {
  enabled = false
  joyX = 0
  joyY = 0
  touchBoost = false
  touchSkill = false
  /** 滑鼠最後的螢幕座標；null 表示目前不用滑鼠操作。 */
  mouse: { x: number; y: number } | null = null

  private readonly keys = new Set<string>()
  private mouseDown = false
  private rightDown = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointerleave', this.onPointerLeave)
    canvas.addEventListener('contextmenu', this.onContextMenu)
  }

  setJoystick(x: number, y: number): void {
    this.joyX = x
    this.joyY = y
  }

  setTouchBoost(on: boolean): void {
    this.touchBoost = on
  }

  /** 鍵盤或搖桿的方向（x 右正、y 上正）；沒有輸入時回傳 null，改用滑鼠瞄準。 */
  get direction(): { x: number; y: number } | null {
    if (!this.enabled) return { x: 0, y: 0 }
    const k = this.keys
    let x = this.joyX
    let y = this.joyY
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1
    if (x === 0 && y === 0) return this.mouse ? null : { x: 0, y: 0 }
    const len = Math.hypot(x, y)
    return len > 1 ? { x: x / len, y: y / len } : { x, y }
  }

  setTouchSkill(on: boolean): void {
    this.touchSkill = on
  }

  /** 按著技能鍵。 */
  get skill(): boolean {
    return this.enabled && (this.touchSkill || this.rightDown || this.keys.has('KeyE'))
  }

  get boost(): boolean {
    return this.enabled && (this.touchBoost || this.mouseDown || this.keys.has('Space'))
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return
    this.keys.add(e.code)
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
  }

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private readonly onBlur = (): void => {
    this.keys.clear()
    this.touchBoost = false
    this.touchSkill = false
    this.mouseDown = false
    this.rightDown = false
    this.joyX = this.joyY = 0
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return
    this.mouse = { x: e.clientX, y: e.clientY }
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return
    this.mouse = { x: e.clientX, y: e.clientY }
    if (e.button === 0) this.mouseDown = true
    if (e.button === 2) this.rightDown = true
  }

  private readonly onPointerUp = (): void => {
    this.mouseDown = false
    this.rightDown = false
  }

  private readonly onPointerLeave = (): void => {
    this.mouse = null
    this.mouseDown = false
    this.rightDown = false
  }

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault()
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    window.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
    this.canvas.removeEventListener('contextmenu', this.onContextMenu)
  }
}
