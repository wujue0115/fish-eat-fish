import * as THREE from 'three'
import type { Species } from '../sim/species'
import { smoothstep } from '../sim/math'
import { eyes, finalize, merge, patternAt, tendril, tube, v3 } from './geoParts'

export function ribbonType(sp: Species) {
  if (sp.key === 'oarfish') return 'oar'
  if (sp.group === 'reptile' && sp.body.eel) return 'snake'
  if (sp.body.eel && /(moray|eel$)/.test(sp.key) && !sp.key.includes('snipe')) return 'eel'
  return null
}

// 蛇的槳尾和鰻的背、臀鰭都從橫切面本身長出。魚頭的輪廓收至鈍吻。
export function ribbon(sp: Species) {
  const kind = ribbonType(sp),
    snake = kind === 'snake',
    oar = kind === 'oar'
  const b = sp.body,
    H = oar ? 0.036 : b.height * 0.84,
    W = b.width * 0.84
  const rings: [number, number, number, number, number][] = []
  const N = snake ? 144 : 84,
    S = 16
  const spine = (u: number) => (oar ? 0 : Math.sin(u * 9 + 0.4) * 0.031 * (1 - u))
  for (let j = 0; j <= N; j++) {
    const u = j / N
    const taper = snake
      ? 0.69 + 0.28 * Math.sin(Math.PI * u)
      : 0.13 + 0.87 * Math.sin((Math.min(u * 1.54, 1) * Math.PI) / 2)
    const snout = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.964) / 0.036) ** 2))
    const neck = snake ? 1 - 0.39 * smoothstep(0.62, 0.87, u) + 0.52 * smoothstep(0.9, 0.95, u) : 1
    const width = Math.max(0, snout * neck * taper)
    const paddle = snake ? Math.sin(Math.min(1, u / 0.17) * Math.PI) : 0
    const height = H * width * (1 + 0.86 * paddle) * smoothstep(0, 0.023, u)
    rings.push([
      spine(u),
      u - 0.5,
      W * width * smoothstep(0, snake ? 0.2 : 0.07, u),
      height,
      height,
    ])
  }
  const skin = tube(rings, () => {}, S),
    pos = skin.getAttribute('position'),
    color = skin.getAttribute('color')
  const back = new THREE.Color(sp.color),
    belly = new THREE.Color(sp.belly),
    fin = new THREE.Color(sp.fin)
  const pat = new THREE.Color(b.patternColor ?? sp.fin),
    tmp = new THREE.Color()
  const yellow = sp.key === 'yellow-bellied-sea-snake' || sp.key === 'sea-snake'
  const weights: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const u = Math.floor(i / S) / N,
      angle = ((i % S) * Math.PI * 2) / S,
      y = Math.sin(angle)
    tmp.lerpColors(belly, back, smoothstep(-0.54, 0.22, y))
    if (yellow)
      tmp.copy(u < 0.17 ? (Math.sin(u * 140 + y * 2) > 0 ? belly : back) : y > 0.04 ? back : belly)
    else if (b.pattern === 'bands' && Math.cos((b.bands ?? 20) * u * 2 * Math.PI) > 0.15)
      tmp.copy(pat)
    else if (patternAt(sp, Math.cos(angle) * 0.5, y * 0.5, u - 0.5)) tmp.lerp(pat, 0.9)
    if (sp.key === 'sea-krait' && u > 0.93) tmp.lerp(belly, 0.85)
    const crest = !snake && (i % S === 4 || (!oar && i % S === 12 && u < 0.53))
    if (crest) {
      const h =
        (oar ? 0.047 : b.dorsal) *
        smoothstep(0, 0.12, u) *
        smoothstep(oar ? 0.96 : 0.85, oar ? 0.87 : 0.68, u)
      pos.setY(i, pos.getY(i) + h * y)
      if (h > 0.001) tmp.copy(fin)
    }
    weights.push(crest ? 1 : 0)
    color.setXYZ(i, tmp.r, tmp.g, tmp.b)
  }
  skin.computeVertexNormals()
  const mesh = finalize(skin, null, 0, 1)
  skin.index!.array.forEach((n, i) => mesh.getAttribute('aLimb').setX(i, weights[n]!))
  const parts = [mesh]
  if (!b.eyeless) {
    parts.push(
      ...eyes(W * (snake ? 0.87 : 0.96), H * 0.28, 0.444, oar ? 0.023 : Math.min(0.021, H * 0.48)),
    )
  }
  for (const side of [-1, 1]) {
    const lip = v3(side * W * 0.73, -H * 0.19, 0.481)
    parts.push(
      finalize(
        tendril(
          [v3(side * W * 0.92, -H * 0.12, 0.415), lip, v3(0, -H * 0.12, 0.499)],
          () => 0.0028,
          9,
          4,
        ),
        new THREE.Color(0x23171b),
        0,
      ),
    )
    if (sp.key === 'ribbon-eel') {
      parts.push(
        finalize(
          tendril(
            [
              v3(side * 0.01, 0.006, 0.487),
              v3(side * 0.018, 0.022, 0.504),
              v3(side * 0.027, 0.039, 0.524),
            ],
            (u) => 0.004 + 0.009 * u ** 4,
            8,
          ),
          fin,
          0,
        ),
      )
    }
    if (oar)
      parts.push(
        finalize(
          tendril(
            [
              v3(side * W, -0.018, 0.4),
              v3(side * 0.04, -0.083, 0.34),
              v3(side * 0.056, -0.1, 0.13),
            ],
            (u) => 0.003 + 0.003 * u ** 8,
          ),
          fin,
          0,
        ),
      )
  }
  if (oar)
    for (let j = 0; j < 6; j++) {
      const z = 0.432 - j * 0.013,
        h = 0.18 - j * 0.02
      parts.push(
        finalize(
          tendril(
            [
              v3(0, 0.024, z),
              v3(0, h * 0.69, z - 0.026),
              v3(0, h, z - 0.117),
              v3(0, h - 0.018, z - 0.158),
            ],
            (u) => 0.003 + 0.004 * Math.sin(u * Math.PI) ** 3,
          ),
          fin,
          0,
          0,
          1,
        ),
      )
    }
  return merge(parts, sp.key)
}
