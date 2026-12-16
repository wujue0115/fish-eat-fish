import * as THREE from 'three'
import { finalize, ellipsoid, tendril, v3 } from './geoParts'
import type { Species } from '../sim/species'
import { mulberry32 } from '../sim/math'

const TAU = Math.PI * 2
const club = new Set([
  'nomura',
  'tiburonia-granrojo',
  'barrel-jelly',
  'spotted-lagoon-jelly',
  'fried-egg',
  'upside-down-jelly',
])
const passive = new Set([
  'man-o-war',
  'by-the-wind-sailor',
  'blue-button',
  'pyrosome',
  'salp',
  'siphonophore',
  'comb-jelly',
  'bloodybelly-comb-jelly',
  'venus-girdle',
])
export function pulses(key: string) {
  return !passive.has(key)
}

// 四通道頂點色保留內部口腕，傘身透光而傘緣和紋路仍然清楚。
export function gelColors(g: THREE.BufferGeometry, sp: Species) {
  const c = g.getAttribute('color'),
    limb = g.getAttribute('aLimb'),
    glow = g.getAttribute('aGlow')
  const rgba = new Float32Array(c.count * 4)
  for (let i = 0; i < c.count; i++) {
    const alpha =
      limb.getX(i) === 1 || glow.getX(i) > 1
        ? 0.92
        : limb.getX(i) === 2
          ? 0.92
          : sp.body.variant === 'box'
            ? 0.54
            : sp.key === 'crystal-jelly'
              ? 0.48
              : 0.65
    rgba.set([c.getX(i), c.getY(i), c.getZ(i), alpha], i * 4)
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
  if (sp.key === 'upside-down-jelly') g.rotateZ(Math.PI)
  return g
}

export function medusa(sp: Species, parts: THREE.BufferGeometry[]) {
  const key = sp.key,
    b = sp.body,
    r = b.width,
    box = b.variant === 'box',
    egg = key === 'fried-egg',
    moon = key === 'moon-jelly',
    atolla = key === 'atolla'
  const h =
    key === 'helmet-jelly' ? 0.62 : moon ? 0.19 : key === 'spotted-lagoon-jelly' ? 0.41 : b.height
  const rand = mulberry32(key.charCodeAt(0) * 217 + key.length)
  const bell = new THREE.Color(sp.color),
    rim = new THREE.Color(sp.belly),
    accent = new THREE.Color(sp.fin)
  const radial = (a: number, y: number, d: number) => v3(Math.cos(a) * d, y, Math.sin(a) * d)
  const ink = (g: THREE.BufferGeometry, c: THREE.Color, role = 1, glow = 0.06) =>
    parts.push(finalize(g, c, glow, 0, role))
  if (key === 'venus-girdle') {
    const g = new THREE.PlaneGeometry(1, 0.105, 48, 6).rotateY(Math.PI / 2)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++)
      p.setXYZ(
        i,
        0.055 * Math.cos(p.getZ(i) * 9),
        p.getY(i) + 0.08 * Math.sin(p.getZ(i) * 10),
        p.getZ(i),
      )
    g.computeVertexNormals()
    ink(g, bell, 0, 0.15)
    for (const sign of [-1, 1]) {
      const pts = Array.from({ length: 18 }, (_, i) => {
        const z = i / 17 - 0.5
        return v3(0.055 * Math.cos(z * 9), 0.05 * sign + 0.08 * Math.sin(z * 10), z)
      })
      ink(
        tendril(pts, () => 0.006, 32),
        accent,
        1,
        0.6,
      )
    }
    return
  }
  if (key === 'blue-button') {
    ink(ellipsoid(0.32, 0.055, 0.32, 0, 0, 0, 24), new THREE.Color(0xdcaa50), 0)
    for (let i = 0; i < 42; i++) {
      const a = (i * TAU) / 42
      ink(
        tendril(
          [radial(a, 0, 0.29), radial(a, 0.01, 0.37), radial(a, -0.055, 0.44 + rand() * 0.06)],
          (u) => 0.016 - 0.009 * u,
          5,
          4,
        ),
        accent,
      )
    }
    return
  }
  // 傘頂到傘緣採用同一片曲面。箱水母使用圓角方形截面。
  const surface = (a: number, u: number) => {
    const t = u * Math.PI * 0.5
    const scallop = Math.cos(a * (atolla ? 20 : 8)) * u ** 5
    const radius = r * Math.sin(t) * (1 + 0.024 * scallop)
    const square = (v: number) => (box ? Math.sign(v) * Math.abs(v) ** 0.36 * 0.87 : v)
    let y = h * Math.cos(t) ** (box ? 0.5 : 1) - 0.018 * scallop
    if (egg) y = h * (0.36 * Math.cos(t) + 0.95 * Math.exp(-u * u * 17))
    if (atolla) y -= 0.05 * Math.exp(-((u - 0.57) ** 2) * 260)
    return v3(radius * square(Math.cos(a)), y, radius * square(Math.sin(a)))
  }
  const g = new THREE.PlaneGeometry(1, 1, 64, 14)
  const p = g.getAttribute('position'),
    colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const a = ((i % 65) * TAU) / 64,
      u = Math.floor(i / 65) / 14,
      v = surface(a, u)
    p.setXYZ(i, v.x, v.y, v.z)
    const c = bell.clone().lerp(rim, u ** 3 * 0.65)
    if (egg) c.lerp(new THREE.Color(0xff9e14), 1 - Math.min(1, Math.max(0, (u - 0.21) * 14)))
    else if (b.pattern === 'stripes' || key === 'sea-nettle')
      c.lerp(accent, 0.68 * Math.max(0, Math.cos(a * 16)) ** 3)
    else if (key === 'spotted-lagoon-jelly' || key === 'mauve-stinger')
      c.lerp(rim, Math.sin(a * 12 + u * 9) * Math.sin(u * 31) > 0.52 ? 1 : 0)
    colors.push(c.r, c.g, c.b)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const ring = Array.from({ length: 65 }, (_, i) => surface((TAU * i) / 64, 1))
  ink(
    tendril(ring, () => 0.012, 72, 5),
    accent,
    2,
    sp.glow * 0.4,
  )
  if (moon)
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + Math.PI / 4
      const pts = Array.from({ length: 17 }, (_, j) => {
        const t = a + 0.6 + (5 * j) / 16
        return radial(a, h * 0.83, 0.145).add(radial(t, 0, 0.076))
      })
      ink(
        tendril(pts, () => 0.016),
        new THREE.Color(0x9950aa),
        2,
      )
    }
  if (key === 'stygiomedusa-gigantea') {
    // 四條扁平口腕，沿長軸轉動寬面，末端逐漸收窄。
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + 0.42
      const pts = Array.from({ length: 25 }, (_, j) => {
        const u = j / 24
        return radial(a + 0.45 * Math.sin(u * 8 + a), 0.08 - u * (3.9 + i * 0.21), 0.11 + u * 0.61)
      })
      const g = tendril(pts, (u) => 0.105 * (1 - u ** 3), 32, 8)
      const p = g.getAttribute('position')
      for (let j = 0; j < p.count; j++) {
        const angle = a - p.getY(j) * 1.2
        const center = pts[Math.round((Math.floor(j / 9) * 24) / 32)]!
        const x = p.getX(j) - center.x,
          z = p.getZ(j) - center.z
        const d = (x * Math.cos(angle) + z * Math.sin(angle)) * 0.72
        p.setXYZ(j, p.getX(j) - d * Math.cos(angle), p.getY(j), p.getZ(j) - d * Math.sin(angle))
      }
      g.computeVertexNormals()
      ink(g, bell)
    }
    parts.push(finalize(g, null, sp.glow * 0.16))
    return
  }
  const n = box
    ? 4
    : key === 'barrel-jelly' || key === 'upside-down-jelly' || egg || key === 'spotted-lagoon-jelly'
      ? 0
      : moon
        ? 48
        : key === 'mauve-stinger'
          ? 8
          : key === 'helmet-jelly'
            ? 12
            : key === 'lions-mane'
              ? 48
              : (b.arms ?? 16)
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n + (box ? Math.PI / 4 : 0)
    const count = key === 'box-jelly' ? 5 : 1
    for (let j = 0; j < count; j++) {
      const root = surface(a + (j - (count - 1) / 2) * 0.07, 1)
      const length =
        atolla && i === 0
          ? 2.4
          : moon
            ? 0.13
            : key === 'nomura'
              ? 0.63
              : (b.limb ?? 1) * (0.54 + rand() * 0.45)
      const pts = Array.from({ length: 10 }, (_, k) => {
        const u = k / 9
        return root
          .clone()
          .add(
            v3(0.046 * u * Math.sin(i + 8 * u), -length * u, 0.09 * u * Math.cos(i * 4 + 10 * u)),
          )
      })
      ink(
        tendril(pts, (u) => (moon ? 0.007 : 0.011) * (1 - u * 0.83), length > 1 ? 18 : 8, 4),
        accent,
      )
    }
  }
  if (!box) {
    const thick = club.has(key),
      arms = thick ? 8 : 4
    for (let i = 0; i < arms; i++) {
      const a = (TAU * i) / arms
      const length = moon
        ? 0.24
        : thick
          ? key === 'nomura'
            ? 1.04
            : 0.52
          : Math.min(1.7, (b.limb ?? 0.6) * 0.68)
      const pts = Array.from({ length: 12 }, (_, j) => {
        const u = j / 11
        return radial(
          a + u * 0.62 + 0.13 * Math.sin(13 * u),
          0.08 - length * u,
          0.07 + u * (thick ? 0.26 : 0.12),
        )
      })
      ink(
        tendril(
          pts,
          (u) => (thick ? 0.073 : 0.046) * (0.85 + 0.22 * Math.sin(51 * u)) * (1 - u ** 4),
          32,
          8,
        ),
        rim.clone().lerp(bell, 0.48),
      )
      if (thick)
        for (let j = 5; j <= 10; j += 2) {
          const v = pts[j]!
          ink(
            ellipsoid(0.035, 0.056, 0.034, v.x, v.y, v.z, 7),
            egg ? new THREE.Color(0x7640af) : accent,
          )
        }
    }
  }
  const rays = key === 'crystal-jelly' ? 40 : key === 'flower-hat-jelly' ? 24 : moon ? 12 : 8
  for (let i = 0; i < rays; i++) {
    const a = (i * TAU) / rays
    const pts = Array.from({ length: 10 }, (_, j) => surface(a, 0.16 + (0.84 * j) / 9))
    ink(
      tendril(pts, () => 0.004, 11, 4),
      rim,
      1,
      sp.glow * 0.22,
    )
    if (b.photophores || key === 'flower-hat-jelly') {
      const v = pts[9]!
      ink(ellipsoid(0.014, 0.019, 0.014, v.x, v.y, v.z, 5), accent, 2, 0.9)
    }
  }
  parts.push(finalize(g, null, sp.glow * 0.16))
}
