import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Vector3 } from 'three'
import { addIndustry } from '../src/view/industry.ts'
import { Drift, cityGate, diveMarkerSite, legSeconds, maintenanceCache, regions, seaLevel, shallowCache, sounding } from '../src/core/regions.ts'
import { Dive, Interior } from '../src/core/explore.ts'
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
  assert.equal(salvage.available('electronics'), 2)
  assert.equal(salvage.inspect('electronics', city)?.quantity, 1)
  assert(salvage.collect('electronics', city))
  city.cross(3); city.beginStairs(); city.finishStairs(); city.cross(1); city.cross(0); city.cross(2)
  assert(salvage.collect('metal-parts', city))
  assert.deepEqual(salvage.settle().kept, { electronics: 1, 'metal-parts': 2 })
  assert(gear.upgrade(2, salvage))
  assert.equal(salvage.stock('electronics'), 1)
  assert.equal(salvage.stock('metal-parts'), 0)
  for (const region of ['industry', 'city', 'industry']) {
    assert(salvage.beginDive(region))
    assert.equal(salvage.available('electronics'), region === 'city' ? 1 : 0)
    assert.equal(salvage.available('metal-parts'), 0)
    assert.equal(gear.level, 2)
    assert.equal(salvage.collect('electronics', shallowCache.id, 'sealed-controller'), region === 'city')
    assert.deepEqual(salvage.settle().kept, region === 'city' ? { electronics: 1 } : {})
  }
  assert.equal(salvage.stock('electronics'), 2)
})

test('the industrial cabinet mesh and interactive site share coordinates and the configured seabed', () => {
  const moved = { ...maintenanceCache, x: -11, depth: 39 }
  const extra = { ...moved, id: 'fixture-secondary', x: 6, depth: 42, radius: 5 }
  const r = { ...regions.industry, seabedDepth: 53, bounds: { ...regions.industry.bounds, deepest: 53 },
    sites: [moved, extra] }
  const scene = new Scene()
  addIndustry(scene, r)
  const seabed = scene.getObjectByName('industrial-seabed')
  assert.equal(seabed.getWorldPosition(new Vector3()).y + seabed.geometry.parameters.height / 2,
    -r.seabedDepth)
  const dive = new Dive(3, r)
  assert.equal(dive.maxDepth, r.seabedDepth)
  for (const facility of r.sites) {
    const cabinet = scene.getObjectByName(`industrial-facility:${facility.id}`)
    assert.deepEqual(cabinet.getWorldPosition(new Vector3()).toArray(), [facility.x, -facility.depth, 0])
    assert(cabinet.geometry.attributes.position.count > 100, 'the anchor must own the actual cabinet model')
    Object.assign(dive, { x: facility.x, depth: facility.depth })
    assert.equal(dive.site, facility)
    assert.equal(dive.distance, 0)
    assert(dive.near)
  }
})

test('multiple facilities select the closest reachable anchor before an out-of-range marker', () => {
  const first = { ...maintenanceCache, x: 0, radius: 1 }
  const second = { ...first, id: 'farther-but-reachable', x: 5, radius: 4 }
  const dive = new Dive(2, { ...regions.industry, sites: [first, second] })
  Object.assign(dive, { x: 1.5, depth: first.depth })
  assert.equal(dive.site, second)
  assert(dive.near)
  Object.assign(dive, { x: -2 })
  assert.equal(dive.site, first)
  assert(!dive.near)
})

test('the shallow cache is an independent, nearby A-region target within Lv.1 limits', () => {
  const dive = new Dive()
  assert.equal(diveMarkerSite(dive.region, dive.site, dive.x, dive.depth), cityGate,
    'the original pump stays the default marker before the shallow cache is nearby')
  assert.equal(dive.near, false)
  assert.equal(shallowCache.depth, 10)
  assert(shallowCache.depth + shallowCache.radius <= dive.safeDepth)
  assert(shallowCache.depth - shallowCache.radius > 0)
  const onSurface = new Dive()
  Object.assign(onSurface, { x: shallowCache.x, depth: 0 })
  assert.equal(onSurface.near, false, 'cannot inspect the cabinet from the surface')
  dive.step(5 / (6 / Math.sqrt(2)), -1, 1)
  assert.equal(dive.site, shallowCache)
  assert.equal(diveMarkerSite(dive.region, dive.site, dive.x, dive.depth), shallowCache)
  assert(dive.near, 'ordinary diagonal movement can reach the shallow cabinet')
  assert.equal(dive.risk.multiplier, 1)
  const expedition = new Expedition()
  assert(!expedition.hasDiscovered(regions.city, shallowCache))
  assert.equal(expedition.interior(regions.city, shallowCache), undefined)
  expedition.discover(regions.city, shallowCache)
  assert(expedition.hasDiscovered(regions.city, shallowCache))
  assert(!expedition.hasDiscovered(regions.city, cityGate), 'discovering the cabinet is not discovering the pump')
})

test('a lost shallow controller returns to A at its own pickup point, without duplicating the pump or B', () => {
  const salvage = new Salvage(() => 0.01)
  const station = new Interior()
  assert(station.cross(1) && station.beginStairs() && station.finishStairs() && station.cross(3))
  assert(salvage.beginDive('city'))
  const source = salvage.inspect('electronics', shallowCache.id, 'sealed-controller')
  assert.deepEqual([source.region, source.site, source.point, source.id, source.quantity],
    ['city', shallowCache.id, 'sealed-controller', 'electronics', 1])
  assert.equal(salvage.inspect('electronics', station)?.point, 'pump-spares')
  assert(salvage.collect('electronics', shallowCache.id, source.point))
  assert.equal(salvage.collect('electronics', shallowCache.id, source.point), false)
  assert.equal(salvage.inspect('electronics', station)?.quantity, 1)
  assert.deepEqual(salvage.settle('oxygen').lost, { electronics: 1 })
  assert.equal(salvage.stock('electronics'), 0)
  assert.equal(salvage.availableAt(source), 0, 'do not restore in the same trip')
  assert(salvage.beginDive('industry'))
  assert.equal(salvage.inspect('electronics', maintenanceCache.id)?.quantity, 1)
  assert.equal(salvage.availableAt(source), 0, 'wrong region must not draw a shallow controller')
  assert.equal(salvage.inspect('electronics', shallowCache.id, source.point), undefined)
  salvage.settle()
  assert(salvage.beginDive('city'))
  assert.equal(salvage.availableAt(source), 1)
  assert(salvage.collect('electronics', shallowCache.id, source.point))
  assert(salvage.collect('electronics', station, 'pump-spares'))
  assert.deepEqual(salvage.settle().kept, { electronics: 2 })
  assert.equal(salvage.stock('electronics'), 2)
  assert(salvage.beginDive('city'))
  assert.equal(salvage.availableAt(source), 0)
  assert.equal(salvage.inspect('electronics', station), undefined)
})
