import * as THREE from 'three'
import { SPECIES } from '../sim/species'
import { buildSpeciesGeometry } from './fishGeometry'
import { toonGradient } from './style'

const WIDTH = 360
const HEIGHT = 220
let cache: string[] | null = null

/**
 * 用遊戲裡同一套程序生成的魚模型，替每個魚種渲染一張圖鑑肖像（透明背景 PNG 的 data URL）。
 * 只在第一次打開圖鑑時渲染一次，用完立刻釋放這個額外的 WebGL context。
 */
export function speciesPortraits(): string[] {
  if (cache) return cache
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

  const box = new THREE.Box3()
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()
  const urls: string[] = []
  for (const sp of SPECIES) {
    const geo = buildSpeciesGeometry(sp)
    const mat = new THREE.MeshToonMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      gradientMap: toonGradient(),
    })
    // 發光部位（深海魚的發光點、誘餌）在肖像裡也亮起來
    const glow = new THREE.Color(sp.fin).multiplyScalar(1.2)
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlowColor = { value: glow }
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
    const mesh = new THREE.Mesh(geo, mat)
    // 模型的頭朝本地 +z；轉成朝右、稍微側向鏡頭的四分之三視角
    mesh.rotation.y = Math.PI / 2 - 0.45
    mesh.rotation.z = 0.06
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
    urls.push(canvas.toDataURL('image/png'))
    scene.remove(mesh)
    geo.dispose()
    mat.dispose()
  }
  renderer.dispose()
  renderer.forceContextLoss()
  cache = urls
  return urls
}
