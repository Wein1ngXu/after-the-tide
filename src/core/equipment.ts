import type { SalvageAmounts } from './salvage.ts'

export const equipmentTiers = {
  1: { name: '简易潜水装备', safeDepth: 15, oxygenCapacity: 100 },
  2: { name: '加固潜水装备', safeDepth: 30, oxygenCapacity: 120 },
  3: { name: '深潜装备', safeDepth: 50, oxygenCapacity: 150 },
  4: { name: '重型深潜装备', safeDepth: 80, oxygenCapacity: 180 },
  5: { name: '深海探索装备', safeDepth: 120, oxygenCapacity: 220 },
} as const

export type EquipmentLevel = keyof typeof equipmentTiers
type AvailableLevel = 1 | 2 | 3
type UpgradeLevel = Exclude<AvailableLevel, 1>

const upgradeCosts = {
  2: { 'metal-parts': 2, electronics: 1 },
  3: { electronics: 1, 'sealed-supplies': 1 },
} as const satisfies Record<UpgradeLevel, SalvageAmounts>

export class Equipment {
  private current: AvailableLevel = 1

  get level(): AvailableLevel {
    return this.current
  }

  get spec() {
    return equipmentTiers[this.current]
  }

  get next() {
    if (this.current === 3) return undefined
    const level: UpgradeLevel = this.current === 1 ? 2 : 3
    const cost: SalvageAmounts = upgradeCosts[level]
    return { level, spec: equipmentTiers[level], cost }
  }

  // Each confirmation is tied to the tier it displayed, not whatever is next
  // by the time a stale or duplicate click arrives.
  upgrade(target: UpgradeLevel, stock: { spend(cost: SalvageAmounts): boolean }): boolean {
    const next = this.next
    if (!next || target !== next.level || !stock.spend(next.cost)) return false
    this.current = next.level
    return true
  }
}
