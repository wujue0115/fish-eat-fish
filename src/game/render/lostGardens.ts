import * as THREE from 'three'
import { regionBlend, regionWidth } from '../sim/lostSea'
import { CLUSTER } from '../sim/kelp'

// Stylised silhouettes, in bank order. Each profile runs from the buried foot
// over the lip and back into the darker centre of the cup.
const forms = [
  {
    kind: 'archaeocyath',
    profile: [
      [0.12, 0],
      [0.14, 0.28],
      [0.31, 0.89],
      [0.32, 1],
      [0.24, 0.99],
      [0.18, 0.72],
      [0, 0.61],
    ],
    bend: 0.13,
    colors: [0xffbb72, 0xf79266, 0xf6dfaa],
    accents: ['tubeSponge', 'buttons'],
  },
  {
    kind: 'layerReef',
    profile: [
      [0.64, 0],
      [0.84, 0.22],
      [0.69, 0.3],
      [0.78, 0.39],
      [0.59, 0.51],
      [0.64, 0.58],
      [0.45, 0.72],
      [0.46, 0.78],
      [0.25, 0.9],
      [0, 0.92],
    ],
    bend: 0.06,
    colors: [0xbb935b, 0x92b490, 0xdfbe86],
    accents: ['pillar', 'barrel'],
  },
  {
    kind: 'saucer',
    profile: [
      [0.14, 0],
      [0.12, 0.34],
      [0.23, 0.63],
      [0.54, 0.82],
      [0.74, 1],
      [0.66, 0.99],
      [0.44, 0.89],
      [0.12, 0.76],
      [0, 0.74],
    ],
    bend: -0.14,
    colors: [0xff826f, 0xffb757, 0xd895df],
    accents: ['branch', 'table'],
  },
  {
    kind: 'rudist',
    profile: [
      [0.09, 0],
      [0.15, 0.46],
      [0.22, 0.88],
      [0.2, 0.94],
      [0.245, 0.96],
      [0.18, 1],
      [0, 1.04],
    ],
    bend: 0.19,
    colors: [0x9dbcdc, 0xeee0bd, 0xbd9ab6],
    accents: ['fan', 'buttons'],
  },
] as const

export function fossilGeometry(index: number) {
  const form = forms[index]!
  const sides = 16
  const geo = new THREE.LatheGeometry(
    form.profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  )
  const pos = geo.getAttribute('position')
  const colors = [],
    tips = []
  for (let i = 0; i < pos.count; i++) {
    const ring = i % form.profile.length
    const a = (2 * Math.PI * Math.floor(i / form.profile.length)) / sides
    const h = pos.getY(i)
    const flute = 1 + 0.053 * Math.cos(8 * a) + 0.07 * Math.sin(3 * a + h)
    pos.setXYZ(
      i,
      pos.getX(i) * flute + form.bend * h * h,
      h * (1 + 0.055 * Math.cos(3 * a) + 0.035 * Math.sin(5 * a)),
      pos.getZ(i) * flute,
    )
    const shade =
      (0.51 + 0.49 * h) *
      (ring > 4 && index !== 1 && index !== 3 ? 0.5 : 1) *
      (1 + 0.09 * Math.cos(8 * a))
    colors.push(shade, shade, shade)
    tips.push(index === 1 ? (ring % 2) * 0.32 : ring === 3 ? 0.56 : 0)
  }
  geo.computeVertexNormals()
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1))
  geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(pos.count), 1))
  return geo
}

type Piece =
  | (typeof forms)[number]['kind']
  | (typeof forms)[number]['accents'][number]
  | 'ledge'
  | 'gravel'
export function lostGarden(
  x0: number,
  r: (i: number) => number,
  emit: (piece: Piece, x: number, z: number, size: number, tint: number, rot: number) => void,
) {
  // Blend whole colonies by world position so a camera crossing never rerolls them.
  for (let j = 0; j < 6; j++) {
    const id = 9000 + j * 64
    const x = x0 + (((j % 3) + r(id)) / 3 - 0.5) * CLUSTER
    const z = j < 3 ? -2.8 - r(id + 1) * 2 : -10 - r(id + 1) * 9
    const bank = (Math.floor(x / regionWidth) + (r(id + 2) < regionBlend(x) ? 1 : 0)) & 3
    const form = forms[bank]!
    const scale = (j < 3 ? 1.8 : 4.2) * (0.72 + r(id + 3) * 0.72)
    const color = form.colors[Math.floor(r(id + 4) * 3)]!
    emit('ledge', x, z - scale * 1.4, scale * 1.15, 0x91a6ac, r(id + 5) * 6.28)
    for (let i = 0; i < 5; i++) {
      const n = id + 6 + i * 5
      const dx = (i - 2) * (0.53 + (bank % 2) * 0.09)
      const size = scale * (1 - 0.26 * Math.abs(i - 2)) * (0.72 + 0.48 * r(n))
      emit(
        i === 4 || i === 0 ? form.accents[i === 0 ? 0 : 1] : form.kind,
        x + dx * scale,
        z - r(n + 1) * scale,
        size,
        i === 4 ? form.colors[1] : color,
        r(n + 2) * 6.28,
      )
    }
    emit('gravel', x, 2 + r(id + 36) * 3, 0.6 + r(id + 37) * 0.55, 0xb1c1c4, r(id + 38) * 6.28)
  }
}
