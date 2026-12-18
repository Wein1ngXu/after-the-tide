import assert from 'node:assert/strict'
import test from 'node:test'
import { Drift, cityGate, legSeconds, maintenanceCache, regions, seaLevel, sounding } from '../src/core/regions.ts'
import { Dive } from '../src/core/explore.ts'
import { Expedition } from '../src/core/expedition.ts'
import { Equipment } from '../src/core/equipment.ts'
import { Salvage } from '../src/core/salvage.ts'
import { depthPercent, viewShift } from '../src/view/dive-projection.ts'

test('the current moves continuously, returns to A, and stops for the whole dive', () => {
  const drift = new Drift()
  const origin = drift.position
  assert(drift.speed > 0)
  drift.advance(legSeconds - 0.01)
  assert.equal(drift.region, regions.city)
  const near = drift.position
  drift.advance(0.02)
  assert.equal(drift.region, regions.industry)
  assert(Math.hypot(drift.position.east - near.east, drift.position.north - near.north) < 0.11)
  const diveRegion = drift.beginDive()
  const frozen = drift.position
  drift.advance(1000)
  assert.equal(drift.speed, 0)
  assert.equal(drift.region, diveRegion)
  assert.deepEqual(drift.position, frozen)
  drift.endDive()
  drift.advance(legSeconds - 0.01)
  assert.equal(drift.region, regions.city)
  assert(Math.hypot(drift.position.east - origin.east, drift.position.north - origin.north) < 1e-10)
})

test('projection uses a shared meter scale rather than the seabed, while dive and gear limits differ', () => {
  const shallow = new Dive(2, regions.city), deep = new Dive(2, regions.industry)
  assert.equal(seaLevel, 0)
  assert.equal(sounding(regions.city), undefined)
  assert.equal(sounding(regions.industry), undefined)
  assert.equal(sounding(regions.industry, { measure: () => 46 }), 46)
  assert.equal(viewShift(shallow), viewShift(deep))
  assert.equal(depthPercent(26, viewShift(shallow)), depthPercent(26, viewShift(deep)))
  shallow.step(6, 0, 1)
  deep.step(9, 0, 1)
  assert.deepEqual([shallow.depth, shallow.maxDepth, shallow.safeDepth, deep.depth, deep.maxDepth, deep.safeDepth],
    [26, 26, 30, 46, 46, 30])
  assert.equal(deep.risk.multiplier, 8)
  assert(Math.abs(depthPercent(35, viewShift(deep)) - depthPercent(26, viewShift(deep)) - 25) < 1e-10)
  deep.step(3, 0, -1)
  assert.equal(deep.risk.multiplier, 1)
  const limit = new Dive(2, { ...regions.industry, bounds: { left: -12, right: 12, deepest: 41 } })
  limit.step(9, 0, 1)
  limit.step(1, 0, 1)
  assert.equal(limit.depth, 41, 'the exploration boundary can be shallower than the seabed')
  limit.step(1, 1, 0)
  assert.equal(regions.industry.seabedDepth, 46)
})

test('landmark discoveries and station rooms/doors are remembered only in their region', () => {
  const world = new Expedition()
  world.discover(regions.city, cityGate)
  const city = world.interior(regions.city, cityGate)
  assert(city.cross(0))
  assert.equal(world.interior(regions.industry, cityGate), undefined)
  assert.equal(world.hasDiscovered(regions.industry, maintenanceCache), false)
  world.discover(regions.industry, maintenanceCache)
  assert(world.hasDiscovered(regions.industry, maintenanceCache))
  assert.equal(world.hasDiscovered(regions.city, maintenanceCache), false)
  assert.equal(world.interior(regions.city, cityGate), city)
  assert.deepEqual([...city.visited], [0, 1])
  assert.deepEqual([...city.opened], [0])
})

test('A→B→A conserves salvage, returns lost units only to their own site, and keeps global spending', () => {
  const world = new Expedition()
  const city = world.interior(regions.city, cityGate)
  const salvage = new Salvage(() => 0.01)
  const gear = new Equipment()
  assert(salvage.beginDive('city'))
  assert.equal(salvage.beginDive('industry'), false, 'cannot change region underwater')
  assert.equal(salvage.inspect('electronics', maintenanceCache.id), undefined)
  city.cross(0); city.cross(2)
  assert(salvage.collect('metal-parts', city))
  city.cross(2); city.cross(0); city.cross(1)
  city.beginStairs(); city.finishStairs(); city.cross(3)
  assert(salvage.collect('electronics', city))
  assert.deepEqual(salvage.settle('oxygen').lost, { 'metal-parts': 2, electronics: 1 })
  assert(salvage.beginDive('industry'))
  assert.equal(salvage.available('metal-parts'), 0)
  assert.equal(salvage.inspect('electronics', city), undefined)
  assert.equal(salvage.inspect('electronics', maintenanceCache.id).quantity, 1)
  assert(salvage.collect('electronics', maintenanceCache.id))
  assert.deepEqual(salvage.settle().kept, { electronics: 1 })
  assert.equal(salvage.stock('electronics'), 1)
  assert(salvage.beginDive('city'))
  assert.equal(salvage.available('metal-parts'), 2)
  assert.equal(salvage.available('electronics'), 1)
  assert(salvage.collect('electronics', city))
  city.cross(3); city.beginStairs(); city.finishStairs(); city.cross(1); city.cross(0); city.cross(2)
  assert(salvage.collect('metal-parts', city))
  assert.deepEqual(salvage.settle().kept, { electronics: 1, 'metal-parts': 2 })
  assert(gear.upgrade(salvage))
  assert.equal(salvage.stock('electronics'), 1)
  assert.equal(salvage.stock('metal-parts'), 0)
  for (const region of ['industry', 'city', 'industry']) {
    assert(salvage.beginDive(region))
    assert.equal(salvage.available('electronics'), 0)
    assert.equal(salvage.available('metal-parts'), 0)
    assert.equal(gear.level, 2)
    assert.deepEqual(salvage.settle().kept, {})
  }
  assert.equal(salvage.stock('electronics'), 1)
})
