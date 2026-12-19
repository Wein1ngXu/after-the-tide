import assert from 'node:assert/strict'
import test from 'node:test'
import { depthRisk, integrateDiveOxygen } from '../src/core/dive-risk.ts'
import { Equipment, equipmentTiers } from '../src/core/equipment.ts'
import { Dive } from '../src/core/explore.ts'
import { Salvage, salvageSources } from '../src/core/salvage.ts'
import { regions, cityGate, shallowCache, maintenanceCache } from '../src/core/regions.ts'
import { catalog, sounderParts } from '../src/core/base.ts'

test('equipment catalog centralizes safe depth and oxygen capacity for all five levels', () => {
  assert.deepEqual(Object.values(equipmentTiers).map(({ safeDepth, oxygenCapacity }) =>
    [safeDepth, oxygenCapacity]), [[15, 100], [30, 120], [50, 150], [80, 180], [120, 220]])
  assert.deepEqual(Object.values(equipmentTiers).map(({ name }) => name), [
    '简易潜水装备', '加固潜水装备', '深潜装备', '重型深潜装备', '深海探索装备',
  ])
  for (const [level, spec] of Object.entries(equipmentTiers)) {
    const diver = new Dive(Number(level))
    assert.equal(diver.safeDepth, spec.safeDepth)
    assert.equal(diver.oxygenCapacity, spec.oxygenCapacity)
    assert.equal(diver.oxygen, spec.oxygenCapacity)
  }
})

test('upgrade offers are sequential and only debit for their own target tier', () => {
  const equipment = new Equipment()
  const spends = []
  const stock = { spend(cost) { spends.push(cost); return true } }
  const existingDive = new Dive(equipment.level)
  assert.equal(equipment.level, 1)
  assert.deepEqual(equipment.next, { level: 2, spec: equipmentTiers[2],
    cost: { 'metal-parts': 2, electronics: 1 } })
  assert(!equipment.upgrade(3, stock), 'cannot skip Lv.2')
  assert(equipment.upgrade(2, stock))
  assert(!equipment.upgrade(2, stock), 'repeated confirmation must not purchase Lv.3')
  assert.deepEqual(equipment.next, { level: 3, spec: equipmentTiers[3],
    cost: { electronics: 1, 'sealed-supplies': 1 } })
  const upgradedDive = new Dive(equipment.level)
  assert(equipment.upgrade(3, stock))
  assert(!equipment.upgrade(3, stock))
  assert(!equipment.upgrade(4, stock))
  assert.equal(equipment.next, undefined)
  assert.equal(equipment.level, 3)
  assert.deepEqual(spends, [{ 'metal-parts': 2, electronics: 1 }, { electronics: 1, 'sealed-supplies': 1 }])
  for (const diver of [existingDive, upgradedDive]) diver.depth = 26
  assert.equal(existingDive.risk.multiplier, 8)
  assert.equal(upgradedDive.risk.multiplier, 1)
  assert.equal(upgradedDive.oxygen, 120)
})

test('insufficient, carried and already consumed assets cannot pay an upgrade', () => {
  const equipment = new Equipment()
  const stock = new Salvage()
  const inv = () => Object.fromEntries(['metal-parts', 'electronics', 'sealed-supplies'].map(id => [id, stock.stock(id)]))
  stock.refund({ 'metal-parts': 1, electronics: 1 })
  assert(!equipment.upgrade(2, stock))
  assert.deepEqual(inv(), { 'metal-parts': 1, electronics: 1, 'sealed-supplies': 0 })
  stock.refund({ 'metal-parts': 1 })
  assert(equipment.upgrade(2, stock))
  stock.refund({ electronics: 1 })
  assert(!equipment.upgrade(3, stock))
  assert.equal(stock.stock('electronics'), 1, 'missing supplies must not charge electronics')
  assert(stock.spend({ electronics: 1 }))
  stock.refund({ 'sealed-supplies': 1 })
  assert(!equipment.upgrade(3, stock))
  assert.deepEqual(inv(), { 'metal-parts': 0, electronics: 0, 'sealed-supplies': 1 })
  stock.beginDive('industry')
  assert(stock.collect('electronics', maintenanceCache.id))
  assert.equal(stock.carried('electronics'), 1)
  assert(!equipment.upgrade(3, stock))
  assert.equal(stock.stock('sealed-supplies'), 1)
  stock.settle()
  assert(equipment.upgrade(3, stock))
  assert.deepEqual(inv(), { 'metal-parts': 0, electronics: 0, 'sealed-supplies': 0 })
  stock.beginDive('industry')
  assert.equal(stock.atSite(maintenanceCache.id).length, 0)
  stock.settle()
})

test('finite source ledger pays for both upgrades and a retained sounder exactly once', () => {
  const sources = Object.fromEntries(salvageSources.map(source => [source.point, source.quantity]))
  assert.deepEqual(sources, { 'repair-bench': 2, 'duty-locker': 1, 'pump-spares': 1,
    'sealed-controller': 1, 'cabinet-control-board': 1 })
  const available = Object.fromEntries(['metal-parts', 'electronics', 'sealed-supplies'].map(id => [id,
    salvageSources.filter(source => source.id === id).reduce((count, source) => count + source.quantity, 0)]))
  const gear = new Equipment()
  const stock = new Salvage()
  stock.refund(available)
  assert(stock.spend(sounderParts))
  assert(gear.upgrade(2, stock))
  assert(gear.upgrade(3, stock))
  assert.deepEqual(Object.keys(available).map(id => stock.stock(id)), [0, 0, 0])
  assert.equal(catalog.sounder.cost, 6)
  assert.equal(salvageSources.find(source => source.point === 'duty-locker').site, cityGate.id)
  assert.equal(salvageSources.find(source => source.point === 'sealed-controller').site, shallowCache.id)
})

test('Lv.3 is safe at B seabed and exactly at 50 m, with risk just beyond', () => {
  const seabed = regions.industry.seabedDepth
  const drains = [2, 3].map(level => {
    const initial = new Dive(level, regions.industry)
    const { oxygen } = integrateDiveOxygen({
      depth: seabed, verticalSpeed: 0, maxDepth: seabed, seconds: 1,
      safeDepth: initial.safeDepth, oxygen: initial.oxygen, oxygenCapacity: initial.oxygenCapacity,
    })
    return initial.oxygen - oxygen
  })
  assert.equal(seabed, 46)
  assert(Math.abs(drains[0] - 21.024) < 1e-9)
  assert(Math.abs(drains[1] - 2.628) < 1e-9)
  assert.equal(depthRisk(50, 50).multiplier, 1)
  assert.equal(depthRisk(50.001, 50).multiplier, 2)
})

test('depth risk bands share no endpoints and more than 20m excess uses ×15', () => {
  for (const [depth, level, multiplier] of [
    [0, 'safe', 1],
    [15, 'safe', 1],
    [15.001, 'caution', 2],
    [20, 'caution', 2],
    [20.001, 'pressure', 4],
    [25, 'pressure', 4],
    [25.001, 'danger', 8],
    [35, 'danger', 8],
    [35.001, 'danger', 15],
  ]) {
    assert.deepEqual(depthRisk(depth, 15), { level, multiplier, excess: Math.max(0, depth - 15) })
  }
  assert.deepEqual(depthRisk(26, 30), { level: 'safe', multiplier: 1, excess: 0 })
  const deep = integrateDiveOxygen({
    depth: 36, verticalSpeed: 0, maxDepth: 50, seconds: 0.5,
    safeDepth: 15, oxygen: 100, oxygenCapacity: 100,
  })
  assert.equal(deep.depth, 36)
  assert.equal(deep.oxygen, 100 - (0.65 + 0.043 * 36) * 15 * 0.5)
})
