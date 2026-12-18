import type { Interior } from './explore.ts'
import { cityGate, maintenanceCache, type RegionId } from './regions.ts'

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

export type SalvageItem = (typeof salvageItems)[number]
export type SalvageId = SalvageItem['id']
type AmountsMap = Map<SalvageId, number>
type RegionalFind = { id: SalvageId; site: string; room?: number; name: string; quantity: number; description: string }
const finds: Readonly<Record<RegionId, readonly RegionalFind[]>> = {
  city: salvageItems.map((item) => ({ ...item, site: cityGate.id })),
  industry: [{
    id: 'electronics', site: maintenanceCache.id, quantity: 1, name: '电子元件',
    description: '深水配电柜内的备用控制板，装在密封盒里',
  }],
}
type RegionSalvage = { remaining: AmountsMap; recover: AmountsMap }

export type SalvageAmounts = Readonly<Partial<Record<SalvageId, number>>>
export type ReturnKind = 'safe' | 'oxygen'
export type ReturnReceipt = Readonly<{ kind: ReturnKind; kept: SalvageAmounts; lost: SalvageAmounts }>
export const rescueLossChance = 0.30

export class Salvage {
  private readonly regions = new Map<RegionId, RegionSalvage>()
  private region: RegionId = 'city'
  private readonly carrying = new Map<SalvageId, number>()
  private readonly storage = new Map<SalvageId, number>()
  private diving = false

  private regional(): RegionSalvage {
    let state = this.regions.get(this.region)
    if (!state) {
      state = { remaining: new Map(finds[this.region].map(({ id, quantity }) => [id, quantity])), recover: new Map() }
      this.regions.set(this.region, state)
    }
    return state
  }

  // The callback is injected in unit tests. The default is sampled only when a
  // rescue really occurs, not when carrying or inspecting an item.
  private readonly random: () => number
  constructor(random: () => number = () => Math.random()) {
    this.random = random
  }

  beginDive(region: RegionId = 'city'): boolean {
    if (this.diving) return false
    this.region = region
    const state = this.regional()
    for (const [id, quantity] of state.recover) {
      state.remaining.set(id, this.available(id) + quantity)
    }
    state.recover.clear()
    this.diving = true
    return true
  }

  available(id: SalvageId): number {
    return this.regional().remaining.get(id) ?? 0
  }

  taken(id: SalvageId): boolean {
    return this.available(id) === 0
  }

  inspect(id: string, location: Interior | string): RegionalFind | undefined {
    if (!this.diving) return undefined
    const item = finds[this.region].find((candidate) => candidate.id === id && (
      typeof location === 'string'
        ? candidate.site === location && candidate.room === undefined
        : candidate.room === location.current && location.visited.has(candidate.room) &&
          location.peeking === undefined && !location.motion
    ))
    if (!item) return undefined
    const quantity = this.available(item.id)
    return quantity > 0 ? { ...item, quantity } : undefined
  }

  collect(id: string, location: Interior | string): boolean {
    const item = this.inspect(id, location)
    if (!item) return false
    this.regional().remaining.set(item.id, 0)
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
        const recovery = this.regional().recover
        recovery.set(id, (recovery.get(id) ?? 0) + lostCount)
      }
    }
    this.carrying.clear()
    this.diving = false
    return { kind, kept, lost }
  }
}
