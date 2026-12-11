import * as THREE from 'three'

/**
 * B＋D 混合風格的共用設定：淺海是卡通描邊，越深外框越亮，到深淵變成生物螢光。
 * uDeep（0..1）由鏡頭所在深度決定，所有材質共用同一個 uniform 物件。
 */
export interface StyleUniforms {
  uTime: { value: number }
  uDeep: { value: number }
}

let gradient: THREE.DataTexture | null = null

/** 卡通光照用的三階明暗。 */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255])
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
  gradient.minFilter = THREE.NearestFilter
  gradient.magFilter = THREE.NearestFilter
  gradient.needsUpdate = true
  return gradient
}

function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 柔和的圓形光暈，用來做假發光（不需要全螢幕後製）。 */
export function haloTexture(): THREE.Texture {
  return canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.45)')
    g.addColorStop(0.6, 'rgba(255,255,255,0.1)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  })
}

/** 從海面斜射下來的光束：左右柔邊、往下漸淡。 */
export function rayTexture(): THREE.Texture {
  return canvasTexture(32, 128, (ctx) => {
    const img = ctx.createImageData(32, 128)
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 32; x++) {
        const u = (x - 15.5) / 16
        const a = Math.exp(-u * u * 4) * Math.pow(1 - y / 128, 1.5)
        const i = (y * 32 + x) * 4
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
        img.data[i + 3] = Math.round(a * 255)
      }
    }
    ctx.putImageData(img, 0, 0)
  })
}

/** 魚的尾巴擺動（主體與外框共用，外框才會跟著身體動）。 */
export const WIGGLE_GLSL = `
  float tailW = clamp(-position.z * 1.6 + 0.2, 0.0, 1.0);
  transformed.x += sin(aPhase - position.z * 5.0) * (0.015 + 0.12 * tailW * tailW);`

/** 海鳥拍翅膀：翅膀（|x| 超過身體寬的部分）依離身體的距離上下擺動。 */
export const FLAP_GLSL = `
  float wingOut = max(abs(position.x) - 0.1, 0.0);
  transformed.y += sin(aPhase * 0.8) * wingOut * 0.9;`

/** 水草類道具的擺動：越高擺幅越大，相位依位置錯開。 */
export const SWAY_GLSL = `
  vec3 swayIp = vec3(0.0);
  #ifdef USE_INSTANCING
    swayIp = instanceMatrix[3].xyz;
  #endif
  float swayH = max(position.y, 0.0);
  transformed.x += sin(uTime * 0.9 + swayIp.x * 0.13 + swayIp.z * 0.21 + swayH * 0.35) * swayH * uSway;
  transformed.z += cos(uTime * 0.7 + swayIp.x * 0.07 + swayH * 0.3) * swayH * uSway * 0.5;`

export interface OutlineOptions {
  /** 淺海時的外框顏色。 */
  dark: THREE.Color
  /** 深海時的外框顏色（發光輪廓）。 */
  glow: THREE.Color
  /** 跟著本體變形：魚的尾巴擺動、水草擺動，或不變形。 */
  deform: 'fish' | 'sway' | 'none'
  /** 外框厚度（模型本身的座標單位）：[淺海, 深海]。 */
  thickness: [number, number]
  sway?: number
  /** 魚專用：只替 aOutline = 1 的部位（身體、眼睛）畫外框，鰭、瞳孔不畫。 */
  masked?: boolean
}

/**
 * 反轉外殼法的外框：沿法線往外推、只畫背面。外框顏色從 dark（淺海）漸變到 glow（深海）。
 */
export function outlineMaterial(u: StyleUniforms, o: OutlineOptions): THREE.Material {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
  const deform = o.deform === 'fish' ? WIGGLE_GLSL : o.deform === 'sway' ? SWAY_GLSL : ''
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uDeep = u.uDeep
    shader.uniforms.uSway = { value: o.sway ?? 0 }
    shader.uniforms.uThick = { value: new THREE.Vector2(o.thickness[0], o.thickness[1]) }
    shader.uniforms.uDark = { value: o.dark }
    shader.uniforms.uGlow = { value: o.glow }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDeep;
        uniform float uTime;
        uniform float uSway;
        uniform vec2 uThick;
        ${o.deform === 'fish' ? 'attribute float aPhase;' : ''}
        ${o.masked ? 'attribute float aOutline;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${deform}
        transformed += normal * mix(uThick.x, uThick.y, uDeep);
        ${o.masked ? 'if (aOutline < 0.5) transformed = vec3(0.0);' : ''}`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDeep;
        uniform vec3 uDark;
        uniform vec3 uGlow;`,
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( mix(uDark, uGlow, uDeep), opacity );',
      )
  }
  // 不同設定產生的 shader 不同，要告訴 three.js 分開快取
  mat.customProgramCacheKey = () => `outline-${o.deform}-${o.masked ? 1 : 0}`
  return mat
}

/** 卡通造景材質：頂點色＋三階明暗；aGlow 部位會自發光（深海更亮）。 */
export function propMaterial(u: StyleUniforms, sway = 0): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uDeep = u.uDeep
    shader.uniforms.uSway = { value: sway }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSway;
        attribute float aGlow;
        varying float vGlow;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${sway > 0 ? SWAY_GLSL : ''}
        vGlow = aGlow;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDeep;
        varying float vGlow;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow * (0.3 + uDeep * 1.4);`,
      )
  }
  mat.customProgramCacheKey = () => `prop-${sway > 0 ? 'sway' : 'static'}`
  return mat
}

/** 剪影材質：不受光、不受霧，顏色每幀依深度更新；可選擇擺動。 */
export function silhouetteMaterial(u: StyleUniforms, sway = 0): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide })
  if (sway > 0) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = u.uTime
      shader.uniforms.uSway = { value: sway }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uTime;\nuniform float uSway;',
        )
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_GLSL}`)
    }
    mat.customProgramCacheKey = () => 'silhouette-sway'
  }
  return mat
}
