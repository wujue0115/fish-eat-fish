import * as THREE from 'three'
import type { Species } from '../sim/species'
import {
  eye,
  ellipsoid,
  finalize,
  LIMB,
  rod,
  sphere,
  tendril,
  tube,
  v3,
  speciesPaint,
} from './geoParts'

type Parts = THREE.BufferGeometry[]
type Point = THREE.Vector3
const color = (hex: number) => new THREE.Color(hex)
const ivory = color(0xffeed0)
const ink = color(0x101424)
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t)

// 步足各節共享相同的步相，前後交替。末節向內勾，腳尖逐漸收細。
function leg(
  parts: Parts,
  points: Point[],
  r: number,
  base: THREE.Color,
  accent: THREE.Color,
  phase: number,
) {
  const role = LIMB.stepA + (phase & 1)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!
    const last = i === points.length - 1
    parts.push(
      finalize(
        rod(a, b, r, last ? 0.001 : r * 0.78, 6),
        last ? mix(base, ink, 0.33) : base,
        0,
        0,
        role,
      ),
    )
    if (!last) parts.push(finalize(sphere(r, b.x, b.y, b.z, 5), accent, 0, 0, role))
    r *= 0.77
  }
}

// 以掌心為原點，讓兩指沿弧線朝相反方向張開。
function pincer(
  parts: Parts,
  p: Point,
  k: number,
  dir: number,
  angle: number,
  base: THREE.Color,
  type: 'normal' | 'fiddler' | 'crusher' | 'cutter' | 'flat' = 'normal',
) {
  const crusher = type === 'crusher'
  const fiddler = type === 'fiddler'
  const depth = type === 'flat' ? 0.23 : 0.48
  const height = crusher ? 0.76 : type === 'cutter' ? 0.4 : 0.62
  const palm = ellipsoid(depth * k, height * k, 0.83 * k, 0, 0, 0, 12)
    .rotateX(-angle * dir)
    .translate(p.x, p.y, p.z)
  parts.push(finalize(palm, base, 0, 1))
  const at = (a: number, b: number) => {
    const u = a * (fiddler ? 1.42 : type === 'cutter' ? 1.19 : 1)
    const v = b * (fiddler ? 1.24 : crusher ? 1.13 : type === 'cutter' ? 0.73 : 1)
    return v3(
      p.x,
      p.y + k * (Math.sin(angle) * u + Math.cos(angle) * v),
      p.z + dir * k * (Math.cos(angle) * u - Math.sin(angle) * v),
    )
  }
  for (const s of [-1, 1]) {
    const jaw = tendril(
      [
        at(0.24, s * 0.28),
        at(0.85, s * 0.44),
        at(1.36, s * 0.37),
        at(s > 0 ? 1.76 : 1.62, s * 0.14),
      ],
      (t) => k * (crusher ? 0.395 : type === 'cutter' ? 0.19 : 0.29) * (1 - 0.93 * t),
      9,
      6,
    )
    const finger = mix(base, ivory, fiddler ? 0.53 : 0.08)
    parts.push(finalize(jaw, finger, 0, 1))
    if (crusher)
      for (const u of [0.86, 1.17, 1.41]) {
        const q = at(u, s * 0.23)
        parts.push(finalize(sphere(k * 0.107, q.x, q.y, q.z, 6), finger, 0))
      }
  }
}

export function crab(sp: Species, parts: Parts) {
  const b = sp.body,
    key = sp.key
  const hermit = b.variant === 'hermit',
    spider = b.variant === 'seaspider',
    seaSpider = key === 'sea-spider'
  const soldier = key === 'soldier-crab'
  const fiddler = key === 'fiddler-crab'
  const spanner = key === 'spanner-crab'
  const W = soldier ? 0.211 : spanner ? 0.242 : hermit ? 0.18 : spider ? b.width * 0.62 : b.width
  const H = seaSpider ? 0.035 : soldier ? 0.202 : fiddler ? 0.105 : b.height * 0.78
  const D = W * (spanner ? 1.38 : soldier ? 1 : 0.7),
    L = b.limb ?? 0.5
  const shell = color(fiddler ? 0x584155 : sp.color),
    rim = color(sp.belly),
    claw = color(fiddler ? 0xd07732 : sp.fin)
  const walking = soldier ? color(0xdad4de) : mix(shell, claw, 0.3)
  const swimmer = key === 'swimming-crab' || key === 'gazami-crab'
  const paint = speciesPaint(sp, shell.getHex())
  const rings = Array.from({ length: 25 }, (_, i) => {
    const t = i / 12 - 1,
      f = Math.max(0, 1 - t * t) ** (swimmer ? 0.76 : fiddler ? 0.2 : 0.44)
    return [0, t * W, D * f, H * f, H * 0.7 * f] as const
  })
  parts.push(
    finalize(
      tube(
        rings,
        (x, y, z, c) => {
          paint(x, y, z, c)
          if (fiddler && x < -0.28) c.lerp(ivory, 0.52)
          if (swimmer) c.copy(shell).multiplyScalar(y < -0.08 ? 0.62 : 1)
          if (soldier) c.setHex(y < -0.1 ? 0xc8c3b1 : 0x567ead)
        },
        20,
      ),
      null,
      0,
      1,
    ),
  )
  parts.push(finalize(ellipsoid(D * 0.84, H * 0.39, W * 0.83, -D * 0.19, -H * 0.37, 0), rim, 0, 1))
  // 細長口吻從頭部下方伸出，海蜘蛛沒有蟹螯或寬背甲。
  if (seaSpider) {
    parts.push(finalize(rod(v3(0, 0, 0), v3(-0.16, -0.112, 0.085), 0.024, 0.015), shell, 0, 1))
  }
  if (swimmer || spanner || key === 'porcelain-crab') {
    const spot = key === 'porcelain-crab' ? color(0x94362c) : ivory
    const count = key === 'gazami-crab' ? 3 : 19
    for (let i = 0; i < count; i++) {
      const t = (((i * 0.618 + 0.5) % 1) - 0.5) * 1.56
      const a = 0.25 + (i % 4) * 0.31
      const r = Math.pow(1 - t * t, swimmer ? 0.76 : 0.44)
      parts.push(
        finalize(
          sphere(i % 3 === 0 ? 0.015 : 0.01, -D * r * Math.cos(a), H * r * Math.sin(a), W * t, 5),
          spot,
          0,
        ),
      )
    }
  }
  if (!seaSpider) {
    // 顎足和額緣，避開眼柄。
    for (const side of [-1, 1]) {
      const jaw = ellipsoid(0.022, H * 0.19, W * 0.105, 0, 0, 0, 8).rotateX(0.28 * side)
      jaw.translate(-D * 0.99, -H * 0.12, W * 0.098 * side)
      parts.push(finalize(jaw, mix(shell, ink, 0.36), 0))
      const start = v3(-D * 0.96, H * 0.16, side * W * 0.16)
      parts.push(
        finalize(rod(start, v3(-D * 1.19, H * 0.52, side * W * 0.23), 0.009, 0.002), shell, 0),
      )
    }
  }
  if (hermit) {
    // 螺殼開口藏在頭後，螺紋朝向鏡頭。
    parts.push(finalize(ellipsoid(0.21, 0.238, 0.25, 0.1, 0.185, -0.044, 18), claw, 0, 1))
    const coil = Array.from({ length: 29 }, (_, i) => {
      const a = i * 0.45,
        r = 0.016 + i * 0.007
      return v3(
        0.095 - 0.218 * Math.sqrt(1 - (r / 0.25) ** 2),
        0.185 + Math.cos(a) * r,
        -0.044 + Math.sin(a) * r,
      )
    })
    parts.push(
      finalize(
        tendril(coil, (t) => 0.009 + 0.019 * t, 46, 6),
        color(0xb56d48),
        0,
      ),
    )
  }
  if (key === 'sponge-crab') {
    for (let i = -1; i <= 1; i++)
      parts.push(
        finalize(
          ellipsoid(0.19, 0.155, 0.15, 0.04, 0.18 - 0.038 * i * i, i * 0.14),
          color(0xf5a444),
          0,
          1,
        ),
      )
  }
  for (const s of [-1, 1]) {
    if (swimmer)
      parts.push(
        finalize(rod(v3(0, 0, s * W * 0.83), v3(0.03, 0.04, s * W * 1.31), 0.051, 0), shell, 0, 1),
      )
    if (!b.eyeless && !seaSpider) {
      const end = v3(
        -D * 0.95,
        H * (fiddler ? 2.27 : hermit ? 1.48 : 0.92),
        s * W * (fiddler ? 0.26 : 0.39),
      )
      const r = Math.min(fiddler ? 0.022 : 0.031, W * 0.132)
      parts.push(
        finalize(rod(v3(-D * 0.72, H * 0.29, s * W * 0.34), end, r * 0.72, r * 0.54), shell, 0),
      )
      parts.push(...eye(end.x, end.y, end.z, r * 1.2, -1))
    }
    const n = key === 'porcelain-crab' ? 3 : (b.arms ?? 4)
    for (let i = 0; i < n; i++) {
      const f = i / Math.max(1, n - 1),
        x = (f - 0.4) * D * 1.55
      const knee = W * 0.84 + L * (0.15 + 0.27 * f)
      const foot = W * 0.78 + L * (0.22 + 0.41 * f)
      const step = -H * 0.67 - L * (0.31 - 0.055 * f)
      const tip = v3(x, step, s * foot)
      leg(
        parts,
        [
          v3(x * 0.6, -H * 0.16, s * W * 0.65),
          v3(x, 0.02 + L * (0.04 + 0.15 * f), s * knee),
          v3(x, step * 0.49, s * (foot + 0.073 * L)),
          tip,
        ],
        Math.min(0.038, 0.016 + W * 0.047),
        walking,
        soldier ? color(0x7e549d) : mix(shell, rim, 0.4),
        i + (s > 0 ? 1 : 0),
      )
      if (key === 'king-crab' || key === 'spider-crab') {
        const kneePoint = v3(x, 0.02 + L * (0.04 + 0.15 * f), s * knee)
        for (let j = 0; j < 3; j++) {
          const stud = kneePoint
            .clone()
            .lerp(v3(x, step * 0.49, s * (foot + 0.073 * L)), 0.12 + 0.29 * j)
          if (key === 'spider-crab')
            parts.push(
              finalize(
                sphere(0.024, stud.x, stud.y, stud.z, 5),
                ivory,
                0,
                0,
                LIMB.stepA + ((i + (s > 0 ? 1 : 0)) & 1),
              ),
            )
          else
            parts.push(
              finalize(
                rod(stud, v3(x, stud.y + 0.035, stud.z + s * 0.052), 0.021, 0),
                claw,
                0,
                0,
                LIMB.stepA + ((i + (s > 0 ? 1 : 0)) & 1),
              ),
            )
        }
      }
      if (swimmer && i === n - 1)
        parts.push(
          finalize(
            ellipsoid(0.015, 0.062, 0.036, x, step + 0.032, s * foot),
            claw,
            0,
            1,
            LIMB.stepA + ((i + (s > 0 ? 1 : 0)) & 1),
          ),
        )
    }
    if (!b.claw) continue
    const k = soldier
      ? 0.043
      : swimmer
        ? 0.079
        : fiddler
          ? s > 0
            ? 0.169
            : 0.057
          : hermit
            ? s < 0
              ? 0.094
              : 0.065
            : Math.min(0.15, 0.058 + b.claw * 0.26)
    const palm = v3(
      -D - 0.055,
      H * 0.1 + k * 0.55,
      s * (swimmer ? W + L * 0.49 : W * 0.85 + k * 0.86),
    )
    if (fiddler && s > 0) {
      palm.y += 0.06
      palm.z += 0.084
    }
    if (swimmer) palm.y += 0.075
    if (soldier) palm.y = -H * 0.44
    const elbow = v3(-D * 0.82, -H * 0.42, palm.z * 0.9)
    parts.push(
      finalize(rod(v3(-D * 0.4, 0, s * W * 0.65), elbow, k * 0.38, k * 0.31), walking, 0, 1),
    )
    parts.push(finalize(rod(elbow, palm, k * 0.32, k * 0.38), claw, 0, 1))
    if (key === 'boxer-crab') {
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4
        parts.push(
          finalize(
            sphere(
              0.052,
              palm.x - 0.02 * Math.sin(a * 3),
              palm.y + 0.065 * Math.cos(a),
              palm.z + 0.065 * Math.sin(a),
              6,
            ),
            j % 2 ? ivory : color(0xffacaa),
            0,
            1,
          ),
        )
      }
    } else
      pincer(
        parts,
        palm,
        k,
        -s,
        swimmer ? 0.47 : fiddler ? 0.35 : 0.86,
        claw,
        fiddler && s > 0 ? 'fiddler' : spanner ? 'flat' : 'normal',
      )
  }
  if (b.spikes) {
    for (let i = 0; i < Math.min(17, b.spikes); i++) {
      const t = (i / Math.max(1, Math.min(17, b.spikes) - 1) - 0.5) * 1.64
      const y = H * Math.sqrt(1 - t * t)
      parts.push(
        finalize(
          rod(
            v3(0, y * 0.84, t * W),
            v3(-0.015, y + 0.026 + (i % 3) * 0.012, t * W * 1.07),
            0.021,
            0,
          ),
          mix(shell, rim, 0.25),
          0,
          1,
        ),
      )
    }
  }
  return 1 / Math.max(1, 2 * (W * 0.83 + L * 0.6))
}

// 蝦與龍蝦共用頭胸甲與六節腹甲。截面在每一節後緣收窄，避免節與節之間露出空隙。
export function shrimp(sp: Species, parts: Parts) {
  if (sp.key === 'sea-firefly') return ostracod(parts)
  const b = sp.body,
    v = b.variant,
    key = sp.key
  const lobster = b.kind === 'lobster',
    amph = v === 'amphipod' || key === 'ice-amphipod',
    mantis = v === 'mantis',
    slipper = v === 'slipper'
  const american = key === 'american-lobster',
    cleaner = key === 'cleaner-shrimp',
    zebra = key === 'zebra-mantis'
  const krill = key === 'krill',
    vent = key === 'vent-shrimp'
  const H =
      key === 'ice-amphipod'
        ? 0.136
        : b.height * (zebra ? 0.73 : slipper ? 0.82 : cleaner ? 0.77 : 1),
    W = b.width * (slipper ? 1.3 : 1)
  const base = color(american ? 0x515337 : krill ? 0xdca4a1 : sp.color),
    accent = color(american ? 0x677e87 : cleaner ? 0xf3ad42 : sp.fin),
    belly = color(cleaner ? 0xffc257 : sp.belly)
  if (key === 'waptia') {
    for (const side of [-1, 1]) {
      const valve = ellipsoid(W * 0.56, H * 1.12, 0.192, side * W * 0.65, H * 0.13, 0.142)
      parts.push(finalize(valve, mix(base, belly, 0.32), 0, 1))
    }
  }
  const blind = key === 'blind-white-crab'
  const squat = blind || key === 'squat-lobster' || key === 'yeti-crab'
  const paint = speciesPaint(sp, base.getHex(), belly.getHex())
  const fleck = color(0xa65827)
  const curve = (u: number) =>
    squat
      ? 0.04 - 0.235 * Math.max(0, 1 - u / 0.43) ** 2
      : amph
        ? H * (1.25 * Math.sin(Math.PI * u) - 0.6)
        : H * (0.28 - (lobster ? 0.64 : 1.8) * (1 - u) ** 2)
  const radius = (u: number) =>
    u < 0.57 ? 0.33 + 1.17 * u : Math.sqrt(Math.max(0, 1 - ((u - 0.57) / 0.43) ** 3))
  const steps = 40
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps
    const f = radius(u) * (i === 0 ? 0 : i < 24 ? [0.91, 1.065, 1.035, 1][i % 4]! : 1)
    // 鎧甲蝦把腹部折回胸部下方，尾扇朝前。
    const z =
      squat && u < 0.55
        ? 0.0575 - 0.188 * Math.sin(((0.55 - u) * Math.PI) / 0.62)
        : -0.41 + 0.85 * u
    return [curve(u), z, W * f, H * f, H * f * 0.8] as const
  })
  const body = tube(
    rings,
    (x, y, z, c) => {
      paint(x, y, z, c)
      const i = Math.round((z + 0.5) * steps)
      if (i < 24 && i % 4 === 0) c.multiplyScalar(0.48)
      if (i < 24 && i % 4 === 1) c.lerp(belly, 0.22)
      if (cleaner) c.copy(y > 0.31 ? ivory : y > 0.05 ? base : belly)
      if (american && Math.sin(i * 28 + x * 48 + y * 30) > 0.92) c.lerp(fleck, 0.62)
      if (key === 'tiger-prawn') c.setHex(i % 5 < 2 ? 0x342f27 : i % 5 === 2 ? 0xd8c083 : 0x716b49)
      if (key === 'spiny-lobster') {
        if (i < 24) c.setHex(i % 4 === 0 ? 0x173d3c : 0x337e70)
        else c.setHex(Math.sin(x * 45 + i * 0.76 + y * 24) > 0.54 ? 0xd4b365 : 0x275d56)
      }
      if (zebra) c.setHex(i % 4 < 2 ? 0x473125 : 0xe2cca6)
      if (vent && y > 0.24 && z > 0.07) c.copy(ivory)
      if (krill) c.setHex(Math.sin(i * 14 + x * 90 + y * 63) > 0.85 ? 0xb45145 : 0xe6ccc1)
      if (mantis && key === 'mantis-shrimp' && i < 24 && i % 4 === 1) c.copy(accent)
    },
    16,
  )
  parts.push(finalize(body, null, sp.glow * 0.1, 1))
  if (key === 'spiny-lobster')
    for (let j = 0; j < 6; j++) {
      const [y, z, w] = rings[4 * j + 2]!
      for (const side of [-1, 1]) parts.push(finalize(sphere(0.014, side * w, y, z, 5), ivory, 0))
    }
  const tailY = curve(0.04)
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.22,
      length = amph ? 0.054 : 0.102
    const leaf = ellipsoid(0.027, 0.038, length, 0, 0, -length, 8)
    leaf
      .rotateX((squat ? Math.PI + 0.22 : lobster ? -0.15 : -0.6) + a)
      .rotateY(a * 0.95)
      .translate(0, tailY, squat ? rings[1]![1] : -0.375)
    parts.push(finalize(leaf, mix(base, accent, Math.abs(i) * 0.44), 0, 1))
    if (cleaner && i !== 0)
      parts.push(finalize(sphere(0.019, i * 0.029, tailY - 0.075, -0.49, 6), ivory, 0))
  }
  const count = mantis ? 3 : amph ? 7 : (b.arms ?? 5)
  for (const side of [-1, 1]) {
    const far = side > 0
    const tint = far ? accent.clone().multiplyScalar(0.64) : accent
    const reach = b.limb ?? 0.3
    for (let j = 0; j < count; j++) {
      const t = j / Math.max(1, count - 1)
      const u = amph ? 0.22 + t * 0.66 : 0.55 + t * 0.34
      const z = -0.41 + 0.85 * u,
        y = curve(u) - H * radius(u) * 0.5
      const dz = (t - 0.45) * (lobster ? 0.27 : 0.18) + (far ? 0.023 : -0.023)
      const low = amph ? y - 0.15 : -H * 0.5 - reach * (lobster ? 0.57 : 0.47)
      leg(
        parts,
        [
          v3(side * W * 0.53, y, z),
          v3(side * W * 1.3, y - 0.022, z + dz * 0.66),
          v3(side * W * 1.65, low * 0.78, z + dz),
          v3(side * W * 1.55, low, z + dz - 0.03),
        ],
        lobster ? 0.019 : 0.011,
        tint,
        mix(tint, belly, 0.5),
        j + (far ? 1 : 0),
      )
    }
    if (!lobster && !amph)
      for (let i = 1; i <= 5; i++) {
        const u = i * 0.086,
          z = -0.41 + u * 0.85,
          y = curve(u) - H * radius(u) * 0.62
        const fin = ellipsoid(0.009, 0.057, 0.016, 0, -0.045, 0, 6)
          .rotateX(0.63)
          .translate(side * W * 0.33, y, z)
        parts.push(finalize(fin, mix(tint, belly, 0.32), 0, 0, LIMB.limb))
      }
    const hy = curve(0.92)
    if ((!b.eyeless || key === 'squat-lobster') && !vent) {
      const p = v3(side * W * 0.64, hy + H * (mantis ? 1.03 : 0.68), 0.387 + (far ? 0.016 : 0))
      const r = mantis ? 0.039 : lobster ? 0.021 : 0.023
      parts.push(finalize(rod(v3(side * W * 0.43, hy, 0.32), p, r * 0.67, r * 0.48), base, 0))
      if (!mantis) p.x += side * 0.007
      parts.push(...eye(p.x, p.y, p.z, r * 1.3, side))
    }
    const ant = b.antenna ?? 0.56
    if (slipper) {
      const blade = ellipsoid(W * 0.59, 0.028, 0.116, 0, 0, 0)
        .rotateX(0.18)
        .rotateY(side * 0.38)
        .translate(side * W * 0.46, 0, 0.47)
      parts.push(finalize(blade, accent, 0, 1))
    } else if (ant > 0) {
      const len = Math.sqrt(ant) * (v === 'spiny' || cleaner ? 1.02 : 0.68) * (far ? 0.81 : 1),
        rise = far ? 0.22 : 0.37
      const feeler = tendril(
        [
          v3(side * W * 0.42, hy, 0.372),
          v3(side * W, hy + len * rise * 0.7, 0.41 + len * 0.24),
          v3(side * (W + 0.05), hy + len * rise, 0.4 + len * 0.63),
          v3(side * (W + 0.1), hy + len * (far ? 0.04 : 0.17), 0.4 + len),
        ],
        (t) => (v === 'spiny' ? 0.023 : 0.012) * (1 - 0.89 * t),
        15,
        5,
      )
      parts.push(finalize(feeler, cleaner ? ivory : tint, 0, 0, LIMB.fin))
    }
    if (zebra) {
      const joint = v3(side * 0.1, -0.145, 0.29),
        wrist = v3(side * 0.12, -0.18, 0.56)
      parts.push(finalize(rod(v3(side * 0.07, 0, 0.35), joint, 0.027, 0.024), base, 0, 1))
      parts.push(finalize(rod(joint, wrist, 0.025, 0.02), accent, 0, 1))
      parts.push(finalize(rod(wrist, v3(side * 0.12, -0.108, 0.34), 0.015, 0), ivory, 0, 1))
    } else if (mantis) {
      const elbow = v3(side * 0.086, -0.14, 0.27),
        tip = v3(side * 0.1, -0.072, 0.485)
      parts.push(finalize(rod(elbow, tip, 0.037, 0.028), tint, 0, 1))
      parts.push(
        finalize(rod(v3(side * 0.06, 0, 0.35), elbow, 0.038, 0.027), color(0x1b858a), 0, 1),
      )
      parts.push(
        finalize(ellipsoid(0.04, 0.065, 0.042, tip.x, tip.y, tip.z), color(0xff743e), 0, 1),
      )
    } else if (b.claw) {
      const k =
        Math.min(blind ? 0.053 : squat ? 0.084 : 0.145, b.claw * 0.31) *
        (far ? (key === 'pistol-shrimp' ? 0.34 : 0.76) : 1)
      const elbow = v3(side * W * 1.21, -H * 0.86, 0.36)
      const palm = v3(
        side * (W + 0.09),
        -H * 0.47 + (far ? 0.085 : -0.024),
        (squat && !blind ? 0.77 : 0.42) + k * 1.02,
      )
      parts.push(finalize(rod(v3(side * W * 0.54, 0, 0.24), elbow, k * 0.32, k * 0.25), base, 0, 1))
      parts.push(finalize(rod(elbow, palm, k * 0.25, k * 0.46), tint, 0, 1))
      if (key === 'harlequin-shrimp') {
        parts.push(finalize(ellipsoid(0.028, 0.102, 0.148, palm.x, palm.y, palm.z), ivory, 0, 1))
        parts.push(
          finalize(ellipsoid(0.012, 0.05, 0.069, palm.x + side * 0.025, palm.y, palm.z), accent, 0),
        )
      } else
        pincer(
          parts,
          palm,
          k,
          1,
          far ? 0.38 : 0.1,
          american ? base : mix(base, tint, 0.55),
          american || key === 'european-lobster' ? (far ? 'cutter' : 'crusher') : 'normal',
        )
      if (key === 'yeti-crab')
        for (let i = 0; i < 10; i++) {
          const p = elbow.clone().lerp(palm, i / 10)
          parts.push(finalize(rod(p, v3(p.x, p.y - 0.085, p.z - 0.03), 0.018, 0), ivory, 0))
        }
    }
  }
  if (!amph && !slipper && !mantis)
    parts.push(finalize(rod(v3(0, H * 0.55, 0.28), v3(0, H * 1.02, 0.52), 0.035, 0), base, 0, 1))
  for (let i = 0; i < (squat ? 0 : (b.spikes ?? 0)); i++) {
    const u = 0.52 + 0.38 * ((i * 0.618) % 1),
      a = i * 2.4
    const normal = v3(Math.sin(a), Math.abs(Math.cos(a)), 0)
    const start = v3(W * normal.x * 0.92, curve(u) + H * normal.y * 0.92, -0.41 + 0.85 * u)
    const tip = start
      .clone()
      .addScaledVector(normal, 0.044)
      .add(v3(0, 0, 0.024))
    parts.push(finalize(rod(start, tip, 0.015, 0), accent, 0))
  }
  for (let i = 0; i < (b.photophores ?? 0); i++) {
    const u = 0.18 + (0.53 * i) / Math.max(1, (b.photophores ?? 1) - 1)
    parts.push(
      finalize(sphere(0.02, 0, curve(u) - H * radius(u) * 0.8, -0.41 + 0.85 * u, 6), accent, 1.6),
    )
  }
}

// 海螢屬介形蟲，附肢從兩片卵圓形殼瓣間伸出。
function ostracod(parts: Parts) {
  for (const side of [-1, 1]) {
    parts.push(
      finalize(ellipsoid(0.177, 0.275, 0.45, side * 0.137, 0, 0, 16), color(0x8496a4), 0.09, 1),
    )
    const start = v3(side * 0.065, -0.08, 0.346)
    for (let i = 0; i < 3; i++) {
      const tip = v3(side * 0.145, -0.11 - i * 0.082, 0.56 - i * 0.04)
      parts.push(finalize(rod(start, tip, 0.016, 0.003), ivory, 0.1, 0, LIMB.fin))
    }
    parts.push(...eye(side * 0.222, 0.06, 0.359, 0.04, side))
  }
  parts.push(finalize(ellipsoid(0.074, 0.058, 0.24, 0, -0.23, 0.04), color(0x40ceff), 1.2))
}
