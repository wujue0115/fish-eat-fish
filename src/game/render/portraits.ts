import * as THREE from 'three'
import { SPECIES } from '../sim/species'
import { buildSpeciesGeometry } from './fishGeometry'
import { poseOf } from './kinds'
import { toonGradient } from './style'

const WIDTH = 360
const HEIGHT = 220
/** 每個畫格最多畫幾張，畫面不會卡住。 */
const PER_FRAME = 8
/** 沒有要畫的之後多久釋放額外的 WebGL context（毫秒）。 */
const IDLE_MS = 3000
const cache = new Map<number, string>()

interface Painter {
  renderer: THREE.WebGLRenderer
  canvas: HTMLCanvasElement
  scene: THREE.Scene
  camera: THREE.OrthographicCamera
  mat: THREE.MeshToonMaterial
  glow: { value: THREE.Color }
}

let painter: Painter | null = null
/** 等著畫的物種（後要求的先畫，捲到哪就先畫哪）。 */
const queue: number[] = []
const listeners = new Set<(urls: ReadonlyMap<number, string>) => void>()
let raf = 0
let idleTimer = 0

function makePainter(): Painter {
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
  return { renderer, canvas, scene, camera, mat, glow }
}

function releasePainter(): void {
  if (!painter) return
  painter.mat.dispose()
  painter.renderer.dispose()
  painter.renderer.forceContextLoss()
  painter = null
}

const box = new THREE.Box3()
const size = new THREE.Vector3()
const center = new THREE.Vector3()

function paint(p: Painter, i: number): string {
  const sp = SPECIES[i]!
  p.glow.value.set(sp.fin).multiplyScalar(1.2)
  const geo = buildSpeciesGeometry(sp)
  const translucent = sp.body.kind === 'jelly'
  p.mat.transparent = translucent
  p.mat.depthWrite = !translucent
  p.mat.forceSinglePass = translucent
  const mesh = new THREE.Mesh(geo, p.mat)
  // 模型的頭朝本地 +z；轉成朝右、稍微側向鏡頭的四分之三視角。魟和比目魚把背轉過來
  // 正面蟹類稍微俯視，讓兩側的步足和螯不會互相遮住。
  if (poseOf(sp).front) {
    mesh.rotation.x = 0.29
    mesh.rotation.y = Math.PI / 2 - 0.07
  } else mesh.rotation.y = Math.PI / 2 - 0.45
  mesh.rotation.z = poseOf(sp).roll > 0 ? 0.9 : 0.06
  p.scene.add(mesh)
  mesh.updateMatrixWorld()
  box.setFromObject(mesh).getSize(size)
  box.getCenter(center)
  mesh.position.sub(center)
  const cam = p.camera
  const halfW = Math.max(size.x / 2, ((size.y / 2) * WIDTH) / HEIGHT) * 1.12
  cam.left = -halfW
  cam.right = halfW
  cam.top = (halfW * HEIGHT) / WIDTH
  cam.bottom = -cam.top
  cam.updateProjectionMatrix()
  p.renderer.render(p.scene, cam)
  const url = p.canvas.toDataURL('image/png')
  p.scene.remove(mesh)
  geo.dispose()
  return url
}

function batch(): void {
  raf = 0
  if (!queue.length) return
  painter ??= makePainter()
  let drawn = 0
  while (queue.length && drawn < PER_FRAME) {
    const i = queue.pop()!
    if (cache.has(i)) continue
    cache.set(i, paint(painter, i))
    drawn++
  }
  if (drawn) for (const fn of listeners) fn(cache)
  if (queue.length) raf = requestAnimationFrame(batch)
  else {
    clearTimeout(idleTimer)
    idleTimer = window.setTimeout(() => {
      if (!queue.length) releasePainter()
    }, IDLE_MS)
  }
}

/** 已經畫好的肖像。 */
export function cachedPortraits(): ReadonlyMap<number, string> {
  return cache
}

/**
 * 用遊戲裡同一套程序生成的模型，替物種渲染圖鑑肖像（透明背景 PNG 的 data URL）。
 * 只畫被要求的（畫面上看得到的）物種；每畫好一批就通知所有監聽者，
 * 一陣子沒有要畫的就釋放額外的 WebGL context。
 */
export function requestPortraits(indices: readonly number[]): void {
  // 佇列從尾巴拿，倒著放進去，同一批裡排前面的先畫
  for (let k = indices.length - 1; k >= 0; k--) {
    const i = indices[k]!
    if (!cache.has(i) && SPECIES[i]) queue.push(i)
  }
  if (queue.length && !raf) raf = requestAnimationFrame(batch)
}

/** 監聽肖像畫好的通知；回傳取消監聽的函式。 */
export function onPortraits(fn: (urls: ReadonlyMap<number, string>) => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (!listeners.size) {
      queue.length = 0
      cancelAnimationFrame(raf)
      raf = 0
    }
  }
}
