import * as THREE from 'three'
import { type Deform, DEFORMS, type StyleUniforms } from './style'

/**
 * 魚的剪影材質：畫進遮罩圖，顏色就是這種魚的外框顏色（淺海 dark → 深海 glow）。
 * 和魚本體共用幾何與 instanceMatrix，擺尾動畫也一樣，剪影才會和魚完全重合。
 */
export function fishMaskMaterial(
  u: StyleUniforms,
  dark: THREE.Color,
  glow: THREE.Color,
  deform: Deform = 'wiggle',
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uDeep = u.uDeep
    shader.uniforms.uDark = { value: dark }
    shader.uniforms.uGlow = { value: glow }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aPhase;\nattribute float aLimb;',
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${DEFORMS[deform]}`)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uDark;\nuniform vec3 uGlow;\nuniform float uDeep;',
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( mix(uDark, uGlow, uDeep), 1.0 );',
      )
  }
  mat.customProgramCacheKey = () => `mask-${deform}`
  return mat
}

/**
 * 會撞到的東西（岩石、洞壁、沉船船殼、巨蚌）開啟這個圖層：描邊時另外畫進一張遮罩，
 * 邊緣畫一圈細細的深色外框，和背景、裝飾區分開來。
 */
export const SOLID_LAYER = 2

const COMPOSITE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

function compositeFrag(outer: number, inner: number): string {
  return /* glsl */ `
#include <packing>
uniform sampler2D tScene;
uniform sampler2D tSceneDepth;
uniform sampler2D tMask;
uniform sampler2D tMaskDepth;
uniform sampler2D tSolid;
uniform sampler2D tSolidDepth;
uniform float uSolidWidth;
uniform vec2 uTexel;
uniform float uWidth;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;

float viewDist(sampler2D t, vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(t, uv).x, uNear, uFar);
}

void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  float sceneD = viewDist(tSceneDepth, vUv);
  float maskA = texture2D(tMask, vUv).a;
  float maskD = maskA > 0.5 ? viewDist(tMaskDepth, vUv) : 1e9;
  // 會撞到的東西：看得到的那一面，旁邊是水、遠很多的東西或轉折很大的面，就畫細細的深色邊
  vec4 so = texture2D(tSolid, vUv);
  if (so.a > 0.5) {
    float sd = viewDist(tSolidDepth, vUv);
    if (sd <= sceneD + 0.05) {
      vec3 sn = so.rgb * 2.0 - 1.0;
      // 周圍 12 個點有幾個是「邊外」，數量換成濃淡，斜線才不會斷成虛線
      float hits = 0.0;
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 0.5235988;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * uSolidWidth * uTexel;
        vec4 o = texture2D(tSolid, uv);
        float od = viewDist(tSolidDepth, uv);
        if (o.a < 0.5 || od > sd + max(0.5, sd * 0.06) || dot(sn, o.rgb * 2.0 - 1.0) < 0.55)
          hits += 1.0;
      }
      col = mix(col, vec3(0.02, 0.03, 0.05), clamp(hits / 3.0, 0.0, 1.0) * 0.75);
    }
  }

  // 這個像素上看得到的魚（沒有被海草、石頭擋住）
  float here = maskD <= sceneD + 0.05 ? maskD : 1e9;

  // 找周圍一圈最近的魚
  float best = 1e9;
  vec3 oc = vec3(0.0);
  for (int ring = 0; ring < 2; ring++) {
    int n = ring == 0 ? ${outer} : ${inner};
    float r = ring == 0 ? uWidth : uWidth * 0.5;
    for (int i = 0; i < ${outer}; i++) {
      if (i >= n) break;
      float a = float(i) / float(n) * 6.2831853;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
      vec4 m = texture2D(tMask, uv);
      if (m.a < 0.5) continue;
      float d = viewDist(tMaskDepth, uv);
      if (d < best) {
        best = d;
        oc = m.rgb;
      }
    }
  }

  // 外框畫在：這裡沒有看得到的魚、旁邊有魚，而且這裡沒有更近的東西（海草、石頭）擋著
  if (here > 1e8 && best < 1e8 && best <= sceneD + 0.05) col = oc;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`
}

/**
 * 後製描邊：場景先畫進離屏畫布，魚的剪影另外畫進遮罩圖，
 * 最後一次全畫面處理，在每條魚的剪影外圍畫出固定像素寬的外框。
 * 粗細一致、包含尾巴和鰭，成本和魚的數量無關。
 */
export class FishOutlinePass {
  readonly maskScene = new THREE.Scene()
  private readonly sceneRT: THREE.WebGLRenderTarget
  private readonly maskRT: THREE.WebGLRenderTarget
  private readonly solidRT: THREE.WebGLRenderTarget
  private readonly solidMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })
  private readonly layers = new THREE.Layers()
  private readonly quadScene = new THREE.Scene()
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly material: THREE.ShaderMaterial
  private readonly clear = new THREE.Color()

  constructor(lowPower: boolean) {
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      // 8 位元 sRGB 存放（暗部不會色帶），比 HalfFloat 的多重取樣畫布支援度好
      colorSpace: THREE.SRGBColorSpace,
      samples: lowPower ? 0 : 4,
      depthTexture: new THREE.DepthTexture(1, 1),
    })
    this.maskRT = new THREE.WebGLRenderTarget(1, 1, {
      depthTexture: new THREE.DepthTexture(1, 1),
    })
    this.solidRT = new THREE.WebGLRenderTarget(1, 1, {
      depthTexture: new THREE.DepthTexture(1, 1),
    })
    this.material = new THREE.ShaderMaterial({
      vertexShader: COMPOSITE_VERT,
      fragmentShader: lowPower ? compositeFrag(12, 6) : compositeFrag(16, 8),
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tSceneDepth: { value: this.sceneRT.depthTexture },
        tMask: { value: this.maskRT.texture },
        tMaskDepth: { value: this.maskRT.depthTexture },
        tSolid: { value: this.solidRT.texture },
        tSolidDepth: { value: this.solidRT.depthTexture },
        uSolidWidth: { value: 1.2 },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uWidth: { value: 2.5 },
        uNear: { value: 0.5 },
        uFar: { value: 700 },
      },
      depthTest: false,
      depthWrite: false,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material)
    quad.frustumCulled = false
    this.quadScene.add(quad)
  }

  /** width/height 是實際像素；lineWidth 是外框寬度（實際像素）。 */
  setSize(width: number, height: number, lineWidth: number): void {
    this.sceneRT.setSize(width, height)
    this.maskRT.setSize(width, height)
    this.solidRT.setSize(width, height)
    this.material.uniforms.uTexel!.value.set(1 / width, 1 / height)
    this.material.uniforms.uWidth!.value = lineWidth
    this.material.uniforms.uSolidWidth!.value = Math.max(2.2, lineWidth * 0.75)
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.material.uniforms.uNear!.value = camera.near
    this.material.uniforms.uFar!.value = camera.far

    renderer.setRenderTarget(this.sceneRT)
    renderer.render(scene, camera)

    renderer.getClearColor(this.clear)
    const alpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(this.maskRT)
    renderer.clear()
    renderer.render(this.maskScene, camera)

    // 會撞到的東西：只畫 SOLID_LAYER 的物件，顏色是法向量（找轉折）、深度另外存
    renderer.setRenderTarget(this.solidRT)
    renderer.clear()
    this.layers.mask = camera.layers.mask
    camera.layers.set(SOLID_LAYER)
    const bg = scene.background
    const over = scene.overrideMaterial
    scene.background = null
    scene.overrideMaterial = this.solidMat
    renderer.render(scene, camera)
    scene.overrideMaterial = over
    scene.background = bg
    camera.layers.mask = this.layers.mask
    renderer.setClearColor(this.clear, alpha)

    renderer.setRenderTarget(null)
    renderer.render(this.quadScene, this.quadCam)
  }

  dispose(): void {
    this.sceneRT.dispose()
    this.maskRT.dispose()
    this.solidRT.dispose()
    this.solidMat.dispose()
    this.material.dispose()
  }
}
