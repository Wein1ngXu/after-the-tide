import test from 'node:test'
import assert from 'node:assert/strict'
import { Dive, Interior, maxDepth } from '../src/core/explore.ts'
test('dive, surface, bounds and oxygen', () => {
  const d = new Dive()
  assert.ok(!d.near)
  d.step(2.7, 1, 1)
  assert.ok(d.near && d.oxygen < 100)
  d.step(10, -1, 1)
  assert.equal(d.depth, maxDepth)
  assert.equal(d.x, -17)
  d.step(12, 1, -1)
  assert.deepEqual([d.depth, d.oxygen, d.x], [0, 100, 17])
  assert.ok(d.step(150, 0, 1))
})
test('doors only open from adjacent rooms with persistent discovery', () => {
  const r = new Interior()
  assert.ok(!r.cross(3))
  assert.equal(r.visited.size, 1)
  for (const i of [0, 2, 2, 0, 1, 3, 3, 1]) assert.ok(r.cross(i))
  assert.ok(r.exit)
  assert.equal(r.opened.size, 4)
  assert.equal(r.visited.size, 5)
})
