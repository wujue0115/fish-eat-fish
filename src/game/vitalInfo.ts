import type { VitalKind } from './sim/vitals'

/** 永久道具的名字、加的能力、說明（畫面提示與雷達用）。 */
export const VITAL_INFO: Readonly<
  Record<VitalKind, { name: string; stat: string; sonar: string; note: string }>
> = {
  heart: {
    name: '赤心珊瑚',
    stat: '血量',
    sonar: '#ff5a6e',
    note: '只長在水晶洞、熔岩管、冰洞、螢光洞與沉船艙深處的紅色珊瑚，心形的骨骼裡藏著溫暖的光。',
  },
  current: {
    name: '海流結晶',
    stat: '體力',
    sonar: '#5ee8ff',
    note: '熱泉、冷泉、鯨落、海溝與藍洞底偶爾凝結出的結晶，裡面封著一股不停打轉的海流。',
  },
}
