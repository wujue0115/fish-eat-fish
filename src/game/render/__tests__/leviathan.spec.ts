import { Scene } from 'three'
import { expect, it } from 'vitest'
import { Leviathan } from '../leviathan'

it('巨大剪影只在深水遠景掠過，進洞隱去，離開後有間隔', () => {
  const scene = new Scene()
  const giant = new Leviathan(scene)
  let time = 0
  const advance = (seconds: number, depth = 200, cave = 0) => {
    for (let i = 0; i < seconds; i++) giant.update(++time, 0, -depth, cave, 10, 20, 40)
  }
  advance(150, 20)
  advance(150, 200, 1)
  expect(giant.mesh.visible).toBe(false)
  for (let i = 0; i < 125 && !giant.mesh.visible; i++) advance(1)
  expect(giant.mesh.visible).toBe(true)
  const x = giant.mesh.position.x
  advance(8)
  expect(giant.mesh.position.x).not.toBe(x)
  expect(giant.mesh.position.z).toBeLessThan(-90)
  advance(1, 200, 1)
  expect(giant.mesh.visible).toBe(false)
  advance(1)
  expect(giant.mesh.visible).toBe(true)
  advance(100)
  expect(giant.mesh.visible).toBe(false)
})
