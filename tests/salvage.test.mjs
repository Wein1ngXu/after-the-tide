import test from 'node:test'
import assert from 'node:assert/strict'
import { Interior } from '../src/core/explore.ts'
import { Salvage, salvageItems } from '../src/core/salvage.ts'

test('the salvage catalog lists three distinct finds in the intended rooms', () => {
  assert.deepEqual(
    salvageItems.map(({ id, room, name, quantity }) => [id, room, name, quantity]),
    [
      ['metal-parts', 3, '金属零件', 2],
      ['sealed-supplies', 1, '密封补给箱', 1],
      ['electronics', 2, '电子元件', 1],
    ],
  )
  assert(salvageItems.every(({ description }) => description.trim().length > 0))
})

test('inspection and collection reject unknown IDs and remote or unvisited rooms', () => {
  const salvage = new Salvage()
  const interior = new Interior()
  assert.equal(salvage.inspect('unknown', interior), undefined)
  assert.equal(salvage.collect('unknown', interior), false)
  assert.equal(salvage.inspect('metal-parts', interior), undefined)
  assert.equal(salvage.collect('metal-parts', interior), false)

  assert(interior.cross(0))
  assert.equal(salvage.inspect('sealed-supplies', interior)?.id, 'sealed-supplies')
  assert(interior.cross(2))
  assert(interior.visited.has(1))
  assert.equal(salvage.inspect('sealed-supplies', interior), undefined)
  assert.equal(salvage.collect('sealed-supplies', interior), false)

  // Even a current room must be in the discovery set before its items are usable.
  assert(interior.visited.delete(3))
  assert.equal(salvage.inspect('metal-parts', interior), undefined)
  assert.equal(salvage.collect('metal-parts', interior), false)
  assert.equal(salvage.carried('metal-parts'), 0)
})

test('peeking or moving on stairs cannot inspect or collect salvage', () => {
  const salvage = new Salvage()
  const interior = new Interior()
  assert(interior.peek(0))
  assert.equal(salvage.inspect('sealed-supplies', interior), undefined)
  assert.equal(salvage.collect('sealed-supplies', interior), false)
  interior.clearPeek()

  assert(interior.cross(1))
  assert(interior.beginStairs())
  assert.equal(salvage.inspect('electronics', interior), undefined)
  assert.equal(salvage.collect('electronics', interior), false)
  assert(interior.finishStairs())
  assert(interior.peek(3))
  assert.equal(salvage.collect('electronics', interior), false)
  assert(interior.cross(3))
  assert.equal(salvage.inspect('electronics', interior)?.room, 2)

  // Isolate each guard from room mismatch with an otherwise eligible presentation.
  interior.peeking = 3
  assert.equal(salvage.inspect('electronics', interior), undefined)
  assert.equal(salvage.collect('electronics', interior), false)
  interior.clearPeek()
  interior.motion = { from: 2, to: 5 }
  assert.equal(salvage.inspect('electronics', interior), undefined)
  assert.equal(salvage.collect('electronics', interior), false)
  assert.equal(salvage.taken('electronics'), false)
})

test('inspection is read-only, collection is one-time, and settlement cannot duplicate units', () => {
  const salvage = new Salvage()
  const interior = new Interior()
  assert.equal(salvage.settle(), 0)
  assert(interior.cross(0))
  assert(interior.cross(2))
  assert.equal(salvage.inspect('metal-parts', interior)?.quantity, 2)
  assert.equal(salvage.inspect('metal-parts', interior)?.quantity, 2)
  assert.equal(salvage.taken('metal-parts'), false)
  assert.equal(salvage.carried('metal-parts'), 0)
  assert(salvage.collect('metal-parts', interior))
  assert.equal(salvage.collect('metal-parts', interior), false)
  assert.equal(salvage.inspect('metal-parts', interior), undefined)
  assert.equal(salvage.carried('metal-parts'), 2)
  assert.equal(salvage.stock('metal-parts'), 0)

  assert(interior.cross(2))
  assert(salvage.collect('sealed-supplies', interior))
  assert(interior.cross(0))
  assert(interior.exit)
  assert.equal(salvage.settle(), 3)
  assert.equal(salvage.stock('metal-parts'), 2)
  assert.equal(salvage.stock('sealed-supplies'), 1)
  assert.equal(salvage.carried('metal-parts'), 0)
  assert.equal(salvage.carried('sealed-supplies'), 0)
  assert.equal(salvage.settle(), 0)
  assert.equal(salvage.stock('metal-parts'), 2)
  assert(salvage.taken('metal-parts'))
  assert(salvage.taken('sealed-supplies'))

  assert(interior.cross(0))
  assert.equal(salvage.collect('sealed-supplies', interior), false)
  assert(interior.cross(2))
  assert.equal(salvage.collect('metal-parts', interior), false)
  assert(interior.cross(2) && interior.cross(0) && interior.cross(1))
  assert(interior.beginStairs() && interior.finishStairs() && interior.cross(3))
  assert(salvage.collect('electronics', interior))
  assert.equal(salvage.settle(), 1)
  assert.deepEqual(salvageItems.map(({ id }) => salvage.stock(id)), [2, 1, 1])
})

test('both return modes deposit without loss and show different stock notices', async () => {
  const { salvage, salvageLedger, settleReturn } = await import('../src/ui/salvage.ts')
  const station = new Interior()
  assert.ok(station.cross(0))
  assert.ok(salvage.collect('sealed-supplies', station))
  settleReturn('oxygen')
  assert.equal(salvage.stock('sealed-supplies'), 1)
  assert.equal(salvage.carried('sealed-supplies'), 0)
  assert.match(salvageLedger('stock'), /data-return="oxygen">耗氧自动返航/)
  assert.ok(station.cross(2))
  assert.ok(salvage.collect('metal-parts', station))
  settleReturn('safe')
  assert.equal(salvage.stock('metal-parts'), 2)
  assert.match(salvageLedger('stock'), /data-return="safe">安全返航/)
  settleReturn('safe')
  assert.equal(salvage.stock('metal-parts'), 2)
  assert.equal(salvage.stock('sealed-supplies'), 1)
})
