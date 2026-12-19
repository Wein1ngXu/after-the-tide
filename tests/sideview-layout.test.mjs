import assert from 'node:assert/strict'
import test from 'node:test'
import { doors, rooms } from '../src/core/explore.ts'
import {
  sideviewDoors,
  sideviewOrder,
  sideviewRooms,
  stairPath,
  validateSideviewLayout,
} from '../src/ui/sideview-layout.ts'

test('the two-storey cutaway places every room and exactly its rule doors', () => {
  assert.deepEqual(sideviewOrder, [3, 1, 0, 5, 4, 2, 6])
  assert.deepEqual(sideviewDoors, [
    { x: 363, y: 353 },
    { x: 550, y: 353 },
    { x: 205, y: 353 },
    { x: 550, y: 191 },
    { x: 300, y: 191 },
  ])
  assert.deepEqual(validateSideviewLayout(rooms), sideviewDoors)
  assert.deepEqual(stairPath[0], [700, 385])
  assert.deepEqual(stairPath.at(-1), [711, 223])
})

test('the cutaway rejects invalid rooms, furnishings and door graphs', () => {
  const first = sideviewRooms[0]
  assert.throws(
    () => validateSideviewLayout(rooms, [{ ...first, id: 1 }, ...sideviewRooms.slice(1)]),
    /every room exactly once/,
  )
  assert.throws(
    () => validateSideviewLayout(rooms, [{ ...first, id: 8 }, ...sideviewRooms.slice(1)]),
    /every room exactly once/,
  )
  assert.throws(() => validateSideviewLayout(rooms.slice(1)), /furnishings/)
  assert.throws(
    () => validateSideviewLayout(rooms, [{ ...first, w: 160 }, ...sideviewRooms.slice(1)]),
    /overlapping or invalid/,
  )
  assert.throws(
    () => validateSideviewLayout(rooms, sideviewRooms, [...doors, [1, 2]]),
    /door graph/,
  )
  assert.throws(
    () => validateSideviewLayout(rooms, sideviewRooms, [doors[0], ...doors.slice(0, -1)]),
    /door graph/,
  )
  assert.throws(
    () => validateSideviewLayout(rooms, sideviewRooms, doors.slice(1)),
    /door graph/,
  )
  const higherLowerLanding = sideviewRooms.map((r) => r.id === 5 ? { ...r, h: r.h - 1 } : r)
  assert.throws(() => validateSideviewLayout(rooms, higherLowerLanding), /stair path/)
})
