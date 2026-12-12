import * as THREE from 'three'
import { SPECIES } from '../sim/species'
import { buildSpeciesGeometry } from './fishGeometry'
import { poseOf } from './kinds'
import { toonGradient } from './style'

const WIDTH = 360
const HEIGHT = 220
/** 每個畫格畫幾張，三百多張分批畫，打開圖鑑時畫面不會卡住。 */
const PER_FRAME = 12
const cache: string[] = []

/**
 * 用遊戲裡同一套程序生成的模型，替每個物種渲染一張圖鑑肖像（透明背景 PNG 的 data URL）。
 * 第一次打開圖鑑時分批渲染，每畫好一批就呼叫 onProgress；畫完就釋放這個額外的 WebGL context。
 * 回傳的函式可以中途停止（關掉圖鑑時）。
 */
export function speciesPortraits(onProgress: (urls: readonly string[]) => void): () => void {
  if (cache.length >= SPECIES.length) {
    onProgress(cache)
    return () => {}
  }
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(1)
  renderer.setSize(WIDTH, HEIGHT, false)
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xdff6ff, 0x24405a, 1.4))
  const sun = new THREE.DirectionalLight(0xffffff, 1.7)
  sun.position.set(0.4, 1, 1)
  scene.add(sun)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20)
  camera.position.set(0, 0.35, 5)
  camera.lookAt(0, 0, 0)
  const mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    gradientMap: toonGradient(),
  })
  // 發光部位（深海魚的發光點、誘餌）在肖像裡也亮起來
  const glow = { value: new THREE.Color() }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlowColor = glow
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aGlow;\nvarying float vGlow;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uGlowColor;\nvarying float vGlow;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowColor * vGlow * 0.9;',
      )
  }
  mat.customProgramCacheKey = () => 'portrait'

  const box = new THREE.Box3()
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()
  let raf = 0
  let stopped = false

  const finish = () => {
    stopped = true
    cancelAnimationFrame(raf)
    mat.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }

  const batch = () => {
    if (stopped) return
    const end = Math.min(SPECIES.length, cache.length + PER_FRAME)
    for (let i = cache.length; i < end; i++) {
      const sp = SPECIES[i]!
      glow.value.set(sp.fin).multiplyScalar(1.2)
      const geo = buildSpeciesGeometry(sp)
      const mesh = new THREE.Mesh(geo, mat)
      // 模型的頭朝本地 +z；轉成朝右、稍微側向鏡頭的四分之三視角。魟和比目魚把背轉過來
      mesh.rotation.y = Math.PI / 2 - 0.45
      mesh.rotation.z = poseOf(sp).roll > 0 ? 0.9 : 0.06
      scene.add(mesh)
      mesh.updateMatrixWorld()
      box.setFromObject(mesh).getSize(size)
      box.getCenter(center)
      mesh.position.sub(center)
      const halfW = Math.max(size.x / 2, ((size.y / 2) * WIDTH) / HEIGHT) * 1.12
      camera.left = -halfW
      camera.right = halfW
      camera.top = (halfW * HEIGHT) / WIDTH
      camera.bottom = -camera.top
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      cache.push(canvas.toDataURL('image/png'))
      scene.remove(mesh)
      geo.dispose()
    }
    onProgress(cache.slice())
    if (cache.length >= SPECIES.length) finish()
    else raf = requestAnimationFrame(batch)
  }
  raf = requestAnimationFrame(batch)
  return () => {
    if (!stopped) finish()
  }
}
