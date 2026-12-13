import * as THREE from 'three'
import { clamp, lerp, smoothstep } from '../sim/math'
import type { Weather } from '../sim/weather'
import { BASE_FOV, type StyleUniforms } from './style'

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
 * 雨打在海面上，從水下看：水線上一點一點濺開的亮點，雨滴鑽進水裡拉出一小段亮線，
 * 後面跟著幾顆往上浮的小氣泡。座標以畫面半高為單位，跟著海水走（不跟鏡頭）。
 */
const RAIN_FX_VERT = `
  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uDepth;
  varying vec2 vW;
  varying float vD;
  ${WAVE_GLSL}
  void main() {
    vec3 p = position;
    // 帶子上緣 y = 0、下緣 y = -1：往下拉成 uDepth 公尺
    vD = -p.y * uDepth;
    p.y *= uDepth;
    p.y += wave(p.x + modelMatrix[3].x);
    vW = (modelMatrix * vec4(p, 1.0)).xy;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  }`

const RAIN_FX_FRAG = `
  uniform float uTime;
  uniform float uRain;
  uniform float uH;
  varying vec2 vW;
  varying float vD;
  float hash1(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float H = max(uH, 1.0);
    float u = vW.x / H;
    float d = vD / H;
    float a = 0.0;
    for (int L = 0; L < 3; L++) {
      float fl = float(L);
      float cw = 0.05 + fl * 0.02;
      float ci = floor(u / cw) + fl * 1000.0;
      if (hash1(ci * 1.31) > uRain * 0.85) continue;
      float rate = 0.8 + hash1(ci * 2.7) * 0.5;
      float p = fract(uTime * rate + hash1(ci * 5.3));
      float dx = u - (floor(u / cw) + 0.2 + hash1(ci * 3.9) * 0.6) * cw;
      // 水線上濺開：一小段亮線往兩邊散開、變淡
      float spread = 0.006 + p * 0.04;
      a += smoothstep(0.008, 0.002, d) * smoothstep(spread, spread * 0.6, abs(dx))
        * (1.0 - smoothstep(0.0, 0.4, p)) * 1.4;
      // 雨滴鑽進水裡：一小段往下的亮線，越深越淡
      // 前三成的時間衝進水裡（和水面上的雨一樣快），之後停住、慢慢散掉
      float y = min(p / 0.3, 1.0) * (0.1 + fl * 0.04) + max(p - 0.3, 0.0) * 0.02;
      float len = 0.025;
      a += smoothstep(0.0035, 0.001, abs(dx)) * smoothstep(y - len, y, d) * step(d, y)
        * (1.0 - p);
      // 跟在後面的小氣泡往上浮
      for (int b = 0; b < 2; b++) {
        float fb = float(b);
        float by = y * (0.45 + fb * 0.25) - p * 0.01;
        vec2 q = vec2(dx + (hash1(ci + fb * 9.1) - 0.5) * 0.012, d - by);
        float r = 0.004 + fb * 0.0015;
        a += smoothstep(r, r * 0.5, length(q)) * (1.0 - p) * 0.7;
      }
    }
    // 越深越看不清楚
    a *= clamp(uRain * 1.5, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.16, d));
    gl_FragColor = vec4(vec3(0.85, 0.95, 1.0) * min(a, 1.0) * 0.8, 1.0);
  }`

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
  /** 天氣：雲量、霧、雨量、下的是雪的比例、風、閃電亮度、閃電的位置（以畫面半寬為單位）。 */
  uniform float uOvercast;
  uniform float uFogSky;
  uniform float uRain;
  uniform float uSnow;
  uniform float uWind;
  uniform float uFlash;
  uniform float uBoltX;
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
    // 海平線最多只往上升一點：不然跳出水面時，水線和海平線之間的遠方海面會變成很厚的一層
    float hz = h0 + min(uLift * 0.9 / H, 0.05);
    float y = y0 - (hz - h0);
    // 天色：海平線附近偏白，往上越來越藍
    vec3 col = mix(uHorizon, uZenith, smoothstep(h0, 0.85, y));

    // 陰天遮住太陽、月亮和星星
    float clearSky = 1.0 - uOvercast * 0.92;
    // 星星：夜裡才出現，靠近海平線的被大氣吃掉，會微微閃爍
    if (uNight * clearSky > 0.01) {
      vec2 sg = vec2(px(0.002), y) * 55.0;
      vec2 si = floor(sg);
      float h = hash2(si);
      if (h > 0.93) {
        vec2 sp = si + 0.5 + (vec2(hash2(si + 7.0), hash2(si + 13.0)) - 0.5) * 0.6;
        float d = length(sg - sp);
        float tw = 0.6 + 0.4 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);
        float r = 0.05 + (h - 0.93) * 1.6;
        col += vec3(0.9, 0.95, 1.0) * smoothstep(r, r * 0.3, d) * tw * uNight
          * smoothstep(h0, 0.2, y) * clearSky;
      }
    }

    // 太陽與光暈（幾乎跟著鏡頭走，隨時刻劃過天空）
    vec2 sun = vec2(uCam.x + uCam.z * uSunPos.x, uSunPos.y * H + uLift * 0.9);
    float ds = length(vW - sun) / H;
    col += uSun * 0.45 * exp(-ds * ds * 18.0) * clearSky;
    col = mix(col, uSun, smoothstep(0.062, 0.056, ds) * clearSky);

    // 月亮：淡淡的光暈和幾個坑
    vec2 moon = vec2(uCam.x + uCam.z * uMoonPos.x, uMoonPos.y * H + uLift * 0.9);
    vec2 dm = (vW - moon) / H;
    float lm = length(dm);
    float moonA = uNight * clearSky;
    col += vec3(0.55, 0.65, 0.9) * 0.25 * exp(-lm * lm * 60.0) * moonA;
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
        // 陰天時雲又多又大，幾乎蓋滿天空
        if (hash1(id * 1.7) > 0.55 + uOvercast * 0.45) continue;
        float s = (0.07 + hash1(id * 2.3) * 0.06) * (1.0 + fl * 0.7) * (1.0 + uOvercast * 0.7);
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

    // 遠處的海面：從水線往海平線變淡，帶幾條反光（陰天沒有反光）
    if (y < h0) {
      float k = clamp(y0 / hz, 0.0, 1.0);
      col = mix(uSea, uSeaFar, k);
      float glint = step(0.86, noise2(vec2(px(0.3) * 14.0 + uTime * 0.2, y0 * 260.0)));
      col = mix(col, vec3(1.0), glint * 0.35 * (1.0 - k * 0.5) * clearSky);
      // 起霧時遠處的海也糊成一片
      col = mix(col, uHorizon, uFogSky * 0.6 * k);
    } else {
      // 霧把遠方的島、雲、天空都蓋成一片灰白，海平線附近最濃
      col = mix(col, uHorizon, uFogSky * mix(0.95, 0.7, smoothstep(h0, 0.6, y)));
    }

    // 閃電：一道曲折的電光從雲裡打到海平線，整片天空跟著亮一下
    if (uFlash > 0.01) {
      float bx = (vW.x - uCam.x) / H - uBoltX * uCam.z / H;
      float yy = y;
      float zig = (noise1(yy * 22.0 + uBoltX * 50.0) - 0.5) * 0.05
        + (noise1(yy * 7.0 + uBoltX * 31.0) - 0.5) * 0.09;
      float dBolt = abs(bx - zig);
      float bolt = smoothstep(0.006, 0.0015, dBolt) * step(h0, y) * step(y, 0.75);
      col += vec3(0.75, 0.8, 1.0) * uFlash * 0.45;
      col = mix(col, vec3(0.95, 0.97, 1.0), bolt * uFlash);
    }

    // 雨和雪：畫面座標上一格一格的雨絲或雪花，隨風斜斜地落下
    if (uRain > 0.01) {
      vec2 sp = vec2((vW.x - uCam.x) / H, y0);
      float rainA = uRain * (1.0 - uSnow);
      float snowA = uRain * uSnow;
      for (int L = 0; L < 2; L++) {
        float fl = float(L);
        if (rainA > 0.01) {
          // 近的一層粗而快，遠的一層細而慢
          // 速度和水下雨滴鑽進水裡的速度接近，看起來是同一場雨
          float speed = 0.75 + fl * 0.3;
          vec2 q = sp;
          q.y += uTime * speed;
          q.x += q.y * uWind * 0.35 + fl * 3.7;
          vec2 cell = vec2(0.018 + fl * 0.012, 0.16);
          vec2 ci = floor(q / cell);
          vec2 f = q - ci * cell;
          float h = hash2(ci + fl * 13.0);
          if (h < rainA * 0.8) {
            float cx = (0.2 + hash2(ci + 3.1) * 0.6) * cell.x;
            float len = 0.05 + fl * 0.03;
            float cy = hash2(ci + 5.7) * (cell.y - len);
            float w = 0.0012 + fl * 0.0008;
            float on = smoothstep(w, w * 0.3, abs(f.x - cx)) * step(cy, f.y) * step(f.y, cy + len);
            col = mix(col, vec3(0.85, 0.9, 0.96), on * (0.35 + fl * 0.2));
          }
        }
        if (snowA > 0.01) {
          float speed = 0.08 + fl * 0.06;
          vec2 q = sp;
          q.y += uTime * speed;
          q.x += q.y * uWind * 0.8 + sin(uTime * 0.8 + q.y * 9.0 + fl) * 0.01 + fl * 2.3;
          vec2 cell = vec2(0.05 - fl * 0.015, 0.05 - fl * 0.015);
          vec2 ci = floor(q / cell);
          vec2 f = q - ci * cell;
          if (hash2(ci + fl * 7.0) < snowA * 0.7) {
            vec2 c = (0.2 + vec2(hash2(ci + 1.3), hash2(ci + 2.9)) * 0.6) * cell;
            float r = 0.0025 + fl * 0.002;
            col = mix(col, vec3(1.0), smoothstep(r, r * 0.4, length(f - c)) * 0.9);
          }
        }
      }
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
  private readonly rainFx: THREE.ShaderMaterial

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
          uOvercast: { value: 0 },
          uFogSky: { value: 0 },
          uRain: { value: 0 },
          uSnow: { value: 0 },
          uWind: { value: 0 },
          uFlash: { value: 0 },
          uBoltX: { value: 0 },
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
    // 雨打在海面上，從水下看得到的濺點和氣泡
    const rainFx = new THREE.Mesh(
      strip(0, -1, new THREE.Color(0xffffff), new THREE.Color(0xffffff)),
      new THREE.ShaderMaterial({
        vertexShader: RAIN_FX_VERT,
        fragmentShader: RAIN_FX_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: {
          uTime: u.uTime,
          uWaveAmp: this.waveAmp,
          uWaveK: this.waveK,
          uDepth: { value: 10 },
          uRain: { value: 0 },
          uH: { value: 10 },
        },
      }),
    )
    rainFx.position.z = 0.02
    this.rainFx = rainFx.material as THREE.ShaderMaterial
    sky.renderOrder = -10
    this.sky = sky.material as THREE.ShaderMaterial
    this.lineMat = line.material as THREE.MeshBasicMaterial
    this.glowMat = glow.material as THREE.MeshBasicMaterial
    this.meshes = [sky, line, glow, rainFx]
    for (const m of this.meshes) m.frustumCulled = false
    scene.add(sky, line, glow, rainFx)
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
    weather: Weather,
    flash: number,
    snow: number,
    boltX: number,
  ): void {
    this.cam.value.set(focusX, halfH, halfW)
    const u = this.sky.uniforms
    u.uOvercast!.value = weather.cloud
    u.uFogSky!.value = weather.fog
    u.uRain!.value = weather.rain
    u.uSnow!.value = snow
    u.uWind!.value = weather.wind
    u.uFlash!.value = flash
    u.uBoltX!.value = boltX
    // 平常鏡頭最高只對準水面下 0.3 個半高；跳出水面時才會更高
    this.lift.value = Math.max(0, lookY + halfH * 0.3)
    this.updateSky(phase, light, weather)
    const x = Math.round(focusX / SNAP) * SNAP
    for (const m of this.meshes) m.position.x = x
    // 水線至少要有好幾個像素厚，太細的線一移動就會閃爍
    // 浪高和水線粗細都照鏡頭距離（在畫面上一樣大）：鏡頭拉近的小魚不會看到誇張的大浪和粗白帶
    // 暴風雨時浪大很多
    this.waveAmp.value = dist * 0.012 * (1 + weather.storm * 1.8 + weather.rain * 0.3)
    this.waveK.value = clamp(30 / dist, 1, 8)
    this.lineThick.value = dist * 0.011
    this.glowThick.value = dist * 0.06
    const fx = this.rainFx.uniforms
    fx.uRain!.value = weather.rain * (1 - snow)
    // 水下雨滴是跟著海水（世界座標）排的，尺度不能跟著畫面大小一直變：
    // 加速時視角放大、長大時鏡頭拉遠，雨滴都會整片重排、亂跳。
    // 所以用沒加速時的半高，再取到 2 的 1/4 次方一格，長大很多才換一次尺度。
    const baseH = dist * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2))
    fx.uH!.value = 2 ** (Math.round(Math.log2(Math.max(baseH, 0.1)) * 4) / 4)
    fx.uDepth!.value = fx.uH!.value * 0.18
    this.meshes[3]!.visible = fx.uRain!.value > 0.01
  }

  /** 天色依時刻在白天、黃昏、夜晚三組顏色之間混合；太陽和月亮沿弧線劃過天空。 */
  private updateSky(phase: number, light: number, weather: Weather): void {
    const u = this.sky.uniforms
    const a = (phase - 0.25) * Math.PI * 2
    const height = Math.sin(a)
    const night = 1 - light
    // 太陽在海平線附近時染上黃昏的顏色
    const dusk = (1 - smoothstep(0.04, 0.4, Math.abs(height))) * 0.85
    for (const [name, day, twilight, dark] of SKY_PALETTE) {
      const c = (u[name]!.value as THREE.Color).lerpColors(day, dark, night).lerp(twilight, dusk)
      // 陰天：顏色褪成偏藍的灰，也暗一點；霧是淡淡的灰白
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
      grey.setRGB(l * 0.86, l * 0.9, l * 0.98)
      c.lerp(grey, weather.cloud * 0.75).multiplyScalar(1 - weather.cloud * 0.25)
      c.lerp(grey.setRGB(0.72, 0.76, 0.8).multiplyScalar(lerp(1, 0.18, night)), weather.fog * 0.6)
    }
    ;(u.uSunPos!.value as THREE.Vector2).set(-Math.cos(a) * 0.75, 0.02 + height * 0.36)
    ;(u.uMoonPos!.value as THREE.Vector2).set(Math.cos(a) * 0.75, 0.02 - height * 0.36)
    u.uNight!.value = smoothstep(0.35, 0.95, night)
    this.lineMat.color.setScalar(lerp(0.45, 1, light) * (1 - weather.cloud * 0.2))
    this.glowMat.color.setScalar(lerp(0.2, 1, light) * (1 - weather.cloud * 0.5))
  }
}

const grey = new THREE.Color()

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
