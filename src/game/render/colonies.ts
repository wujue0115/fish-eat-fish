import * as THREE from 'three'
import { mulberry32 } from '../sim/math'

// Connected rings share vertices. A whole colony is one instanced mesh, including
// flared lips, the shaded interior of each sponge and the pale growing edges.
class Rings {
  private positions: number[] = []
  private colors: number[] = []
  private tips: number[] = []
  private glow: number[] = []
  private indices: number[] = []
  tube(sides: number, levels: number, point: (row: number, angle: number) => void) {
    for (let j = 0; j < levels; j++) {
      const start = this.tips.length
      for (let i = 0; i < sides; i++) {
        point(j, (i * 2 * Math.PI) / sides)
        if (!j) continue
        const a = start + i,
          b = start + ((i + 1) % sides)
        this.indices.push(a - sides, a, b, b, b - sides, a - sides)
      }
    }
  }
  vertex(x: number, y: number, z: number, shade: number, tip = 0, tint = white, glow = 0) {
    this.positions.push(x, y, z)
    this.colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
    this.tips.push(tip)
    this.glow.push(glow)
  }
  finish() {
    const g = new THREE.BufferGeometry()
    g.setIndex(this.indices)
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1))
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(this.tips, 1))
    g.computeVertexNormals()
    return g
  }
}
const white = new THREE.Color(0xffffff)
const golden = 2.399963

/** Broad overlapping shelves with scalloped, pale growth margins. */
export function scrollCoral(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  for (let i = 0; i < 9; i++) {
    const a = i * golden + rand() * 0.35
    const h = 0.24 + i * 0.104
    const width = 0.48 + rand() * 0.29
    const reach = i === 8 ? 0 : 0.34 + rand() * 0.23
    const phase = rand() * 6.28
    g.tube(22, 7, (j, t) => {
      const edge = [0.08, 0.21, 0.75, 1, 0.98, 0.68, 0.01][j]!
      const r = edge * width * (1 + 0.13 * Math.sin(5 * t + phase) + 0.065 * Math.cos(9 * t))
      const tilt = Math.cos(t - a)
      const y =
        j === 0
          ? -0.03
          : h +
            [0, -0.13, -0.06, 0.025, 0.064, 0.04, 0][j]! +
            edge ** 2 * (0.096 * Math.sin(4 * t + phase) + 0.12 * tilt)
      const offset = j === 0 ? 0 : reach
      g.vertex(
        offset * Math.cos(a) + r * Math.cos(t),
        y,
        offset * Math.sin(a) + r * Math.sin(t),
        [0.25, 0.35, 0.55, 0.97, 1, 0.84, 0.55][j]!,
        j === 3 || j === 4 ? 0.85 : 0.03,
      )
    })
  }
  return g.finish()
}

/** Lobes with meandering ridges and deep, narrow valleys. */
export function mazeCoral(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  for (let i = 0; i < 6; i++) {
    const a = i * golden,
      r = i === 0 ? 0.68 : 0.28 + rand() * 0.18
    const d = i === 0 ? 0 : 0.62
    const n = i === 0 ? 18 : 10
    g.tube(n * 2, n + 1, (j, t) => {
      const b = (j / n) * Math.PI * 0.58 - 0.25
      const x = Math.cos(t) * Math.cos(b),
        z = Math.sin(t) * Math.cos(b)
      const ridge = 0.5 + 0.5 * Math.sin(16 * x + 3 * Math.cos(z * 5 + a) + b * 4)
      const k = r * (0.94 + 0.07 * ridge)
      g.vertex(
        d * Math.cos(a) + x * k,
        (0.25 + Math.sin(b)) * k,
        d * Math.sin(a) + z * k,
        0.33 + 0.45 * ridge + (0.2 * j) / n,
        ridge ** 3 * 0.39,
      )
    })
  }
  return g.finish()
}

/** A whorl of tentacles, each curving out of the same oral disc. */
export function bulbAnemone(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  g.tube(18, 4, (j, t) => {
    const r = [0.21, 0.31, 0.27, 0.005][j]!
    g.vertex(r * Math.cos(t), [-0.09, 0.09, 0.17, 0.11][j]!, r * Math.sin(t), 0.29 + 0.15 * j)
  })
  for (let i = 0; i < 55; i++) {
    const a = golden * i,
      spread = Math.sqrt((i + 1) / 55)
    const height = 0.38 + rand() * 0.2 - spread * 0.12
    const curl = rand() * 6
    g.tube(5, 8, (j, t) => {
      const f = [0, 0.21, 0.46, 0.7, 0.82, 0.92, 0.985, 1][j]!
      const d = spread * (0.24 + 0.35 * f * f)
      const r = [0.034, 0.031, 0.023, 0.019, 0.028, 0.037, 0.021, 0.003][j]!
      g.vertex(
        d * Math.cos(a) + Math.sin(curl + f * 5) * 0.053 * f + r * Math.cos(t),
        0.116 + f * height,
        d * Math.sin(a) + r * Math.sin(t),
        0.36 + f * 0.6,
        f ** 4 * 0.95,
      )
    })
  }
  return g.finish()
}

export function flutedSponge(seed: number, barrel = false) {
  const g = new Rings(),
    rand = mulberry32(seed)
  for (let i = 0; i < (barrel ? 1 : 7); i++) {
    const a = i * golden
    const h = barrel ? 1.32 : 0.85 + rand() * 1.24
    const w = barrel ? 0.69 : 0.118 + rand() * 0.084
    const bend = barrel ? 0 : Math.sqrt(i / 7)
    g.tube(barrel ? 36 : 12, 10, (j, t) => {
      const f = [-0.05, 0.2, 0.48, 0.76, 0.95, 1, 0.99, 0.92, 0.65, 0.62][j]!
      const ribs = Math.cos(t * (barrel ? 12 : 5) + f * 2)
      const r = w * [0.5, 0.76, 0.94, 0.93, 1, 1, 0.76, 0.68, 0.52, 0.001][j]! * (1 + 0.07 * ribs)
      const d = bend * (0.27 + f * f * 0.4)
      g.vertex(
        d * Math.cos(a) + Math.cos(t) * r,
        h * f + f ** 3 * (0.05 * Math.cos(3 * t + a) - 0.1 * r * Math.cos(t - a)),
        d * Math.sin(a) + Math.sin(t) * r,
        [0.24, 0.4, 0.61, 0.8, 0.92, 1, 0.68, 0.23, 0.05, 0.018][j]! * (0.92 + 0.08 * ribs),
        j === 5 ? 0.64 : 0,
      )
    })
  }
  return g.finish()
}

export function plumeWorms(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  const shell = new THREE.Color(0xffedcf),
    crown = new THREE.Color(0xff3451)
  for (let i = 0; i < 14; i++) {
    const a = i * golden,
      bend = 0.63 * Math.sqrt(i / 14),
      h = 0.55 + rand() * 1.22
    g.tube(7, 10, (j, t) => {
      const f = [-0.07, 0.35, 0.78, 0.96, 1, 1.01, 1.02, 1.12, 1.18, 1.19][j]!
      const r = [0.071, 0.062, 0.055, 0.057, 0.072, 0.052, 0.033, 0.086, 0.07, 0.002][j]!
      const d = bend * (0.46 + 0.56 * f * f)
      g.vertex(
        d * Math.cos(a) + r * Math.cos(t),
        h * f + (j === 8 ? 0.054 * Math.sin(t * 3) : 0),
        d * Math.sin(a) + r * Math.sin(t),
        j < 5 ? 0.34 + f * 0.55 : 0.9,
        j === 4 ? 0.26 : 0,
        j < 5 ? shell : crown,
        j < 5 ? 0 : 0.48,
      )
    })
  }
  return g.finish()
}

/** Basalt stacks with rusty mineral seams and a recessed throat. */
export function smokers(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  const ore = new THREE.Color(0xa25934),
    stone = new THREE.Color(0x544a49),
    heat = new THREE.Color(0xff752b)
  for (let i = 0; i < 6; i++) {
    const a = i * golden,
      h = i === 0 ? 5.9 : 1.5 + rand() * 2.25
    const w = i === 0 ? 1 : 0.33 + rand() * 0.36
    g.tube(13, 17, (j, t) => {
      const f = j <= 14 ? j / 14 : j === 15 ? 0.998 : 0.964
      const d = i === 0 ? 0 : 0.58 + 0.75 * f
      const r =
        w *
        (j === 16
          ? 0.001
          : j === 15
            ? 0.24
            : (1 - 0.62 * f) * (1.08 + 0.16 * Math.sin(5 * t + f) + 0.14 * Math.sin(3 * j + t)))
      g.vertex(
        d * Math.cos(a) + Math.cos(t) * r + f * 0.21,
        h * f + Math.sin(3 * t + j) * 0.065,
        d * Math.sin(a) + Math.sin(t) * r,
        0.64 + 0.31 * f,
        0,
        j >= 15 ? heat : j % 4 === 2 ? ore : stone,
        j >= 15 ? 1.2 : 0,
      )
    })
  }
  return g.finish()
}

/** Eroded shelves, with staggered strata and darker undercuts. */
export function shelfRock(seed: number, moss = false, ice = false) {
  const g = new Rings(),
    rand = mulberry32(seed)
  const layers = ice
    ? [-10, -8, -6, -5, -3.8, -1.4, -0.2, 0.3, 1.7, 2.9, 3.3]
    : [-0.21, 0.03, 0.32, 0.39, 0.44, 0.67, 0.71, 0.8, 0.99, 1.03, 1.09]
  const widths = ice
    ? [0.26, 0.54, 0.62, 0.8, 0.76, 0.93, 0.81, 1, 0.83, 0.6, 0.002]
    : [0.76, 1, 0.98, 0.88, 0.96, 0.89, 0.77, 0.85, 0.69, 0.49, 0.002]
  const low = new THREE.Color(ice ? 0x23708e : 0x36485c),
    high = new THREE.Color(ice ? 0xf4ffff : moss ? 0x92a863 : 0xb3c3b8)
  const phase = rand() * 6
  const tilt = rand() * 0.17 - 0.085
  g.tube(16, layers.length, (j, t) => {
    const r =
      widths[j]! *
      (1 +
        0.109 * Math.sin(3 * t + phase) +
        0.092 * Math.cos(5 * t + j * 0.21) +
        0.043 * Math.sin(9 * t + j))
    const y = layers[j]! + r * (Math.sin(2 * t + phase) * 0.05 + tilt * Math.cos(t)) * (ice ? 6 : 1)
    const tint = low.clone().lerp(high, ice ? (j / 10) ** 2 : Math.max(0, Math.min(1, y)) ** 1.6)
    const seam = j === 3 || j === 6
    g.vertex(
      (r * Math.cos(t) + tilt * j * 0.24) * (ice ? 7 : 1),
      y,
      r * Math.sin(t) * (ice ? 5 : 1),
      seam ? 0.57 : 0.85 + 0.14 * Math.cos(t * 4 + phase),
      j === 9 ? 0.09 : 0,
      tint,
    )
  })
  return g.finish()
}

/** Broken shell chips and water-worn stones, deliberately different from a cliff. */
export function shingle(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  for (let i = 0; i < 12; i++) {
    const a = golden * i,
      d = i === 0 ? 0 : 0.4 + rand() * 0.51
    const radius = i === 0 ? 0.47 : 0.07 + rand() * 0.19
    const tint = new THREE.Color([0xb6a690, 0xe0c5a4, 0x83999c, 0xa4b3b2][i % 4]!)
    g.tube(7, 4, (j, t) => {
      const r = radius * [0.8, 1, 0.69, 0.01][j]! * (1 + Math.cos(3 * t + a) * 0.17)
      g.vertex(
        d * Math.cos(a) + r * Math.cos(t),
        radius * [-0.31, 0.12, 0.45, 0.55][j]!,
        0.65 * d * Math.sin(a) + r * Math.sin(t) * 0.73,
        0.42 + j * 0.19,
        0,
        tint,
      )
    })
  }
  return g.finish()
}

/** Low mats of button polyps. A dark oral disc sits inside each bright rim. */
export function buttons(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  for (let i = 0; i < 26; i++) {
    const a = golden * i,
      d = 0.76 * Math.sqrt(i / 26)
    const h = 0.18 + 0.36 * (1 - d) + rand() * 0.11
    const size = 0.104 + rand() * 0.079
    g.tube(8, 6, (j, t) => {
      const f = [-0.22, 0.48, 0.88, 1, 0.96, 0.87][j]!
      const r = size * [0.7, 0.67, 1, 0.92, 0.63, 0.001][j]!
      g.vertex(
        d * Math.cos(a) * (0.67 + 0.43 * f) + Math.cos(t) * r,
        f * h - 0.53 * r * Math.cos(t - a) * f,
        d * Math.sin(a) * (0.67 + 0.43 * f) + Math.sin(t) * r,
        [0.25, 0.51, 0.87, 1, 0.62, 0.21][j]!,
        j === 3 ? 0.82 : 0,
      )
    })
  }
  return g.finish()
}

// Rounded gorgonian fan with radiating ribs and discontinuous cross connections.
export function laceFan(seed: number) {
  const g = new Rings(),
    rand = mulberry32(seed)
  const ribs = 23
  function point(i: number, t: number) {
    const a = (i / (ribs - 1) - 0.5) * 2.46
    const length = 1.62 + 0.16 * Math.sin(i * 0.53 + seed) + 0.08 * Math.sin(i * 2.71)
    const v = a + 0.048 * Math.sin(t * 9 + i * 0.47)
    return new THREE.Vector3(
      t * length * Math.sin(v) * 0.89 + t * t * 0.19,
      0.12 + t * (length * Math.cos(v) * 0.74 + 0.5),
      t * (0.12 * Math.sin(i * 0.71) + 0.1 * Math.cos(t * 7 + i * 0.31)),
    )
  }
  for (let i = 0; i < ribs; i++) {
    g.tube(4, 12, (j, t) => {
      const v = j / 11,
        p = point(i, v)
      const r = j === 11 ? 0.004 : 0.012 + 0.025 * (1 - v) ** 2
      g.vertex(p.x + Math.cos(t) * r, p.y, p.z + Math.sin(t) * r, 0.44 + 0.54 * v, v ** 3 * 0.62)
    })
    if (i === 0) continue
    for (let row = 2; row <= 10; row++) {
      if (rand() < 0.23) continue
      const v = (row + rand() * 0.42) / 11
      const a = point(i - 1, v),
        b = point(i, v + rand() * 0.064)
      g.tube(3, 2, (j, t) => {
        const p = j ? a : b
        g.vertex(
          p.x,
          p.y + 0.011 * Math.cos(t),
          p.z + 0.011 * Math.sin(t),
          0.46 + 0.49 * v,
          v * 0.45,
        )
      })
    }
  }
  g.tube(7, 3, (j, t) => {
    const r = [0.14, 0.072, 0.018][j]!
    g.vertex(r * Math.cos(t), [-0.09, 0.16, 0.49][j]!, r * Math.sin(t), 0.39 + j * 0.09)
  })
  return g.finish()
}

/** Perforated glass sponge with crossing spiral ribs and a rolled lip. */
export function glassVase() {
  const g = new Rings()
  const porcelain = new THREE.Color(0xd0f4ff)
  g.tube(32, 27, (j, t) => {
    const f = Math.min(1, j / 23)
    const wave = Math.sin(8 * t + (j * Math.PI) / 2) * Math.sin(8 * t - (j * Math.PI) / 2)
    const radius =
      j >= 24
        ? [0.37, 0.31, 0.008][j - 24]!
        : 0.12 + 0.31 * Math.sin(f * Math.PI * 0.85) + 0.15 * f * f + 0.025 * wave
    const y = j >= 24 ? [2.17, 1.96, 1.68][j - 24]! : 2.18 * f - 0.04
    const lattice = wave > 0.3
    g.vertex(
      radius * Math.cos(t) + 0.12 * f * f,
      y,
      radius * Math.sin(t),
      j >= 24 ? 0.19 : 0.36 + 0.39 * f + 0.16 * wave,
      j === 23 ? 0.78 : 0,
      porcelain,
      lattice ? 0.21 : 0.035,
    )
  })
  return g.finish()
}

// Sample a shelf once when building its mesh. Both rows of colonies then share
// these local coordinates under every instance scale and translation.
export function shelfAnchors(geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute('position'),
    idx = geometry.getIndex()!
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    hit = new THREE.Vector3()
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  return Array.from({ length: 7 }, (_, i) => {
    const x = (i - 3) * 0.225,
      z = i % 2 ? 0.04 : 0.29
    ray.origin.set(x, 3, z)
    let y = -Infinity
    for (let k = 0; k < idx.count; k += 3) {
      a.fromBufferAttribute(pos, idx.getX(k))
      b.fromBufferAttribute(pos, idx.getX(k + 1))
      c.fromBufferAttribute(pos, idx.getX(k + 2))
      if (ray.intersectTriangle(a, b, c, false, hit)) y = Math.max(y, hit.y)
    }
    return { x, y, z }
  })
}
