export const equipmentTiers = {
  1: { name: '简易潜水装备', safeDepth: 15, oxygenCapacity: 100 },
  2: { name: '加固潜水装备', safeDepth: 30, oxygenCapacity: 120 },
  3: { name: '深潜装备', safeDepth: 50, oxygenCapacity: 150 },
  4: { name: '重型深潜装备', safeDepth: 80, oxygenCapacity: 180 },
  5: { name: '深海探索装备', safeDepth: 120, oxygenCapacity: 220 },
} as const

export type EquipmentLevel = keyof typeof equipmentTiers

type UpgradeMaterial = 'metal-parts' | 'electronics'
type UpgradeMaterials = Readonly<Partial<Record<UpgradeMaterial, number>>>

export const upgradeCost = { 'metal-parts': 2, electronics: 1 } as const satisfies UpgradeMaterials

export class Equipment {
  private current: EquipmentLevel = 1

  get level(): EquipmentLevel {
    return this.current
  }

  get spec() {
    return equipmentTiers[this.current]
  }

  get next() {
    return this.current === 1 ? equipmentTiers[2] : undefined
  }

  upgrade(stock: { spend(cost: UpgradeMaterials): boolean }): boolean {
    if (this.current !== 1 || !stock.spend(upgradeCost)) return false
    this.current = 2
    return true
  }
}
