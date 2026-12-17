import test from 'node:test'
import assert from 'node:assert/strict'
import { Dive, Interior, doors, floorOf, maxDepth, rooms, stairs } from '../src/core/explore.ts'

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

test('doors only open from adjacent rooms on the same floor, with persistent discovery', () => {
  const r = new Interior()
  assert.equal(r.current, 0)
  assert.ok(r.exit)
  assert.ok(!r.cross(3))
  assert.ok(!r.cross(-1))
  assert.ok(!r.beginStairs())
  assert.deepEqual([...r.visited], [0])
  for (const door of [0, 2, 2, 0]) assert.ok(r.cross(door))
  assert.deepEqual([...r.visited], [0, 1, 3])
  assert.deepEqual([...r.opened], [0, 2])
  assert.ok(r.exit)
  assert.ok(r.cross(1))
  assert.equal(r.current, stairs[0])
  assert.ok(!r.cross(3), 'a door on a different floor is not adjacent')
  assert.ok(!r.exit, 'only the entrance hall can exit to the city')
})

test('stairs travel in both directions and lock doors and peeking before arrival', () => {
  const r = new Interior()
  assert.ok(!r.finishStairs())
  assert.ok(r.cross(1))
  assert.ok(r.beginStairs())
  assert.deepEqual(r.motion, { from: stairs[0], to: stairs[1] })
  assert.equal(r.current, stairs[0])
  assert.equal(floorOf(r.current), 1)
  assert.ok(!r.visited.has(stairs[1]))
  assert.ok(!r.beginStairs())
  assert.ok(!r.cross(1))
  assert.ok(r.finishStairs())
  assert.equal(floorOf(r.current), 2)
  assert.ok(r.visited.has(stairs[1]))
  assert.equal(r.motion, undefined)
  assert.ok(!r.finishStairs())

  assert.ok(r.peek(3))
  assert.ok(r.beginStairs())
  assert.deepEqual(r.motion, { from: stairs[1], to: stairs[0] })
  assert.equal(r.peeking, undefined)
  assert.ok(!r.peek(3), 'an otherwise available peek cannot start while moving')
  assert.ok(!r.cross(3), 'an otherwise adjacent door cannot open while moving')
  assert.equal(r.current, stairs[1])
  assert.ok(r.finishStairs())
  assert.ok(r.cross(1))
  assert.ok(r.exit)
  assert.deepEqual([...r.opened], [1], 'stairs do not open horizontal doors')
  assert.deepEqual([...r.visited], [0, stairs[0], stairs[1]])
})

test('peeking is exclusive, does not reveal or open, and is cleared on actual traversal', () => {
  const r = new Interior()
  assert.ok(!r.peek(2), 'plain door')
  assert.ok(!r.peek(3), 'nonadjacent observation door')
  assert.ok(r.peek(0))
  assert.equal(r.peeking, 0)
  assert.ok(!r.peek(0), 'ignore a repeated hold')
  assert.ok(!r.peek(1), 'cannot hold two different ports together')
  assert.equal(r.current, 0)
  assert.deepEqual([...r.visited], [0])
  assert.equal(r.opened.size, 0)
  r.clearPeek()
  r.clearPeek()
  assert.equal(r.peeking, undefined)
  assert.ok(r.peek(0))
  assert.ok(r.cross(0))
  assert.equal(r.peeking, undefined)
  assert.deepEqual([...r.visited], [0, 1])
  assert.deepEqual([...r.opened], [0])
  assert.ok(r.cross(0))
  assert.ok(!r.peek(0), 'an opened, explored destination no longer needs a peek')
})

test('all rooms can be reached from and returned to the airlock', () => {
  const reachable = (start) => {
    const seen = new Set([start])
    const queue = [start]
    while (queue.length) {
      const room = queue.shift()
      for (const [a, b] of [...doors, stairs]) {
        const next = room === a ? b : room === b ? a : undefined
        if (next !== undefined && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen
  }
  assert.deepEqual(rooms.map((_, id) => floorOf(id)), [1, 1, 2, 1, 2, 1, 2])
  for (const [a, b] of doors) assert.equal(floorOf(a), floorOf(b))
  assert.notEqual(floorOf(stairs[0]), floorOf(stairs[1]))
  assert.equal(reachable(0).size, rooms.length)
  assert.ok(rooms.every((_, id) => reachable(id).has(0)))

  const r = new Interior()
  for (const door of [0, 2, 2, 0, 1]) assert.ok(r.cross(door))
  assert.ok(r.beginStairs() && r.finishStairs())
  for (const door of [3, 4, 4, 3]) assert.ok(r.cross(door))
  assert.ok(r.beginStairs() && r.finishStairs())
  assert.ok(r.cross(1))
  assert.equal(r.visited.size, rooms.length)
  assert.equal(r.opened.size, doors.length)
  assert.ok(r.exit)
})
