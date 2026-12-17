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
export type SalvageAmounts = Readonly<Partial<Record<SalvageId, number>>>
export type ReturnKind = 'safe' | 'oxygen'
export type ReturnReceipt = Readonly<{ kind: ReturnKind; kept: SalvageAmounts; lost: SalvageAmounts }>
export const rescueLossChance = 0.30

export class Salvage {
  private readonly remaining = new Map<SalvageId, number>(salvageItems.map(({ id, quantity }) => [id, quantity]))
  private readonly carrying = new Map<SalvageId, number>()
  private readonly storage = new Map<SalvageId, number>()
  private readonly recoverNextDive = new Map<SalvageId, number>()
  private diving = false

  // The callback is injected in unit tests. The default is sampled only when a
  // rescue really occurs, not when carrying or inspecting an item.
  private readonly random: () => number
  constructor(random: () => number = () => Math.random()) {
    this.random = random
  }

  beginDive(): boolean {
    if (this.diving) return false
    for (const [id, quantity] of this.recoverNextDive) {
      this.remaining.set(id, this.available(id) + quantity)
    }
    this.recoverNextDive.clear()
    this.diving = true
    return true
  }

  available(id: SalvageId): number {
    return this.remaining.get(id) ?? 0
  }

  taken(id: SalvageId): boolean {
    return this.available(id) === 0
  }

  inspect(id: string, interior: Interior): (Omit<SalvageItem, 'quantity'> & { quantity: number }) | undefined {
    if (!this.diving || interior.peeking !== undefined || interior.motion) return undefined
    const item = salvageItems.find(
      (candidate) => candidate.id === id && candidate.room === interior.current &&
        interior.visited.has(candidate.room),
    )
    if (!item) return undefined
    const quantity = this.available(item.id)
    return quantity > 0 ? { ...item, quantity } : undefined
  }

  collect(id: string, interior: Interior): boolean {
    const item = this.inspect(id, interior)
    if (!item) return false
    this.remaining.set(item.id, 0)
    this.carrying.set(item.id, this.carried(item.id) + item.quantity)
    return true
  }

  carried(id: SalvageId): number {
    return this.carrying.get(id) ?? 0
  }

  stock(id: SalvageId): number {
    return this.storage.get(id) ?? 0
  }

  spend(cost: SalvageAmounts): boolean {
    if (this.diving) return false
    const entries = Object.entries(cost) as [SalvageId, number][]
    if (!entries.length || entries.some(([id, count]) =>
      !salvageItems.some((item) => item.id === id) ||
      !Number.isInteger(count) || count <= 0 || this.stock(id) < count,
    )) return false
    for (const [id, count] of entries) this.storage.set(id, this.stock(id) - count)
    return true
  }

  settle(kind: ReturnKind = 'safe'): ReturnReceipt | undefined {
    if (!this.diving) return undefined
    const kept: Partial<Record<SalvageId, number>> = {}
    const lost: Partial<Record<SalvageId, number>> = {}
    for (const [id, quantity] of this.carrying) {
      let lostCount = 0
      if (kind === 'oxygen') {
        for (let i = 0; i < quantity; i++) {
          if (this.random() < rescueLossChance) lostCount++
        }
      }
      const keptCount = quantity - lostCount
      if (keptCount) {
        kept[id] = keptCount
        this.storage.set(id, this.stock(id) + keptCount)
      }
      if (lostCount) {
        lost[id] = lostCount
        this.recoverNextDive.set(id, (this.recoverNextDive.get(id) ?? 0) + lostCount)
      }
    }
    this.carrying.clear()
    this.diving = false
    return { kind, kept, lost }
  }
}
