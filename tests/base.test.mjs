import test from 'node:test'
import assert from 'node:assert/strict'
import { Base, Stock, size, floors } from '../src/core/base.ts'
const unit = { floor: 'deck', kind: 'cargo', x: 9, z: 3, turn: 0 }
test('initial footprints and structure', () => {
  const b = new Base()
  for (const u of b.units) {
    const [w, h] = size(u)
    for (let x = u.x; x < u.x + w; x++)
      for (let z = u.z; z < u.z + h; z++) {
        assert.ok(x < floors[u.floor].w && z < floors[u.floor].h)
        assert.equal(b.at(u.floor, x, z), u)
      }
    assert.ok(b.load(u.floor) <= b.capacity(u.floor))
  }
  assert.ok(b.remove(b.at('deck', 8, 0)))
})
test('rotation, occupancy, steel and refund', () => {
  const b = new Base(),
    rotated = { ...unit, turn: 1 }
  assert.ok(b.place(unit))
  assert.equal(b.place(rotated), '')
  assert.ok(b.place(rotated))
  assert.equal(b.stock.steel, 74)
  assert.equal(b.remove(b.at('deck', 9, 4)), '')
  assert.equal(b.stock.steel, 80)
  b.stock.steel = 0
  assert.ok(b.place(rotated))
  assert.equal(b.at('deck', 9, 3), undefined)
})
test('accepts independent floors and denies excess load', () => {
  const b = new Base()
  const p = { ...unit, x: 2, z: 2, kind: 'plant', floor: 'upper' }
  assert.equal(b.place(p), '')
  assert.equal(b.place({ ...p, floor: 'deck' }), '')
  assert.match(b.place({ ...p, x: 3 }), /承载/)
  assert.equal(b.place({ ...p, floor: 'lower', kind: 'beam' }), '')
  assert.equal(b.capacity('deck'), 92)
})
test('foundation reserves steel braces and prevents unsafe dismantling', () => {
  const b = new Base()
  assert.ok(b.place({ ...unit, floor: 'lower', kind: 'post', x: 5, z: 3 }))
  assert.equal(b.place({ ...unit, floor: 'lower', kind: 'post', x: 3, z: 2 }), '')
  const post = b.at('lower', 3, 2)
  b.stock.steel = 150
  for (let z = 0; z < 7; z++) for (let x = 0; x < 10; x++) b.place({ ...unit, x, z, kind: 'plant' })
  assert.ok(b.load('deck') > 90)
  assert.match(b.remove(post), /超载/)
  assert.ok(b.units.includes(post))
})
test('failed material transaction leaves footprint free', () => {
  const stock = new Stock()
  stock.spend = () => false
  const b = new Base(stock)
  assert.ok(b.place({ ...unit, turn: 1 }))
  assert.equal(b.at('deck', 9, 3), undefined)
})
