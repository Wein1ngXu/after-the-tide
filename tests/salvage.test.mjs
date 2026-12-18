import test from 'node:test'
import assert from 'node:assert/strict'
import { Interior } from '../src/core/explore.ts'
import { Salvage, salvageItems, salvageSources } from '../src/core/salvage.ts'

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
  assert(salvage.beginDive())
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
  assert(salvage.beginDive())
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
  assert.equal(salvage.settle(), undefined)
  assert(salvage.beginDive())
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
  assert.deepEqual(salvage.settle(), { kind: 'safe', region: 'city', kept: { 'metal-parts': 2, 'sealed-supplies': 1 }, lost: {} })
  assert.equal(salvage.stock('metal-parts'), 2)
  assert.equal(salvage.stock('sealed-supplies'), 1)
  assert.equal(salvage.carried('metal-parts'), 0)
  assert.equal(salvage.carried('sealed-supplies'), 0)
  assert.equal(salvage.settle(), undefined)
  assert.equal(salvage.stock('metal-parts'), 2)
  assert(salvage.taken('metal-parts'))
  assert(salvage.taken('sealed-supplies'))

  assert(salvage.beginDive())
  assert(interior.cross(0))
  assert.equal(salvage.collect('sealed-supplies', interior), false)
  assert(interior.cross(2))
  assert.equal(salvage.collect('metal-parts', interior), false)
  assert(interior.cross(2) && interior.cross(0) && interior.cross(1))
  assert(interior.beginStairs() && interior.finishStairs() && interior.cross(3))
  assert(salvage.collect('electronics', interior))
  assert.deepEqual(salvage.settle(), { kind: 'safe', region: 'city', kept: { electronics: 1 }, lost: {} })
  assert.deepEqual(salvageItems.map(({ id }) => salvage.stock(id)), [2, 1, 1])
})

function workshop() {
  const station = new Interior()
  assert(station.cross(0) && station.cross(2))
  return station
}
test('rescue loses independent units and restores only the lost balance next dive', () => {
  const rolls = [0.29, 0.30]
  const salvage = new Salvage(() => rolls.shift())
  const interior = workshop()
  assert.equal(salvage.collect('metal-parts', interior), false, 'must be diving')
  assert(salvage.beginDive())
  assert(salvage.collect('metal-parts', interior))
  assert.equal(salvage.beginDive(), false, 'cannot reopen an active dive')
  assert.deepEqual(salvage.settle('oxygen'), {
    kind: 'oxygen', region: 'city', kept: { 'metal-parts': 1 }, lost: { 'metal-parts': 1 },
  })
  assert.equal(salvage.available('metal-parts'), 0)
  assert.equal(salvage.carried('metal-parts'), 0)
  assert.equal(salvage.settle('safe'), undefined, 'a second trigger must do nothing')
  assert.equal(salvage.stock('metal-parts'), 1)
  assert(salvage.beginDive())
  assert.equal(salvage.inspect('metal-parts', interior).quantity, 1)
  assert.equal(salvage.beginDive(), false)
  assert(salvage.collect('metal-parts', interior))
  assert.deepEqual(salvage.settle('safe'), { kind: 'safe', region: 'city', kept: { 'metal-parts': 1 }, lost: {} })
  assert.equal(salvage.stock('metal-parts'), 2)
  assert(salvage.beginDive())
  assert.equal(salvage.inspect('metal-parts', interior), undefined)
  assert.equal(rolls.length, 0)
})
test('empty rescue does not sample RNG; both all-lost and all-kept are valid', () => {
  for (const [roll, lost] of [[0, 2], [0.99, 0]]) {
    let samples = 0
    const salvage = new Salvage(() => { samples++; return roll })
    const interior = workshop()
    assert(salvage.beginDive())
    assert.deepEqual(salvage.settle('oxygen'), { kind: 'oxygen', region: 'city', kept: {}, lost: {} })
    assert.equal(samples, 0)
    assert(salvage.beginDive())
    assert(interior.cross(2))
    assert(salvage.collect('sealed-supplies', interior))
    assert.deepEqual(salvage.settle('safe').kept, { 'sealed-supplies': 1 })
    assert(salvage.beginDive())
    assert(interior.cross(2))
    assert(salvage.collect('metal-parts', interior))
    const result = salvage.settle('oxygen')
    assert.equal(samples, 2)
    assert.equal(result.lost['metal-parts'] ?? 0, lost)
    assert.equal(result.kept['metal-parts'] ?? 0, 2 - lost)
    assert.equal(salvage.stock('sealed-supplies'), 1, 'prior inventory is never at risk')
    assert(salvage.beginDive())
    assert.equal(salvage.available('metal-parts') + salvage.stock('metal-parts'), 2)
  }
})
test('upgrade payments use only deposited resources; failure is atomic and spent material does not respawn', () => {
  const salvage = new Salvage(() => assert.fail('a safe return should not sample RNG'))
  const interior = workshop()
  assert(salvage.beginDive() && salvage.collect('metal-parts', interior))
  assert.equal(salvage.spend({ 'metal-parts': 2 }), false)
  salvage.settle('safe')
  assert.equal(salvage.spend({ 'metal-parts': 2, electronics: 1 }), false)
  assert.equal(salvage.spend({ 'metal-parts': -2 }), false)
  assert.equal(salvage.stock('metal-parts'), 2)
  assert(interior.cross(2) && interior.cross(0) && interior.cross(1))
  assert(interior.beginStairs() && interior.finishStairs() && interior.cross(3))
  assert(salvage.beginDive() && salvage.collect('electronics', interior))
  salvage.settle('safe')
  assert(salvage.spend({ 'metal-parts': 2, electronics: 1 }))
  assert.equal(salvage.spend({ 'metal-parts': 2, electronics: 1 }), false)
  assert.equal(salvage.stock('metal-parts'), 0)
  assert.equal(salvage.stock('electronics'), 0)
  assert(salvage.beginDive())
  assert.equal(salvage.available('metal-parts'), 0)
  assert.equal(salvage.inspect('electronics', interior), undefined, 'spent pump material does not respawn')
  assert.equal(salvage.available('electronics'), 1, 'the independent shallow cabinet is still available')
})

test('one lost unit reappears after rescue without affecting the discovered room', () => {
  const salvage = new Salvage(() => 0.05)
  const interior = new Interior()
  assert(salvage.beginDive() && interior.cross(0))
  assert(salvage.collect('sealed-supplies', interior))
  assert.deepEqual(salvage.settle('oxygen'), {
    kind: 'oxygen', region: 'city', kept: {}, lost: { 'sealed-supplies': 1 },
  })
  assert.equal(salvage.settle('safe'), undefined)
  assert.equal(salvage.stock('sealed-supplies'), 0)
  assert(interior.visited.has(1))
  assert(salvage.beginDive())
  assert.equal(salvage.inspect('sealed-supplies', interior)?.quantity, 1)
})

test('identical item types have independent points, facilities and regions, and losses restore by source', () => {
  const first = {
    region: 'industry', site: 'test-cabinet', point: 'left-tray',
    id: 'electronics', quantity: 2, description: '测试用左托盘',
  }
  const otherTray = { ...first, point: 'right-tray', quantity: 1 }
  const otherSite = { ...first, site: 'test-other-cabinet', quantity: 1 }
  const otherRegion = { ...first, region: 'city', quantity: 1 }
  const rolls = [0.01, 0.99, 0.01, 0.99]
  const salvage = new Salvage(() => rolls.shift(), [first, otherTray, otherSite, otherRegion])
  assert(salvage.beginDive('industry'))
  assert.deepEqual(salvage.atSite(first.site).map(({ point, quantity }) => [point, quantity]),
    [['left-tray', 2], ['right-tray', 1]])
  assert.equal(salvage.available('electronics'), 4)
  assert.equal(salvage.collect('electronics', first.site, 'nonexistent'), false)
  assert(salvage.collect('electronics', first.site, first.point))
  assert.equal(salvage.collect('electronics', first.site, first.point), false, 'do not retarget a stale point')
  assert.equal(salvage.availableAt(first), 0)
  assert.equal(salvage.availableAt(otherTray), 1)
  assert.equal(salvage.availableAt(otherSite), 1)
  assert(salvage.collect('electronics', first.site, otherTray.point))
  assert(salvage.collect('electronics', otherSite.site, otherSite.point))
  assert.equal(salvage.carried('electronics'), 4)
  assert.deepEqual(salvage.settle('oxygen'), {
    kind: 'oxygen', region: 'industry', kept: { electronics: 2 }, lost: { electronics: 2 },
  })
  assert.equal(salvage.available('electronics'), 0, 'no replenishment before a new dive')
  assert.equal(salvage.settle(), undefined)
  assert.equal(salvage.stock('electronics'), 2)

  assert(salvage.beginDive('city'))
  assert.equal(salvage.availableAt(first), 0)
  assert.equal(salvage.availableAt(otherRegion), 1)
  assert.equal(salvage.inspect('electronics', otherRegion.site, otherRegion.point)?.quantity, 1)
  assert(salvage.collect('electronics', otherRegion.site, otherRegion.point))
  assert.deepEqual(salvage.settle(), {
    kind: 'safe', region: 'city', kept: { electronics: 1 }, lost: {},
  })

  assert(salvage.beginDive('industry'))
  assert.equal(salvage.availableAt(first), 1, 'restore just one lost unit at the first tray')
  assert.equal(salvage.availableAt(otherTray), 1, 'restore the fully lost tray independently')
  assert.equal(salvage.availableAt(otherSite), 0, 'kept resources never respawn elsewhere')
  assert.equal(salvage.available('electronics') + salvage.stock('electronics'), 5)
  assert(salvage.collect('electronics', first.site, first.point))
  assert(salvage.collect('electronics', first.site, otherTray.point))
  assert.deepEqual(salvage.settle().kept, { electronics: 2 })
  assert.equal(salvage.stock('electronics'), 5)
  assert.equal(rolls.length, 0)
  assert(salvage.beginDive('industry'))
  assert.equal(salvage.available('electronics'), 0)
})

test('identical room IDs in different facilities cannot grant access to the other facility’s point', () => {
  const official = salvageSources.find(({ room }) => room === 3)
  const alternative = { ...official, site: 'test-annex', quantity: 1 }
  const salvage = new Salvage(() => 1, [official, alternative])
  const first = workshop()
  const second = new Interior(alternative.site)
  assert(second.cross(0) && second.cross(2))
  assert(salvage.beginDive())
  assert.equal(salvage.inspect(official.id, first, official.point)?.quantity, 2)
  assert.equal(salvage.inspect(official.id, second, official.point)?.quantity, 1)
  assert(salvage.collect(alternative.id, second, alternative.point))
  assert.equal(salvage.inspect(official.id, second, official.point), undefined)
  assert.equal(salvage.inspect(official.id, first, official.point)?.quantity, 2)
  assert.throws(() => new Salvage(() => 1, [official, { ...official, id: 'electronics' }]),
    /Duplicate salvage point/)
})
