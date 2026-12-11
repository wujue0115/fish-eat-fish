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
    p.y += wave(p.x + modelMatrix[3].x);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const SKY_FRAG = `
  uniform float uTime;
  /** x：鏡頭 x；y：畫面半高；z：畫面半寬。 */
  uniform vec3 uCam;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSea;
  uniform vec3 uSeaFar;
  uniform vec3 uIslandFar;
  uniform vec3 uIslandNear;
  uniform vec3 uCloud;
  uniform vec3 uCloudShade;
  uniform vec3 uSun;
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
  /** 視差座標：f 越小越遠，越跟著鏡頭走。 */
  float px(float f) { return (vW.x - uCam.x * (1.0 - f)) / uCam.y; }

  /** 島嶼剪影的高度；沒有島的地方是 0。 */
  float island(float u, float seed, float rarity) {
    float m = noise1(u * 0.7 + seed);
    float k = max(0.0, m - rarity) / (1.0 - rarity);
    if (k <= 0.0) return 0.0;
    return pow(k, 0.6) * 0.16 + k * (noise1(u * 6.0 + seed * 3.0) - 0.5) * 0.04;
  }

  void main() {
    float H = max(uCam.y, 1.0);
    float y = vW.y / H;
    const float h0 = 0.04;
    // 天色：海平線附近偏白，往上越來越藍
    vec3 col = mix(uHorizon, uZenith, smoothstep(h0, 0.85, y));

    // 太陽與光暈（幾乎跟著鏡頭走）
    vec2 sun = vec2(uCam.x + uCam.z * 0.32, 0.36 * H);
    float ds = length(vW - sun) / H;
    col += uSun * 0.45 * exp(-ds * ds * 18.0);
    col = mix(col, uSun, smoothstep(0.062, 0.056, ds));

    // 雲：一朵朵由幾個圓疊成的積雲，底部平、頂部蓬鬆；遠的一層小而淡，近的一層大而白
    for (int L = 0; L < 2; L++) {
      float fl = float(L);
      float f = 0.06 + fl * 0.14;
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
    float far = island(px(0.05), 3.0, 0.5);
    if (y > h0 && y < h0 + far) col = mix(col, uIslandFar, 0.85);
    float near = island(px(0.12), 11.0, 0.62) * 1.25;
    if (y > h0 && y < h0 + near) {
      // 近的島：頂上亮、底下暗一點，海平線上有一條白沙灘
      col = mix(uIslandNear * 0.82, uIslandNear * 1.08, smoothstep(h0, h0 + near, y));
      if (y < h0 + 0.006) col = vec3(0.93, 0.88, 0.72);
    }

    // 遠處的海面：從水線往海平線變淡，帶幾條反光
    if (y < h0) {
      float k = clamp(y / h0, 0.0, 1.0);
      col = mix(uSea, uSeaFar, k);
      float glint = step(0.86, noise2(vec2(px(0.3) * 14.0 + uTime * 0.2, y * 260.0)));
      col = mix(col, vec3(1.0), glint * 0.35 * (1.0 - k * 0.5));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class WaterSurface {
  private readonly waveAmp = { value: 1 }
  private readonly lineThick = { value: 1 }
  private readonly glowThick = { value: 1 }
  private readonly cam = { value: new THREE.Vector3(0, 30, 50) }
  private readonly meshes: THREE.Mesh[]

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
          uCam: this.cam,
          uZenith: { value: new THREE.Color(0x4fb3ec) },
          uHorizon: { value: new THREE.Color(0xe6f7ff) },
          uSea: { value: new THREE.Color(0x2f8fc4) },
          uSeaFar: { value: new THREE.Color(0x8fd0ec) },
          uIslandFar: { value: new THREE.Color(0xa9cfdc) },
          uIslandNear: { value: new THREE.Color(0x6aa79c) },
          uCloud: { value: new THREE.Color(0xffffff) },
          uCloudShade: { value: new THREE.Color(0xc9e2f0) },
          uSun: { value: new THREE.Color(0xfff6d6) },
        },
      }),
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
    sky.renderOrder = -10
    this.meshes = [sky, line, glow]
    for (const m of this.meshes) m.frustumCulled = false
    scene.add(sky, line, glow)
  }

  /** dist：鏡頭到遊玩平面的距離；focusX：鏡頭對準的 x；halfW、halfH：畫面在遊玩平面上的半寬與半高。 */
  update(dist: number, focusX: number, halfW: number, halfH: number): void {
    this.cam.value.set(focusX, halfH, halfW)
    const x = Math.round(focusX / SNAP) * SNAP
    for (const m of this.meshes) m.position.x = x
    // 水線至少要有好幾個像素厚，太細的線一移動就會閃爍
    this.waveAmp.value = Math.max(0.5, dist * 0.012)
    this.lineThick.value = Math.max(0.15, dist * 0.011)
    this.glowThick.value = dist * 0.06
  }
}
