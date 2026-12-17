import type { Interior } from './explore.ts'

export const salvageItems = [
  {
    id: 'metal-parts',
    room: 3,
    name: '金属零件',
    quantity: 2,
    description: '检修台旁的耐蚀金属配件，表面有锈斑，但螺纹仍完好',
  },
  {
    id: 'sealed-supplies',
    room: 1,
    name: '密封补给箱',
    quantity: 1,
    description: '值班室的密封箱，搭扣和封条都没有破损',
  },
  {
    id: 'electronics',
    room: 2,
    name: '电子元件',
    quantity: 1,
    description: '泵组旁找到的电子元件，防水袋仍然密封',
  },
] as const

type SalvageItem = (typeof salvageItems)[number]
export type SalvageId = SalvageItem['id']

export class Salvage {
  private readonly collected = new Set<SalvageId>()
  private readonly carrying = new Map<SalvageId, number>()
  private readonly storage = new Map<SalvageId, number>()

  taken(id: SalvageId): boolean {
    return this.collected.has(id)
  }

  inspect(id: string, interior: Interior): SalvageItem | undefined {
    if (interior.peeking !== undefined || interior.motion) return undefined
    return salvageItems.find(
      (item) =>
        item.id === id &&
        item.room === interior.current &&
        interior.visited.has(item.room) &&
        !this.taken(item.id),
    )
  }

  collect(id: string, interior: Interior): boolean {
    const item = this.inspect(id, interior)
    if (!item) return false
    this.collected.add(item.id)
    this.carrying.set(item.id, item.quantity)
    return true
  }

  carried(id: SalvageId): number {
    return this.carrying.get(id) ?? 0
  }

  stock(id: SalvageId): number {
    return this.storage.get(id) ?? 0
  }

  settle(): number {
    let deposited = 0
    for (const [id, quantity] of this.carrying) {
      this.storage.set(id, this.stock(id) + quantity)
      deposited += quantity
    }
    this.carrying.clear()
    return deposited
  }
}
