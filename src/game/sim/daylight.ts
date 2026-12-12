import { smoothstep } from './math'

/** 一整天（午夜到隔天午夜）的長度，秒。 */
export const DAY_LENGTH = 480
/** 開局的時刻：早上。 */
const START = 0.3

/** 一天裡的時刻 0..1：0 午夜、0.25 日出、0.5 正午、0.75 日落。 */
export function dayPhase(time: number): number {
  return (START + time / DAY_LENGTH) % 1
}

/** 太陽的高度 -1（午夜）..1（正午）。 */
export function sunHeight(phase: number): number {
  return Math.sin((phase - 0.25) * Math.PI * 2)
}

/** 日照 0（夜）..1（白天），日出日落時平滑過渡。 */
export function daylight(phase: number): number {
  return smoothstep(-0.12, 0.22, sunHeight(phase))
}

/** 給 HUD 看的時刻：「06:30」。 */
export function clockText(phase: number): string {
  const minutes = Math.floor(phase * 24 * 60)
  const h = Math.floor(minutes / 60)
  const m = Math.floor((minutes % 60) / 10) * 10
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
