import * as THREE from 'three'
import { WORLD_HALF } from '../sim/terrain'
import type { StyleUniforms } from './style'

/**
 * 海面：在遊玩平面（z = 0）上畫出清楚的波浪水線，上方是天空，下方是一圈亮光。
 * 鏡頭在水下往上看時，水中的東西在畫面上一定低於這條水線，所以天空只要畫在 z = 0 就不會穿幫。
 */
const WAVE_GLSL = `
  float wave(float x) {
    return (sin(x * 0.35 + uTime * 1.6) * 0.3 + sin(x * 0.13 - uTime * 0.9) * 0.5) * uWaveAmp;
  }`

const SEGMENTS = 3000

function strip(
  top: number,
  bottom: number,
  topColor: THREE.Color,
  bottomColor: THREE.Color,
  topAlpha = 1,
  bottomAlpha = 1,
): THREE.BufferGeometry {
  const w = WORLD_HALF * 2 + 400
  const g = new THREE.PlaneGeometry(w, 1, SEGMENTS, 1)
  const pos = g.getAttribute('position')
  const colors = new Float32Array(pos.count * 4)
  for (let i = 0; i < pos.count; i++) {
    const isTop = pos.getY(i) > 0
    pos.setY(i, isTop ? top : bottom)
    const c = isTop ? topColor : bottomColor
    colors.set([c.r, c.g, c.b, isTop ? topAlpha : bottomAlpha], i * 4)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return g
}

/** 整條帶子沿波浪上下移動；有 thick 時，水線以下的部分依 uThick 縮放（厚度跟著鏡頭距離調整）。 */
function waveMaterial(
  u: StyleUniforms,
  waveAmp: { value: number },
  thick: { value: number } | null,
  params: THREE.MeshBasicMaterialParameters,
  key: string,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
    depthWrite: false,
    ...params,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uWaveAmp = waveAmp
    shader.uniforms.uThick = thick ?? { value: 1 }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nuniform float uWaveAmp;\nuniform float uThick;\n${WAVE_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${thick ? 'if (transformed.y < 0.0) transformed.y *= uThick;' : ''}
        transformed.y += wave(transformed.x);`,
      )
  }
  mat.customProgramCacheKey = () => key
  return mat
}

export class WaterSurface {
  private readonly waveAmp = { value: 1 }
  private readonly lineThick = { value: 1 }
  private readonly glowThick = { value: 1 }

  constructor(scene: THREE.Scene, u: StyleUniforms) {
    // 天空：底邊貼著水線
    const sky = new THREE.Mesh(
      strip(260, 0, new THREE.Color(0x6cc6f2), new THREE.Color(0xe3f8ff)),
      waveMaterial(u, this.waveAmp, null, { depthWrite: true }, 'sky'),
    )
    // 水線：白色的浪花線，遠近都看得清楚
    const line = new THREE.Mesh(
      strip(0, -1, new THREE.Color(0xffffff), new THREE.Color(0xc9f4ff)),
      waveMaterial(u, this.waveAmp, this.lineThick, {}, 'waterline'),
    )
    line.position.z = 0.05
    // 水面下的亮光：加法混合，往下漸淡
    const glow = new THREE.Mesh(
      strip(0, -1, new THREE.Color(0x5fb8cc), new THREE.Color(0x000000), 1, 0),
      waveMaterial(
        u,
        this.waveAmp,
        this.glowThick,
        { transparent: true, blending: THREE.AdditiveBlending },
        'surface-glow',
      ),
    )
    glow.position.z = -0.5
    for (const m of [sky, line, glow]) m.frustumCulled = false
    scene.add(sky, line, glow)
  }

  /** dist：鏡頭到遊玩平面的距離。 */
  update(dist: number): void {
    this.waveAmp.value = Math.max(1, dist * 0.018)
    this.lineThick.value = dist * 0.006
    this.glowThick.value = dist * 0.06
  }
}
