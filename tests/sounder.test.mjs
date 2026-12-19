import test from 'node:test'
import assert from 'node:assert/strict'
import { Base, Stock, catalog, options, size } from '../src/core/base.ts'
import { Equipment } from '../src/core/equipment.ts'
import { Drift, legSeconds, regions } from '../src/core/regions.ts'
import { Salvage } from '../src/core/salvage.ts'
import { equippedSounding } from '../src/core/sounder.ts'

const blueprint = { floor: 'deck', x: 6, z: 2, kind: 'sounder', turn: 0 }
const part = (site, id, quantity) => ({ region: 'city', site, point: id, id, quantity, description: site })
function fixture() {
  const bank = new Salvage(() => 0.8, [
    part('shallow', 'electronics', 1),
    part('pump', 'electronics', 1),
    part('pump', 'metal-parts', 2),
  ])
  const base = new Base(new Stock(), bank)
  const gear = new Equipment()
  const collect = (site, ids) => {
    assert(bank.beginDive('city'))
    for (const id of ids) assert(bank.collect(id, site))
    assert(bank.settle('safe'))
  }
  const balances = () => [base.stock.steel, bank.stock('electronics'), bank.stock('metal-parts'), gear.level]
  return { base, bank, gear, collect, balances }
}

test('sounder occupies a main-deck cell, consumes one recovered electronic and refunds it exactly once', () => {
  const { base, collect, balances, bank } = fixture()
  assert.deepEqual(size(blueprint), [1, 1])
  assert.equal(catalog.sounder.cost, 6)
  assert(options('deck').includes('sounder'))
  assert(!options('upper').includes('sounder') && !options('lower').includes('sounder'))
  assert.equal(equippedSounding(base, regions.city), undefined)
  assert.match(base.place(blueprint), /电子元件不足/)
  collect('shallow', ['electronics'])
  assert.equal(base.place(blueprint), '')
  assert.deepEqual(balances(), [74, 0, 0, 1])
  assert.equal(base.load('deck'), new Base().load('deck') + catalog.sounder.load)
  const placed = base.at('deck', 6, 2)
  assert.equal(equippedSounding(base, regions.city), 26)
  assert.equal(base.remove(placed), '')
  assert.equal(equippedSounding(base, regions.city), undefined)
  assert.match(base.remove(placed), /选择建筑/)
  assert.deepEqual(balances(), [80, 1, 0, 1])
  assert.equal(bank.availableAt({ region: 'city', site: 'shallow', point: 'electronics' }), 0)
  assert.equal(base.place({ ...blueprint, turn: 1 }), '')
  assert.deepEqual(balances(), [74, 0, 0, 1])
  assert.equal(equippedSounding(base, regions.city), 26)
})

test('invalid placement, load, repeated confirmation, and rejected debits preserve both ledgers', () => {
  const { base, collect, balances, bank } = fixture()
  collect('shallow', ['electronics'])
  collect('pump', ['electronics'])
  for (const proposed of [{ floor: 'upper' }, { floor: 'lower' }, { x: -1 }, { x: 8, z: 0 }]) {
    assert(base.place({ ...blueprint, ...proposed }))
    assert.deepEqual(balances(), [80, 2, 0, 1])
  }
  const originalLoad = base.load.bind(base)
  base.load = (floor) => base.capacity(floor)
  assert.match(base.place(blueprint), /承载不足/)
  base.load = originalLoad
  base.stock.steel = 5
  assert.match(base.place(blueprint), /钢材不足/)
  assert.deepEqual(balances(), [5, 2, 0, 1])
  base.stock.steel = 80
  const debit = bank.spend.bind(bank)
  bank.spend = () => false
  assert.match(base.place(blueprint), /扣款失败/)
  assert.deepEqual(balances(), [80, 2, 0, 1])
  assert.equal(base.at('deck', 6, 2), undefined)
  bank.spend = debit
  assert.equal(base.place(blueprint), '')
  assert.match(base.place(blueprint), /最多建造/)
  assert.match(base.place({ ...blueprint, x: 7 }), /最多建造/)
  assert.deepEqual(balances(), [74, 1, 0, 1])
})

test('the installed sounder reads only the current region seabed, including a locked dive', () => {
  const { base, collect } = fixture()
  const drift = new Drift()
  collect('shallow', ['electronics'])
  assert.equal(base.place(blueprint), '')
  assert.equal(equippedSounding(base, drift.region), 26)
  drift.advance(legSeconds)
  assert.equal(equippedSounding(base, drift.region), 46)
  const adjustedBed = { ...regions.industry, seabedDepth: 52, bounds: { ...regions.industry.bounds, deepest: 39 } }
  assert.equal(equippedSounding(base, adjustedBed), 52, 'reading is not a dive boundary or equipment limit')
  assert.equal(drift.beginDive().id, 'industry')
  const before = drift.position
  drift.advance(legSeconds * 2 + 1)
  assert.deepEqual(drift.position, before)
  assert.equal(equippedSounding(base, drift.region), 46)
  drift.endDive()
  drift.advance(legSeconds)
  assert.equal(equippedSounding(base, drift.region), 26)
})

for (const first of ['sounder', 'upgrade']) test(`A alone supports both purchases: ${first} first`, () => {
  const { base, bank, gear, collect, balances } = fixture()
  function sounder() {
    collect('shallow', ['electronics'])
    assert.equal(base.place(blueprint), '')
  }
  function upgrade() {
    collect('pump', ['electronics', 'metal-parts'])
    assert(gear.upgrade(2, bank))
  }
  if (first === 'sounder') { sounder(); upgrade() }
  else { upgrade(); sounder() }
  assert.deepEqual(balances(), [74, 0, 0, 2])
  assert.equal(base.has('sounder'), true)
  assert(bank.beginDive('city'))
  assert(!bank.collect('electronics', 'shallow'))
  assert(!bank.collect('electronics', 'pump'))
  assert(!bank.collect('metal-parts', 'pump'))
  assert.deepEqual(bank.settle('safe').kept, {})
})
