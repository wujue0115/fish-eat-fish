import { smoothstep } from './math'
import type { Biome, CaveTheme } from './terrain'

// 以公尺為單位的局部剖面。低頻決定地形帶，細節只用來打破規律。
export function bedRelief(biome: Biome, broad: number, fine: number): number {
  const ridge = broad + fine * 0.24
  switch (biome) {
    case 'reef': // 寬礁坪之間留下沙溝
      return 3.8 * smoothstep(-0.38, 0.24, ridge) - 1.55 + fine * 0.32
    case 'rocky': // 斷層階地
      return 2.8 * smoothstep(-0.5, -0.22, ridge) + 2.4 * smoothstep(0.12, 0.42, ridge) - 2.5 + fine
    case 'kelp':
      return 2.6 * smoothstep(-0.22, 0.35, ridge) + fine * 0.7 - 1.1
    case 'sand':
      return 0.42 * broad + 0.12 * fine
    case 'meadow':
      return 0.55 * ridge - 0.72 * smoothstep(0.25, 0.8, -broad)
    case 'mangrove': // 潮溝
      return -2.3 * (1 - smoothstep(0.04, 0.38, Math.abs(ridge))) + fine * 0.16
    case 'ice': {
      // 冰山犁溝及兩側堆積脊
      const d = Math.abs(ridge)
      return -2.7 + 3.6 * smoothstep(0.05, 0.35, d) - 0.9 * smoothstep(0.35, 0.6, d)
    }
    case 'wreck':
      return 0.65 * broad + fine * 0.3
    case 'slope':
      return -6 * (1 - smoothstep(0, 0.48, Math.abs(ridge))) + fine * 0.5
    case 'coldcoral':
      return 4.6 * smoothstep(-0.2, 0.8, broad) + fine * 0.68
    case 'sponge':
      return 2.2 * smoothstep(-0.28, 0.12, ridge) + fine * 0.52
    case 'vents':
      return 3.2 * Math.abs(ridge) + fine * 1.2
    case 'seep':
      return 1.25 * smoothstep(-0.32, -0.08, ridge) - 1.4 * smoothstep(0.26, 0.7, ridge)
    case 'hadal':
      return 3.8 * smoothstep(-0.4, 0.1, ridge) + fine * 0.94 - 2
    case 'whalefall':
      return -0.5 + broad * 0.15
    case 'plain':
      return broad * 0.24
    default: // 藍洞另有井壁剖面，外洋、馬尾藻海只改變水面
      return 0
  }
}

// 僅向下拓寬洞室，不縮小既有通道、分岔及氣室的淨空。
export function caveDepth(theme: CaveTheme, n: number): number {
  switch (theme) {
    case 'lava':
      return 0.2 * (1 + n)
    case 'ice':
      return 1.4 * (1 - Math.abs(n))
    case 'sea':
      return 1.8 * (1 - n * n)
    case 'limestone':
      return 1.6 * smoothstep(0.1, 0.75, n)
    case 'glow':
      return 1.1 * smoothstep(-0.55, 0.2, n)
  }
}
