import type { Species } from './species'
import { clamp } from './math'
import type { Fish } from './world'

export interface Pose {
  yaw: number
  pitch: number
  mvx: number
  mvy: number
}

export interface PoseStyle {
  /** 身體上下傾斜的上限（弧度）。 */
  maxPitch: number
  /** 背往鏡頭側過來的角度（魟、比目魚）。 */
  roll: number
  /** 永遠面向鏡頭橫著走（螃蟹）。 */
  front: boolean
}

const SWIM: PoseStyle = { maxPitch: 1.1, roll: 0, front: false }
const styles = new WeakMap<Species, PoseStyle>()

/** 畫面上怎麼擺這種生物的身體。 */
export function poseOf(sp: Species): PoseStyle {
  let s = styles.get(sp)
  if (s) return s
  const b = sp.body
  const kind = b.kind ?? 'fish'
  s = SWIM
  if (b.variant === 'bigfin') s = { maxPitch: 0.35, roll: 0, front: false }
  else if (kind === 'penguin') s = { maxPitch: 0.95, roll: 0.32, front: false }
  else if (kind === 'seal') s = { maxPitch: 0.95, roll: 0.28, front: false }
  else if (sp.key === 'oarfish') s = { maxPitch: 1.52, roll: 0, front: false }
  else if (kind === 'ray') s = { maxPitch: 0.5, roll: 0.75, front: false }
  // 海龜背稍微朝鏡頭側過來，看得到像翅膀一樣張開的鰭肢
  else if (kind === 'turtle') s = { maxPitch: 0.7, roll: 0.4, front: false }
  else if (kind === 'flat') s = { maxPitch: 0.4, roll: 0.9, front: false }
  else if (kind === 'jelly' || (kind === 'seahorse' && b.variant !== 'pipefish'))
    s = { maxPitch: 0, roll: 0, front: false }
  else if (kind === 'crab' && b.variant !== 'horseshoe') s = { maxPitch: 0, roll: 0, front: true }
  else if (kind === 'crab' || kind === 'lobster' || (kind === 'shrimp' && sp.bottom))
    s = { maxPitch: 0.3, roll: 0, front: false }
  else if (sp.bottom) s = { maxPitch: 0.45, roll: 0, front: false }
  styles.set(sp, s)
  return s
}

export function initialPose(f: Fish, style: PoseStyle): Pose {
  return { yaw: f.vx < 0 && !style.front ? Math.PI : 0, pitch: 0, mvx: f.vx, mvy: f.vy }
}

// 用模擬步長更新，碰撞和渲染共用同一個轉向進度。
export function advancePose(f: Fish, style: PoseStyle, dt: number, air: boolean, prey?: Fish) {
  const pose = (f.pose ??= initialPose(f, style))
  if (dt <= 0) return
  // 掉頭要一點時間（小魚快一點，大魚慢慢轉）
  const turnRate = 1.5 + 2.5 / Math.sqrt(f.size)
  // 轉頭的門檻跟體型走：小魚在原地慢慢晃（每秒不到一個身長）也要看向游的方向，
  // 不然會一直盯著同一邊、甚至倒著游；水平速度太小時維持原本的朝向，避免來回抖
  const turnAt = Math.min(0.2, 0.01 + f.size * 0.15)
  const targetYaw = style.front ? 0 : f.vx > turnAt ? 0 : f.vx < -turnAt ? Math.PI : pose.yaw
  const dy = targetYaw - pose.yaw
  pose.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * turnRate)
  // 在空中時身體完全順著拋物線轉，水裡則限制在比較平的角度
  const maxPitch = air ? 1.45 : style.maxPitch
  // 抬頭低頭看的是這一步真的移動了多少：卡在岩壁的角落時，速度會在「往牆裡推」和
  // 「被牆擋住歸零」之間每一步來回跳，用速度算的話魚會一直抖
  // 沿著陡壁一步滑上去、一步被擋住時，實際的移動也是一頓一頓的：平滑大約 0.1 秒
  const ks = 1 - Math.exp(-dt * 10)
  pose.mvx += (clamp((f.x - f.px) / dt, -40, 40) - pose.mvx) * ks
  pose.mvy += (clamp((f.y - f.py) / dt, -40, 40) - pose.mvy) * ks
  const { mvx, mvy } = pose
  // 游得慢的時候身體不會跟著速度方向大角度抬頭低頭
  const spd = Math.hypot(mvx, mvy)
  const settle = air ? 1 : Math.min(1, spd / (0.3 + f.size * 1.5))
  let targetPitch =
    clamp(Math.atan2(mvy, Math.max(Math.abs(mvx), 0.05)), -maxPitch, maxPitch) * settle
  // 貼地時實際垂直速度會被地形歸零；近距離追獵仍要把頭轉向獵物。
  if (
    prey?.alive &&
    !air &&
    Math.abs(prey.x - f.x) < f.size * 1.5 &&
    Math.abs(prey.y - f.y) < f.size
  ) {
    targetPitch = clamp(
      Math.atan2(prey.y - f.y, Math.max(Math.abs(prey.x - f.x), f.size * 0.4)),
      -maxPitch,
      maxPitch,
    )
  }
  // 上下轉向有角速度上限：從朝上轉到朝下要將近一秒，不會一瞬間翻過去
  const pitchRate = air ? 8 : 1.2 + 0.8 / Math.sqrt(f.size)
  const dp = targetPitch - pose.pitch
  pose.pitch += Math.sign(dp) * Math.min(Math.abs(dp), dt * pitchRate, Math.abs(dp) * dt * 6)
}
