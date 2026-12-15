import * as THREE from 'three'
import { expect, it } from 'vitest'
import { column, wreckKeel, wrecksIn, wreckX } from '../../sim/terrain'
import { buildHull } from '../wreck'

it('兩種朝向的沉船描邊都符合碰撞剖面，艙門、樓梯和甲板開口保持暢通', () => {
  const wrecks = wrecksIn(-80000, 80000)
  for (const right of [true, false]) {
    const w = wrecks.find(
      (w) => w.bowRight === right && w.bulkheads.length && w.wells.length && w.hatches.length,
    )!
    const { hull, profile } = buildHull(w)
    const mask = new THREE.Mesh(profile, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const ray = new THREE.Raycaster()
    const samples = [
      w.stern / 2,
      w.x1 - w.x0 - w.breach / 2,
      ...w.bulkheads.map((b) => b.s),
      ...[...w.hatches, ...w.wells].flatMap((o) => [o.s - o.w - 0.1, o.s, o.s + o.w + 0.1]),
    ]
    for (const s of samples) {
      const x = wreckX(w, s)
      const c = column(x)
      const keel = wreckKeel(w, x)
      for (let h = 0.2; h < w.height + w.castle.rise + 1; h += 0.37) {
        const y = keel + h
        const solid =
          y < c.floor ||
          (y > c.ceil && y < c.seabed) ||
          (c.isle && y > c.isleBottom && y < c.isleTop)
        ray.set(new THREE.Vector3(s, h, 2), new THREE.Vector3(0, 0, -1))
        expect(ray.intersectObject(mask).length > 0).toBe(solid)
      }
    }
    mask.material.dispose()
    profile.dispose()
    hull.dispose()
  }
})
