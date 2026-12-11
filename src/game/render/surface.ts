import * as THREE from 'three'
import type { StyleUniforms } from './style'

/**
 * 海面：在遊玩平面（z = 0）上畫出清楚的波浪水線，上方是天空，下方是一圈亮光。
 * 鏡頭在水下往上看時，水中的東西在畫面上一定低於這條水線，所以天空只要畫在 z = 0 就不會穿幫。
 */
const WAVE_GLSL = `
  float wave(float x) {
    return (sin(x * 0.05 + uTime * 0.45) * 0.5
      + sin(x * 0.11 - uTime * 0.6) * 0.3
      + sin(x * 0.23 + uTime * 0.8) * 0.12) * uWaveAmp;
  }`

/** 海面帶子的寬度：跟著鏡頭移動，所以只要比畫面寬就好。波浪長而緩，看起來才不會抖。 */
const WIDTH = 2000
const SEGMENTS = 1000
/** 帶子每次對齊到這個倍數，避免每幀移動造成頂點在波浪上滑動。 */
const SNAP = 100

function strip(
  top: number,
  bottom: number,
  topColor: THREE.Color,
  bottomColor: THREE.Color,
  topAlpha = 1,
  bottomAlpha = 1,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(WIDTH, 1, SEGMENTS, 1)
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
        transformed.y += wave(transformed.x + modelMatrix[3].x);`,
      )
  }
  mat.customProgramCacheKey = () => key
  return mat
}

export class WaterSurface {
  private readonly waveAmp = { value: 1 }
  private readonly lineThick = { value: 1 }
  private readonly glowThick = { value: 1 }
  private readonly meshes: THREE.Mesh[]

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
    this.meshes = [sky, line, glow]
    for (const m of this.meshes) m.frustumCulled = false
    scene.add(sky, line, glow)
  }

  /** dist：鏡頭到遊玩平面的距離；focusX：鏡頭對準的 x。 */
  update(dist: number, focusX: number): void {
    const x = Math.round(focusX / SNAP) * SNAP
    for (const m of this.meshes) m.position.x = x
    // 水線至少要有好幾個像素厚，太細的線一移動就會閃爍
    this.waveAmp.value = Math.max(0.5, dist * 0.012)
    this.lineThick.value = Math.max(0.15, dist * 0.011)
    this.glowThick.value = dist * 0.06
  }
}
