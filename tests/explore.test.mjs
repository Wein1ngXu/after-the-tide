import test from 'node:test'
import assert from 'node:assert/strict'
import { Dive, Interior, doors, floorOf, maxDepth, rooms, stairs } from '../src/core/explore.ts'

test('dive, surface, bounds and oxygen', () => {
  const d = new Dive()
  assert.ok(!d.near)
  d.step(2.7, 1, 1)
  assert.ok(d.near && d.oxygen < 100)
  d.step(6, -1, 1)
  assert.equal(d.depth, maxDepth)
  assert.equal(d.x, -17)
  d.step(12, 1, -1)
  assert.deepEqual([d.depth, d.oxygen, d.x], [0, 100, 17])
  assert.ok(d.step(150, 0, 1))
})

function approx(actual, expected, epsilon = 1e-9) {
  assert(Math.abs(actual - expected) <= epsilon, `${actual} not within ${epsilon} of ${expected}`)
}

test('a single dive frame applies each crossed pressure band and the seabed clamp', () => {
  const d = new Dive()
  d.depth = 14
  assert.equal(d.step(2.5, 0, 1), false)
  assert.equal(d.depth, 26)
  const descent = [
    [14, 15, 1],
    [15, 20, 2],
    [20, 25, 4],
    [25, 26, 8],
  ].reduce((total, [from, to, rate]) =>
    total + (0.65 + 0.043 * (from + to) / 2) * (to - from) / 6 * rate, 0)
  const atBottom = (0.65 + 0.043 * 26) * 8 * 0.5
  approx(d.oxygen, 100 - descent - atBottom)

  assert.equal(d.step(2, 0, -1), false)
  assert.equal(d.depth, 14)
  assert.equal(d.risk.multiplier, 1)
  approx(d.oxygen, 100 - 2 * descent - atBottom)
  d.step(1, 0, 0)
  approx(d.oxygen, 100 - 2 * descent - atBottom - (0.65 + 0.043 * 14))
})

test('water refills only after reaching the surface band and caps at the equipped capacity', () => {
  const d = new Dive(2)
  d.depth = 1
  d.oxygen = 10
  d.step(1, 0, -1)
  assert.equal(d.depth, 0)
  const surfacing = (1 - 0.2) / 6
  approx(d.oxygen, 10 - (0.65 + 0.043 * 0.6) * surfacing + 16 * (1 - surfacing))
  d.depth = 0.2
  d.step(10, 0, 0)
  assert.equal(d.oxygen, 120)
  d.step(1, 0, 1)
  assert(d.oxygen < 120)
  assert.equal(d.risk.multiplier, 1)
})

test('frame subdivision agrees across pressure bands, shore and surface clamps', () => {
  const large = new Dive()
  const small = new Dive()
  Object.assign(large, { x: 16.5, depth: 13.5, oxygen: 92 })
  Object.assign(small, { x: 16.5, depth: 13.5, oxygen: 92 })
  for (const [seconds, dx, dy] of [[4.1, 1, 1], [9.7, -1, -1]]) {
    assert.equal(large.step(seconds, dx, dy), false)
    for (let i = 0; i < 720; i++) assert.equal(small.step(seconds / 720, dx, dy), false)
    approx(large.x, small.x)
    approx(large.depth, small.depth)
    approx(large.oxygen, small.oxygen)
  }
  assert.equal(large.x, -17)
  assert.equal(large.depth, 0)
})

test('a long frame still exhausts oxygen before the diver can reach the surface', () => {
  const large = new Dive()
  const small = new Dive()
  Object.assign(large, { depth: 26, oxygen: 6 })
  Object.assign(small, { depth: 26, oxygen: 6 })
  assert.equal(large.step(15, 1, -1), true)
  for (let i = 0; i < 900; i++) {
    if (small.step(1 / 60, 1, -1)) break
  }
  assert.equal(large.oxygen, 0)
  assert.equal(small.oxygen, 0)
  assert(large.depth > 0.2 && large.depth < 25)
  approx(small.depth, large.depth)
  approx(small.x, large.x)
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
