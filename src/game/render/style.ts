import * as THREE from 'three'

/**
 * B＋D 混合風格的共用設定：淺海是卡通描邊，越深外框越亮，到深淵變成生物螢光。
 * uDeep（0..1）由鏡頭所在深度決定，所有材質共用同一個 uniform 物件。
 */
export interface StyleUniforms {
  uTime: { value: number }
  uDeep: { value: number }
  uSun: { value: number }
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
  return canvasTexture(128, 128, (ctx) => {
    const img = ctx.createImageData(128, 128)
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const v = y / 128
        const u = (x - 63.5) / (42 + 26 * v)
        // 將細光絲預烘在同一張透明貼圖，遠端逐漸散開。
        const strand = (center: number, k: number) => Math.exp(-k * (u - center) ** 2)
        const light =
          0.36 * strand(0, 3) +
          0.64 * strand(-0.32, 95) +
          0.84 * strand(0.06, 48) +
          0.48 * strand(0.46, 185)
        const a = Math.min(1, light) * (1 - v) ** 1.45 * Math.min(1, y / 4)
        const i = (y * 128 + x) * 4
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

/**
 * 各種生物的頂點動畫。aPhase 是游動的相位，aLimb 標出部位：0 身體、1 腳或觸手、2 波動的鰭或觸角。
 */
function pulseBell(direction: number) {
  return `
 float h=position.y*${direction}.0;
 float trail=max(-h,0.0);
 float a=aPhase*.68-trail*2.;
 float contract=pow(.5+.5*sin(a),2.);
 float rim=1.-smoothstep(0.,.36,h);
 transformed.xz*=1.09-.31*contract*rim;
 transformed.y+=${direction}.0*(contract*(.065+.31*max(0.,h))-.032);
 transformed.z+=sin(a+position.x*3.)*.115*trail;
 transformed.x+=cos(a+position.z*3.)*.08*trail;`
}
export const DEFORMS = {
  /** 魚：尾巴左右擺。 */
  wiggle: WIGGLE_GLSL,
  serpentine: `
   float bend=1.-smoothstep(-.5,.48,position.z);
   float wave=aPhase*.85+position.z*11.;
   transformed.x+=sin(wave)*(.018+.12*bend);
   transformed.y+=cos(wave)*(.009+.061*bend);`,
  oar: `
   float crest=sin(position.z*46.+aPhase*2.3);
   transformed.x+=.026*crest*aLimb+.024*sin(position.z*4.+aPhase*.44);
   transformed.y+=.01*crest*aLimb;`,
  seal: `
   float tail=1.-smoothstep(-.51,.04,position.z);
   transformed.x+=sin(aPhase*.68+position.z*5.)*tail*.13;
   transformed.y+=cos(aPhase*.68+position.z*5.)*tail*.036+sin(aPhase*.6)*aLimb*.04;`,
  /** 鯨豚、比目魚：尾巴上下擺，鰭狀肢跟著上下划。 */
  // 負相位保留給鯨落，連相位 0 都會把尾鰭往下擺。
  undulate: `
  if(aPhase >= 0.0){
  float tailW = clamp(-position.z * 1.6 + 0.2, 0.0, 1.0);
  transformed.y += sin(aPhase * 0.8 - position.z * 4.0) * (0.01 + 0.1 * tailW * tailW);
  transformed.y += clamp(aLimb, 0.0, 1.0) * sin(aPhase * 0.6) * abs(position.x) * 0.35;
  }`,
  /** 魟：胸鰭從前往後一波一波地拍，尾巴左右甩。 */
  ray: `
  float wingO = abs(position.x);
  transformed.y += sin(aPhase * 0.7 - position.z * 3.0 - wingO * 2.5) * wingO * wingO * 0.7;
  transformed.x += step(0.5, aLimb) * sin(aPhase - position.z * 6.0) * 0.05 * clamp(-position.z, 0.0, 2.0);`,
  /** 海鳥拍翅膀：翅膀（|x| 超過身體寬的部分）依離身體的距離上下擺動。 */
  flap: `
  float wingOut = max(abs(position.x) - 0.1, 0.0);
  transformed.y += sin(aPhase * 0.8) * wingOut * 0.9;`,
  /** 企鵝、海龜：鰭狀肢上下划水，身體微微起伏。 */
  paddle: `
  float paddleO = max(abs(position.x) - 0.08, 0.0);
  transformed.y += aLimb * sin(aPhase * 0.7) * paddleO * 0.69;
  transformed.y += sin(aPhase * 0.35 - position.z * 3.0) * 0.008;`,
  /**
   * 海龜：鰭狀肢繞著肩膀（身體兩側 |x| = 0.2，藏在甲殼裡）轉動上下拍，
   * 是真的轉動，鰭的長度不會變；肩膀本身不動，所以鰭肢永遠接在身上。
   * 前鰭（aLimb = 1.25）拍得大，後鰭小，前後相位錯開。
   */
  flipper: `
  float flipO = step(0.5, aLimb) * max(abs(position.x) - 0.2, 0.0);
  float flipFront = step(1.2, aLimb);
  float flipA = sin(aPhase * 0.7 + (1.0 - flipFront) * 1.6) * (0.3 + flipFront * 0.4);
  // 往上拍只拍一半：鰭貼著甲殼底下，抬太高會穿出甲殼
  flipA *= mix(1.0, 0.5, step(0.0, flipA));
  transformed.x += sign(position.x) * flipO * (cos(flipA) - 1.0);
  transformed.y += flipO * sin(flipA);
  transformed.y += sin(aPhase * 0.35 - position.z * 3.0) * 0.006;`,
  /** 海獺、北極熊：四隻腳前後划。 */
  walk: `
  transformed.z += step(0.5, aLimb) * sin(aPhase * 1.1 + sign(position.x) * 1.57 + step(0.0, position.z) * 3.14) * 0.07 * max(-position.y, 0.0) * 5.0;`,
  /** 頭足類：腕足在身後波動拖曳，鰭沿著邊緣起伏。 */
  octopus: `
   float arm=smoothstep(.1,.72,-position.z);
   float phase=aPhase*.58+position.x*6.+position.y*4.+position.z*8.;
   transformed.y+=sin(phase)*.092*arm+aLimb*.024*sin(aPhase)*step(.1,position.z);
   transformed.x+=cos(phase)*.082*arm;
   transformed.z+=sin(phase*.73)*.036*arm;`,
  bigfin: `
  float thread = smoothstep(0.04, 1.1, -position.y);
  float phase = aPhase * 0.52 + position.y * 6.0 + position.x * 5.0 + position.z * 2.0;
  transformed.z += thread * (0.075 * sin(phase) + 0.023 * sin(phase * 1.7));
  transformed.x += thread * 0.052 * cos(phase);
  transformed.y += thread * 0.022 * cos(phase) + step(1.5, aLimb) * abs(position.x) * sin(aPhase + position.z * 8.0) * 0.46;`,
  trail: `
  float armW = step(0.5, aLimb) * (1.0 - step(1.5, aLimb)) * (0.2 + max(-position.z - 0.05, 0.0) + max(-position.y - 0.15, 0.0));
  transformed.x += sin(aPhase * 0.8 - position.z * 6.0 + position.y * 4.0) * 0.045 * armW;
  transformed.y += cos(aPhase * 0.7 - position.z * 5.0) * 0.05 * armW;
  transformed.y += step(1.5, aLimb) * sin(aPhase * 1.6 + position.z * 14.0) * 0.025;`,
  /** 水母：傘一縮一放，觸手跟著飄。 */
  jelly: pulseBell(1),
  inverted: pulseBell(-1),
  drift: `
  transformed.y += sin(aPhase*.42 + position.z*5.)*.022;
  transformed.z += sin(aPhase*.52 + position.y*4.)*.05*max(-position.y,0.);`,
  /** 螃蟹、蝦：腳輪流抬起來走，觸角輕輕擺。 */
  crawl: `
  float legA = aPhase * 1.3 + position.z * 7.0 + position.x * 5.0;
  float isLeg = step(0.5, aLimb) * (1.0 - step(1.5, aLimb));
  transformed.y += isLeg * max(0.0, sin(legA)) * 0.035;
  transformed.x += isLeg * cos(legA) * 0.02;
  if (aLimb > 2.5) {
    float phase = aPhase * 1.3 + (aLimb - 3.0) * 3.14159;
    float stride = smoothstep(0.0, 0.18, -position.y);
    transformed.z += stride * cos(phase) * 0.033;
    transformed.y += stride * max(0.0, sin(phase)) * 0.027;
  } else if (aLimb > 1.5) {
    transformed.y += sin(aPhase * 0.6 + position.z * 3.0) * 0.045 * max(position.z - 0.38, 0.0);
  }
  float tailC = clamp(-position.z * 1.6 - 0.2, 0.0, 1.0);
  transformed.y += (1.0 - step(0.5, aLimb)) * sin(aPhase * 0.5) * 0.02 * tailC;`,
  /** 海馬：身體直立微微晃，背鰭快速搧動。 */
  bob: `
  transformed.z += sin(aPhase * 0.4 + position.y * 3.0) * 0.012;
  transformed.x += step(0.5, aLimb) * sin(aPhase * 5.0 + position.y * 30.0) * 0.012;`,
} as const

export type Deform = keyof typeof DEFORMS

/** 水草類道具的擺動：越高擺幅越大，相位依位置錯開。 */
export const SWAY_GLSL = `
  vec3 swayIp = vec3(0.0);
  #ifdef USE_INSTANCING
    swayIp = instanceMatrix[3].xyz;
  #endif
  float swayH = abs(position.y);
  transformed.x += sin(uTime * 0.9 + swayIp.x * 0.13 + swayIp.z * 0.21 + swayH * 0.35) * swayH * uSway;
  transformed.z += cos(uTime * 0.7 + swayIp.x * 0.07 + swayH * 0.3) * swayH * uSway * 0.5;`

/**
 * 造景不能擋到鏡頭：植物、珊瑚的根在遊玩平面後面，但長得高、會彎、會擺，又隨機轉向，
 * 小魚的鏡頭很近時，枝葉會伸到魚前面蓋住整個畫面。這裡把每個頂點在世界座標裡往後壓，
 * 最多到 PROP_FRONT_Z（模型原點本來就在前面的，例如洞口前緣的岩塊，就壓在原點的平面上）。
 */
export const PROP_FRONT_Z = -0.4
const KEEP_BEHIND_GLSL = `
  vec4 mvPosition = vec4( transformed, 1.0 );
  float keepZ = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z;
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    keepZ = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).z;
  #endif
  vec4 keepW = modelMatrix * mvPosition;
  if (keepZ < 1.9) keepW.z = min(keepW.z, max(keepZ, ${PROP_FRONT_Z.toFixed(2)}));
  mvPosition = viewMatrix * keepW;
  gl_Position = projectionMatrix * mvPosition;`

/** 鏡頭位置，給 clipUnderwater 用；環境每幀更新。 */
export const WATER_CLIP_CAM = { value: new THREE.Vector3(0, 0, 50) }

/**
 * 水下的東西大多在遊玩平面後面：鏡頭跟著魚跳出水面時，透視會讓它們高過畫面上的水線，
 * 像長在天空裡。從鏡頭看過去，視線穿過遊玩平面（z = 0）的地方在海面以上、
 * 本身又在水下的部分就不畫（冰山、島這些露出水面的部分照畫）。
 */
export function clipUnderwater(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile.bind(mat)
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer)
    shader.uniforms.uClipCam = WATER_CLIP_CAM
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClipW;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        vec4 clipW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          clipW = instanceMatrix * clipW;
        #endif
        vClipW = (modelMatrix * clipW).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uClipCam;\nvarying vec3 vClipW;',
      )
      .replace(
        'void main() {',
        `void main() {
        if (uClipCam.y > 0.0 && vClipW.y < 0.0 && vClipW.z < 0.0) {
          float clipT = uClipCam.z / max(uClipCam.z - vClipW.z, 1e-3);
          if (uClipCam.y + (vClipW.y - uClipCam.y) * clipT > 0.0) discard;
        }`,
      )
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => `${key()}-clip-water`
}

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
      .replace(
        '#include <project_vertex>',
        o.deform === 'fish' ? '#include <project_vertex>' : KEEP_BEHIND_GLSL,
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
  mat.customProgramCacheKey = () => `outline-${o.deform}-${o.masked ? 1 : 0}-behind`
  clipUnderwater(mat)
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
      .replace('#include <project_vertex>', KEEP_BEHIND_GLSL)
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
  mat.customProgramCacheKey = () => `prop-${sway > 0 ? 'sway' : 'static'}-behind`
  clipUnderwater(mat)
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
  clipUnderwater(mat)
  return mat
}

/** 鏡頭的基本視角（度）；衝刺時會暫時張開一點。 */
export const BASE_FOV = 50

/** 鏡頭比對準的點高出鏡頭距離的這個比例（微微往下看）。 */
export const CAMERA_TILT = 0.07

let softRamp: THREE.DataTexture | null = null

/** 植物用的平滑明暗：線性插值的漸層，沒有卡通那種硬的分界。 */
export function softGradient(): THREE.DataTexture {
  if (softRamp) return softRamp
  const steps = [120, 150, 180, 205, 228, 245, 255, 255]
  const data = new Uint8Array(steps.flatMap((v) => [v, v, v, 255]))
  softRamp = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat)
  softRamp.minFilter = THREE.LinearFilter
  softRamp.magFilter = THREE.LinearFilter
  softRamp.needsUpdate = true
  return softRamp
}

/**
 * 柔和的植物材質：平滑漸層光、邊緣一圈淡淡的透光、末梢（aTip）往白色淡化，
 * 不畫外框。aGlow 的部位一樣會自發光。
 */
export function softPlantMaterial(
  u: StyleUniforms,
  sway = 0,
  crossesSurface = false,
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: softGradient(),
    side: THREE.DoubleSide,
  })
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
        attribute float aTip;
        varying float vGlow;
        varying float vTip;
        varying float vBack;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${sway > 0 ? SWAY_GLSL : ''}
        vGlow = aGlow;
        vTip = aTip;
        vBack = smoothstep(4.,34.,-instanceMatrix[3].z);`,
      )
      // 俯看時讓整棵樹按所在深度對齊遊玩平面的水線，避免拉長樹冠和根。
      .replace(
        '#include <project_vertex>',
        crossesSurface
          ? KEEP_BEHIND_GLSL.replace(
              'mvPosition = viewMatrix * keepW;',
              `
        float dropToWater = max(cameraPosition.y,0.) * min(keepZ,0.) / max(cameraPosition.z,0.15);
        keepW.y += dropToWater;
        mvPosition = viewMatrix * keepW;`,
            )
          : KEEP_BEHIND_GLSL,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDeep;
        varying float vGlow;
        varying float vTip;
        varying float vBack;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0,0.94,0.73), vTip*0.46);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float softRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
        totalEmissiveRadiance += diffuseColor.rgb * (0.055 + softRim * 0.16);
        totalEmissiveRadiance += vColor.rgb * vGlow * (0.3 + uDeep * 1.4);`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor * 0.79, vBack * ${crossesSurface ? '0.91' : '0.73'});
        #endif`,
      )
  }
  mat.customProgramCacheKey = () =>
    `soft-plant-${sway > 0 ? 'sway' : 'static'}-behind-${crossesSurface}`
  // 紅樹跨過水線，從上方看也要保留水面後方的樹幹。
  if (!crossesSurface) clipUnderwater(mat)
  return mat
}
