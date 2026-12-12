import { describe, expect, it } from 'vitest'
import { setMapSeed } from '../terrain'
import { lightningAt, WEATHER_SPAN, weatherAt, weatherKind, type WeatherKind } from '../weather'
import { World } from '../world'

/** 找出第一段某種天氣的開頭時間，再過 40 秒（過渡完了）。 */
function timeOf(kind: WeatherKind, seed: number): number {
  for (let s = 1; s < 2000; s++) if (weatherKind(s, seed) === kind) return s * WEATHER_SPAN + 40
  throw new Error(kind)
}

describe('天氣', () => {
  it('開局是晴天，一樣的時間和種子一定是一樣的天氣', () => {
    expect(weatherAt(0, 5).kind).toBe('clear')
    expect(weatherAt(1234.5, 9)).toEqual(weatherAt(1234.5, 9))
  })

  it('每種天氣都會出現，晴天最多；暴風雨不會連著兩段', () => {
    const count: Record<string, number> = {}
    let twice = 0
    for (let s = 1; s < 3000; s++) {
      const k = weatherKind(s, 3)
      count[k] = (count[k] ?? 0) + 1
      if (k === 'storm' && weatherKind(s - 1, 3) === 'storm') twice++
    }
    expect(twice).toBe(0)
    for (const k of ['clear', 'cloudy', 'rain', 'storm', 'fog'])
      expect(count[k]).toBeGreaterThan(100)
    expect(count.clear).toBeGreaterThan(count.cloudy!)
  })

  it('換天氣時慢慢過渡，不會一下子變過去', () => {
    const seed = 3
    const t = timeOf('storm', seed) - 40
    const before = weatherAt(t - 0.01, seed)
    const after = weatherAt(t + 0.5, seed)
    expect(Math.abs(after.storm - before.storm)).toBeLessThan(0.05)
    expect(weatherAt(t + 40, seed).storm).toBe(1)
  })

  it('暴風雨才會打雷', () => {
    const seed = 3
    const storm = timeOf('storm', seed)
    let flashes = 0
    for (let t = storm; t < storm + 100; t += 0.05) if (lightningAt(t, seed, 1) > 0.5) flashes++
    expect(flashes).toBeGreaterThan(0)
    expect(lightningAt(storm, seed, 0)).toBe(0)
  })

  it('暴風雨時海面附近的水流會把魚推走，十公尺以下就推不動', () => {
    setMapSeed(0)
    const drift = (y: number, kind: WeatherKind) => {
      const w = new World(3, { targetPopulation: 0, targetItems: 0 })
      w.time = timeOf(kind, 3)
      const p = w.addPlayer('p', { x: 0, y })
      p.shield = 100
      for (let i = 0; i < 120; i++) w.step(1 / 60)
      return { dx: p.x, wind: w.weather.wind }
    }
    // 跟晴天同樣的情況比：多出來的位移就是水流推的
    const surface = drift(-2, 'storm')
    const push = surface.dx - drift(-2, 'clear').dx
    expect(Math.sign(push)).toBe(Math.sign(surface.wind))
    expect(Math.abs(push)).toBeGreaterThan(0.3)
    expect(Math.abs(drift(-15, 'storm').dx - drift(-15, 'clear').dx)).toBeLessThan(0.01)
  })
})
