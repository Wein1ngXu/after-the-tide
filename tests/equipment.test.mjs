import assert from 'node:assert/strict'
import test from 'node:test'
import { depthRisk, integrateDiveOxygen } from '../src/core/dive-risk.ts'
import { Equipment, equipmentTiers, upgradeCost } from '../src/core/equipment.ts'
import { Dive } from '../src/core/explore.ts'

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

test('Lv.1 upgrades only after an atomic material debit, and cannot pay twice', () => {
  const equipment = new Equipment()
  let attempts = 0
  const balance = { 'metal-parts': 1, electronics: 1 }
  const stock = {
    spend(cost) {
      attempts++
      assert.deepEqual(cost, { 'metal-parts': 2, electronics: 1 })
      const entries = Object.entries(cost)
      if (entries.some(([id, quantity]) => balance[id] < quantity)) return false
      for (const [id, quantity] of entries) balance[id] -= quantity
      return true
    },
  }

  assert.deepEqual(upgradeCost, { 'metal-parts': 2, electronics: 1 })
  assert.equal(equipment.level, 1)
  assert.equal(equipment.spec, equipmentTiers[1])
  assert.equal(equipment.next, equipmentTiers[2])
  assert.equal(equipment.upgrade(stock), false)
  assert.deepEqual(balance, { 'metal-parts': 1, electronics: 1 })

  Object.assign(balance, { 'metal-parts': 2, electronics: 0 })
  assert.equal(equipment.upgrade(stock), false)
  assert.deepEqual(balance, { 'metal-parts': 2, electronics: 0 })
  assert.equal(equipment.level, 1)

  balance.electronics = 1
  const existingDive = new Dive(equipment.level)
  assert.equal(equipment.upgrade(stock), true)
  assert.equal(equipment.level, 2)
  assert.equal(equipment.spec, equipmentTiers[2])
  assert.equal(equipment.next, undefined)
  assert.deepEqual(balance, { 'metal-parts': 0, electronics: 0 })
  Object.assign(balance, { 'metal-parts': 2, electronics: 1 })
  assert.equal(equipment.upgrade(stock), false)
  assert.equal(attempts, 3, 'an unsupported upgrade must not attempt a debit')
  assert.deepEqual(balance, { 'metal-parts': 2, electronics: 1 })

  const upgradedDive = new Dive(equipment.level)
  for (const diver of [existingDive, upgradedDive]) diver.depth = 26
  assert.equal(existingDive.safeDepth, 15)
  assert.equal(existingDive.risk.multiplier, 8)
  assert.equal(upgradedDive.safeDepth, 30)
  assert.equal(upgradedDive.risk.multiplier, 1)
  assert.equal(upgradedDive.oxygen, 120)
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
