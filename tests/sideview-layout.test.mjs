import assert from 'node:assert/strict'
import test from 'node:test'
import { doors, Interior, rooms } from '../src/core/explore.ts'
import { sideviewDoors, sideviewOrder, validateSideviewLayout } from '../src/ui/sideview-layout.ts'

test('cutaway maps each room, furnishing and rule door exactly once', () => {
  assert.deepEqual(sideviewOrder.map((id) => rooms[id]), [
    '检修间', '值班室', '入口大厅', '设备间', '控制室',
  ])
  const links = sideviewDoors(rooms)
  assert.deepEqual(links, [2, 0, 1, 3])
  const station = new Interior()
  for (const door of [0, 2, 2, 0, 1, 3, 3, 1]) assert.equal(station.cross(door), true)
  assert.equal(station.visited.size, rooms.length)
  assert.equal(station.exit, true)
})

test('cutaway rejects duplicate rooms, missing art and inconsistent doors', () => {
  assert.throws(() => validateSideviewLayout([3, 3, 0, 2, 4], rooms, doors, rooms), /every room exactly once/)
  assert.throws(() => validateSideviewLayout([5, 1, 0, 2, 4], rooms, doors, rooms), /every room exactly once/)
  assert.throws(() => sideviewDoors(rooms.slice(1)), /furnishings/)
  assert.throws(() => validateSideviewLayout(sideviewOrder, rooms, [...doors, [1, 2]], rooms), /door graph/)
  assert.throws(() => validateSideviewLayout(sideviewOrder, rooms, doors.slice(1), rooms), /door graph/)
})
