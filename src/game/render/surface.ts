import * as THREE from 'three'
import { clamp, lerp, smoothstep } from '../sim/math'
import type { StyleUniforms } from './style'

/**
 * 海面：在遊玩平面（z = 0）上畫出清楚的波浪水線，上方是天空，下方是一圈亮光。
 * 鏡頭在水下往上看時，水中的東西在畫面上一定低於這條水線，所以天空只要畫在 z = 0 就不會穿幫。
 */
const WAVE_GLSL = `
  uniform float uWaveK;
  float wave(float x) {
    // 浪長和推進速度都照鏡頭大小縮放（uWaveK）：鏡頭拉近的小魚看到的浪不會一秒掃過好幾個畫面
    x *= uWaveK;
    return (sin(x * 0.05 + uTime * 0.22) * 0.5
      + sin(x * 0.11 - uTime * 0.3) * 0.3
      + sin(x * 0.23 + uTime * 0.4) * 0.12) * uWaveAmp;
  }`

/** 海面帶子的寬度：跟著鏡頭移動，所以只要比畫面寬就好。波浪長而緩，看起來才不會抖。 */
const WIDTH = 2000
const SEGMENTS = 4000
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
  waveK: { value: number },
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
    shader.uniforms.uWaveK = waveK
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

/**
 * 天空的風景：天色漸層、太陽、兩層會飄動的卡通積雲、遠方的海平面與島嶼剪影。
 * 全部在 shader 裡依世界座標畫出來，尺寸以畫面半高為單位，鏡頭拉遠拉近時看起來一樣大；
 * 越遠的東西跟著鏡頭走得越多（視差），看起來才有遠近。
 */
const SKY_VERT = `
  uniform float uTime;
  uniform float uWaveAmp;
  varying vec2 vW;
  ${WAVE_GLSL}
  void main() {
    vec3 p = position;
    // 風景（海平線、島、雲）用沒有起伏的座標畫：遠方的海平線不會跟著近處的浪歪斜
    vW = (modelMatrix * vec4(p, 1.0)).xy;
    p.y += wave(p.x + modelMatrix[3].x);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  }`

const SKY_FRAG = `
  uniform float uTime;
  /** x：鏡頭 x；y：畫面半高；z：畫面半寬。 */
  uniform vec3 uCam;
  /** 鏡頭比平常的位置高了多少（跟著魚跳出水面時）。 */
  uniform float uLift;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSea;
  uniform vec3 uSeaFar;
  uniform vec3 uIslandFar;
  uniform vec3 uIslandNear;
  uniform vec3 uCloud;
  uniform vec3 uCloudShade;
  uniform vec3 uSun;
  /** 太陽與月亮的位置：x 以畫面半寬為單位（相對鏡頭），y 以畫面半高為單位。 */
  uniform vec2 uSunPos;
  uniform vec2 uMoonPos;
  /** 0 白天 .. 1 深夜，決定星星和月亮有多亮。 */
  uniform float uNight;
  varying vec2 vW;

  float hash1(float n) { return fract(sin(n) * 43758.5453); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise1(float x) {
    float i = floor(x);
    float f = fract(x);
    return mix(hash1(i), hash1(i + 1.0), f * f * (3.0 - 2.0 * f));
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
               mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * noise2(p);
      p = p * 2.03 + 17.0;
      a *= 0.5;
    }
    return s;
  }
  /**
   * 視差座標（以畫面半高為單位）：f 越小越遠，越跟著鏡頭走。
   * 視差的位移用固定的比例尺，鏡頭拉遠拉近（魚長大）時遠景才不會整片滑動。
   */
  float px(float f) { return (vW.x - uCam.x) / uCam.y + uCam.x * f / 3.0; }

  /** 島嶼剪影的高度；沒有島的地方是 0。 */
  float island(float u, float seed, float rarity) {
    float m = noise1(u * 0.7 + seed);
    float k = max(0.0, m - rarity) / (1.0 - rarity);
    if (k <= 0.0) return 0.0;
    return pow(k, 0.6) * 0.16 + k * (noise1(u * 6.0 + seed * 3.0) - 0.5) * 0.04;
  }

  void main() {
    float H = max(uCam.y, 1.0);
    const float h0 = 0.04;
    float y0 = vW.y / H;
    // 遠方的景色幾乎不動：鏡頭跟著魚跳出水面往上移時，海平線、島、雲、太陽也跟著升高，
    // 在畫面上看起來停在原處，只有近處的水線往下掉（和左右的視差一樣）
    float hz = h0 + uLift * 0.9 / H;
    float y = y0 - (hz - h0);
    // 天色：海平線附近偏白，往上越來越藍
    vec3 col = mix(uHorizon, uZenith, smoothstep(h0, 0.85, y));

    // 星星：夜裡才出現，靠近海平線的被大氣吃掉，會微微閃爍
    if (uNight > 0.01) {
      vec2 sg = vec2(px(0.002), y) * 55.0;
      vec2 si = floor(sg);
      float h = hash2(si);
      if (h > 0.93) {
        vec2 sp = si + 0.5 + (vec2(hash2(si + 7.0), hash2(si + 13.0)) - 0.5) * 0.6;
        float d = length(sg - sp);
        float tw = 0.6 + 0.4 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);
        float r = 0.05 + (h - 0.93) * 1.6;
        col += vec3(0.9, 0.95, 1.0) * smoothstep(r, r * 0.3, d) * tw * uNight
          * smoothstep(h0, 0.2, y);
      }
    }

    // 太陽與光暈（幾乎跟著鏡頭走，隨時刻劃過天空）
    vec2 sun = vec2(uCam.x + uCam.z * uSunPos.x, uSunPos.y * H + uLift * 0.9);
    float ds = length(vW - sun) / H;
    col += uSun * 0.45 * exp(-ds * ds * 18.0);
    col = mix(col, uSun, smoothstep(0.062, 0.056, ds));

    // 月亮：淡淡的光暈和幾個坑
    vec2 moon = vec2(uCam.x + uCam.z * uMoonPos.x, uMoonPos.y * H + uLift * 0.9);
    vec2 dm = (vW - moon) / H;
    float lm = length(dm);
    float moonA = uNight;
    col += vec3(0.55, 0.65, 0.9) * 0.25 * exp(-lm * lm * 60.0) * uNight;
    if (lm < 0.05) {
      float crater = smoothstep(0.012, 0.008, length(dm - vec2(0.012, 0.01)))
        + smoothstep(0.009, 0.006, length(dm - vec2(-0.018, -0.006)))
        + smoothstep(0.007, 0.004, length(dm - vec2(0.006, -0.02)));
      vec3 mc = mix(vec3(0.96, 0.96, 0.88), vec3(0.78, 0.8, 0.78), clamp(crater, 0.0, 1.0));
      col = mix(col, mc, smoothstep(0.046, 0.042, lm) * moonA);
    }

    // 雲：一朵朵由幾個圓疊成的積雲，底部平、頂部蓬鬆；遠的一層小而淡，近的一層大而白
    for (int L = 0; L < 2; L++) {
      float fl = float(L);
      // 雲在天邊：你游動時幾乎不動（只跟鏡頭差一點點），主要是自己隨風慢慢飄
      float f = 0.012 + fl * 0.016;
      float u = px(f) + uTime * (0.004 + fl * 0.004);
      float cellW = 0.7 + fl * 0.5;
      float ci = floor(u / cellW);
      for (int k = -1; k <= 1; k++) {
        float id = ci + float(k) + fl * 101.0;
        if (hash1(id * 1.7) > 0.55) continue;
        float s = (0.07 + hash1(id * 2.3) * 0.06) * (1.0 + fl * 0.7);
        vec2 cc = vec2((ci + float(k) + 0.25 + hash1(id * 3.1) * 0.5) * cellW,
                       0.22 + fl * 0.14 + hash1(id * 4.7) * 0.22);
        vec2 q = vec2(u, y) - cc;
        // 幾個圓：中間大、兩側小，底部切平
        float d = 1e3;
        for (int j = 0; j < 5; j++) {
          float fj = float(j);
          float ox = (fj - 2.0) * s * 0.75 + (hash1(id + fj * 9.1) - 0.5) * s * 0.3;
          float r = s * (1.0 - abs(fj - 2.0) * 0.22) * (0.8 + hash1(id + fj * 5.3) * 0.35);
          float oy = r * 0.35;
          d = min(d, length(q - vec2(ox, oy)) - r);
        }
        d = max(d, -q.y - s * 0.05);
        float aa = fwidth(d) * 1.5;
        float a = 1.0 - smoothstep(-aa, aa, d);
        if (a <= 0.0) continue;
        // 頂部亮、底部帶一點藍灰陰影
        vec3 cl = mix(uCloudShade, uCloud, smoothstep(-s * 0.05, s * 0.6, q.y));
        cl = mix(cl, uHorizon, (1.0 - fl) * 0.35);
        col = mix(col, cl, a);
      }
    }

    // 遠方的島嶼：兩層剪影，遠的偏藍灰、近的偏青綠，都站在海平線上
    float far = island(px(0.01), 3.0, 0.5);
    if (y > h0 && y < h0 + far) col = mix(col, uIslandFar, 0.85);
    float near = island(px(0.025), 11.0, 0.62) * 1.25;
    if (y > h0 && y < h0 + near) {
      // 近的島：頂上亮、底下暗一點，海平線上有一條白沙灘
      col = mix(uIslandNear * 0.82, uIslandNear * 1.08, smoothstep(h0, h0 + near, y));
      if (y < h0 + 0.006) col = vec3(0.93, 0.88, 0.72);
    }

    // 遠處的海面：從水線往海平線變淡，帶幾條反光
    if (y < h0) {
      float k = clamp(y0 / hz, 0.0, 1.0);
      col = mix(uSea, uSeaFar, k);
      float glint = step(0.86, noise2(vec2(px(0.3) * 14.0 + uTime * 0.2, y0 * 260.0)));
      col = mix(col, vec3(1.0), glint * 0.35 * (1.0 - k * 0.5));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class WaterSurface {
  private readonly waveAmp = { value: 1 }
  private readonly waveK = { value: 1 }
  private readonly lineThick = { value: 1 }
  private readonly glowThick = { value: 1 }
  private readonly cam = { value: new THREE.Vector3(0, 30, 50) }
  private readonly lift = { value: 0 }
  private readonly meshes: THREE.Mesh[]
  private readonly sky: THREE.ShaderMaterial
  private readonly lineMat: THREE.MeshBasicMaterial
  private readonly glowMat: THREE.MeshBasicMaterial

  constructor(scene: THREE.Scene, u: StyleUniforms) {
    // 天空：底邊貼著水線
    const sky = new THREE.Mesh(
      strip(400, 0, new THREE.Color(0xffffff), new THREE.Color(0xffffff)),
      new THREE.ShaderMaterial({
        // 不寫入深度、最先畫：冰山這類比遊玩平面遠、露出水面的東西才畫得在天空前面
        depthWrite: false,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: {
          uTime: u.uTime,
          uWaveAmp: this.waveAmp,
          uWaveK: this.waveK,
          uCam: this.cam,
          uLift: this.lift,
          uZenith: { value: new THREE.Color(0x4fb3ec) },
          uHorizon: { value: new THREE.Color(0xe6f7ff) },
          uSea: { value: new THREE.Color(0x2f8fc4) },
          uSeaFar: { value: new THREE.Color(0x8fd0ec) },
          uIslandFar: { value: new THREE.Color(0xa9cfdc) },
          uIslandNear: { value: new THREE.Color(0x6aa79c) },
          uCloud: { value: new THREE.Color(0xffffff) },
          uCloudShade: { value: new THREE.Color(0xc9e2f0) },
          uSun: { value: new THREE.Color(0xfff6d6) },
          uSunPos: { value: new THREE.Vector2(0.32, 0.36) },
          uMoonPos: { value: new THREE.Vector2(-0.4, -1) },
          uNight: { value: 0 },
        },
      }),
    )
    // 水線：白色的浪花線，遠近都看得清楚
    const line = new THREE.Mesh(
      strip(0, -1, new THREE.Color(0xffffff), new THREE.Color(0xc9f4ff)),
      waveMaterial(u, this.waveAmp, this.waveK, this.lineThick, {}, 'waterline'),
    )
    line.position.z = 0.05
    // 水面下的亮光：加法混合，往下漸淡
    const glow = new THREE.Mesh(
      strip(0, -1, new THREE.Color(0x5fb8cc), new THREE.Color(0x000000), 1, 0),
      waveMaterial(
        u,
        this.waveAmp,
        this.waveK,
        this.glowThick,
        { transparent: true, blending: THREE.AdditiveBlending },
        'surface-glow',
      ),
    )
    glow.position.z = -0.5
    sky.renderOrder = -10
    this.sky = sky.material as THREE.ShaderMaterial
    this.lineMat = line.material as THREE.MeshBasicMaterial
    this.glowMat = glow.material as THREE.MeshBasicMaterial
    this.meshes = [sky, line, glow]
    for (const m of this.meshes) m.frustumCulled = false
    scene.add(sky, line, glow)
  }

  /**
   * dist：鏡頭到遊玩平面的距離；focusX、lookY：鏡頭對準的點；halfW、halfH：畫面在遊玩平面上的半寬與半高。
   */
  update(
    dist: number,
    focusX: number,
    lookY: number,
    halfW: number,
    halfH: number,
    phase: number,
    light: number,
  ): void {
    this.cam.value.set(focusX, halfH, halfW)
    // 平常鏡頭最高只對準水面下 0.3 個半高；跳出水面時才會更高
    this.lift.value = Math.max(0, lookY + halfH * 0.3)
    this.updateSky(phase, light)
    const x = Math.round(focusX / SNAP) * SNAP
    for (const m of this.meshes) m.position.x = x
    // 水線至少要有好幾個像素厚，太細的線一移動就會閃爍
    // 浪高和水線粗細都照鏡頭距離（在畫面上一樣大）：鏡頭拉近的小魚不會看到誇張的大浪和粗白帶
    this.waveAmp.value = dist * 0.012
    this.waveK.value = clamp(30 / dist, 1, 8)
    this.lineThick.value = dist * 0.011
    this.glowThick.value = dist * 0.06
  }

  /** 天色依時刻在白天、黃昏、夜晚三組顏色之間混合；太陽和月亮沿弧線劃過天空。 */
  private updateSky(phase: number, light: number): void {
    const u = this.sky.uniforms
    const a = (phase - 0.25) * Math.PI * 2
    const height = Math.sin(a)
    const night = 1 - light
    // 太陽在海平線附近時染上黃昏的顏色
    const dusk = (1 - smoothstep(0.04, 0.4, Math.abs(height))) * 0.85
    for (const [name, day, twilight, dark] of SKY_PALETTE) {
      ;(u[name]!.value as THREE.Color).lerpColors(day, dark, night).lerp(twilight, dusk)
    }
    ;(u.uSunPos!.value as THREE.Vector2).set(-Math.cos(a) * 0.75, 0.02 + height * 0.36)
    ;(u.uMoonPos!.value as THREE.Vector2).set(Math.cos(a) * 0.75, 0.02 - height * 0.36)
    u.uNight!.value = smoothstep(0.35, 0.95, night)
    this.lineMat.color.setScalar(lerp(0.45, 1, light))
    this.glowMat.color.setScalar(lerp(0.2, 1, light))
  }
}

/** 天空各部位在白天、黃昏、夜晚的顏色。 */
const SKY_PALETTE: [string, THREE.Color, THREE.Color, THREE.Color][] = (
  [
    ['uZenith', 0x4fb3ec, 0x4a5fa8, 0x060b24],
    ['uHorizon', 0xe6f7ff, 0xffb27a, 0x1b2b58],
    ['uSea', 0x2f8fc4, 0x2b5f8f, 0x081833],
    ['uSeaFar', 0x8fd0ec, 0xf0a77e, 0x1f3360],
    ['uIslandFar', 0xa9cfdc, 0x8a6f8c, 0x18223f],
    ['uIslandNear', 0x6aa79c, 0x4a5568, 0x0e182c],
    ['uCloud', 0xffffff, 0xffd0ae, 0x3a4766],
    ['uCloudShade', 0xc9e2f0, 0xb07a8e, 0x1b2340],
    ['uSun', 0xfff6d6, 0xffb060, 0xffb060],
  ] as const
).map(([n, d, t, k]) => [n, new THREE.Color(d), new THREE.Color(t), new THREE.Color(k)])
