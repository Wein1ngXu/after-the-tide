import type { Interior } from './explore.ts'
import { cityGate, maintenanceCache, shallowCache, type RegionId, type SiteId } from './regions.ts'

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

// Point IDs are local to their facility; identical point and type IDs in
// another facility or region do not refer to the same supply.
type SourceIdentity = Readonly<{ region: RegionId; site: SiteId; point: string }>
export type SalvageSource = SourceIdentity & Readonly<{
  id: SalvageId
  room?: number
  quantity: number
  description: string
}>
export type SalvageFind = SalvageSource & Readonly<{ name: string }>

const cityPoints = {
  'metal-parts': 'repair-bench',
  'sealed-supplies': 'duty-locker',
  electronics: 'pump-spares',
} as const
export const salvageSources: readonly SalvageSource[] = [
  ...salvageItems.map(({ name: _, ...item }) => ({
    ...item, region: 'city' as const, site: cityGate.id, point: cityPoints[item.id],
  })),
  {
    region: 'city', site: shallowCache.id, point: 'sealed-controller',
    id: 'electronics', quantity: 1, description: '浅水配电箱内的密封控制器，防水封盖仍然完整',
  },
  {
    region: 'industry', site: maintenanceCache.id, point: 'cabinet-control-board',
    id: 'electronics', quantity: 1, description: '深水配电柜内的备用控制板，装在密封盒里',
  },
]

const names = Object.fromEntries(salvageItems.map(({ id, name }) => [id, name])) as
  Readonly<Record<SalvageId, string>>
const identify = ({ region, site, point }: SourceIdentity) => JSON.stringify([region, site, point])
type SourceState = { readonly definition: SalvageSource; remaining: number; recover: number }

export type SalvageAmounts = Readonly<Partial<Record<SalvageId, number>>>
export type ReturnKind = 'safe' | 'oxygen'
export type ReturnReceipt = Readonly<{
  kind: ReturnKind
  region: RegionId
  kept: SalvageAmounts
  lost: SalvageAmounts
}>
export const rescueLossChance = 0.30

export class Salvage {
  private readonly sources = new Map<string, SourceState>()
  private region: RegionId = 'city'
  private readonly carrying = new Map<string, number>()
  private readonly storage = new Map<SalvageId, number>()
  private diving = false

  // Tests can supply isolated fixtures and deterministic rolls. RNG is sampled
  // per carried unit only for a real oxygen rescue, never when picking it up.
  private readonly random: () => number
  constructor(
    random: () => number = () => Math.random(),
    definitions: readonly SalvageSource[] = salvageSources,
  ) {
    this.random = random
    for (const source of definitions) {
      const key = identify(source)
      if (this.sources.has(key)) throw new Error(`Duplicate salvage point: ${key}`)
      if (!source.site || !source.point || !Object.hasOwn(names, source.id) ||
          !Number.isInteger(source.quantity) || source.quantity <= 0) {
        throw new Error(`Invalid salvage point: ${key}`)
      }
      this.sources.set(key, {
        definition: Object.freeze({ ...source }), remaining: source.quantity, recover: 0,
      })
    }
  }

  beginDive(region: RegionId = 'city'): boolean {
    if (this.diving) return false
    this.region = region
    for (const source of this.sources.values()) {
      if (source.definition.region !== region) continue
      source.remaining += source.recover
      source.recover = 0
    }
    this.diving = true
    return true
  }

  available(id: SalvageId): number {
    let count = 0
    for (const { definition, remaining } of this.sources.values()) {
      if (definition.region === this.region && definition.id === id) count += remaining
    }
    return count
  }

  availableAt(source: SourceIdentity): number {
    return source.region === this.region ? this.sources.get(identify(source))?.remaining ?? 0 : 0
  }

  taken(id: SalvageId): boolean {
    return this.available(id) === 0
  }

  private matches(site: SiteId, room?: number): SalvageFind[] {
    if (!this.diving) return []
    const finds: SalvageFind[] = []
    for (const { definition, remaining } of this.sources.values()) {
      if (definition.region === this.region && definition.site === site &&
          definition.room === room && remaining > 0) {
        finds.push({ ...definition, name: names[definition.id], quantity: remaining })
      }
    }
    return finds
  }

  atSite(site: SiteId): SalvageFind[] {
    return this.matches(site)
  }

  inRoom(site: SiteId, room: number): SalvageFind[] {
    return this.matches(site, room)
  }

  inspect(id: string, location: Interior | SiteId, point?: string): SalvageFind | undefined {
    const matches = typeof location === 'string'
      ? this.atSite(location)
      : !location.motion && location.peeking === undefined && location.visited.has(location.current)
        ? this.inRoom(location.siteId, location.current)
        : []
    return matches.find((item) => item.id === id && (point === undefined || item.point === point))
  }

  collect(id: string, location: Interior | SiteId, point?: string): boolean {
    const item = this.inspect(id, location, point)
    if (!item) return false
    const key = identify(item)
    this.sources.get(key)!.remaining = 0
    this.carrying.set(key, item.quantity)
    return true
  }

  carried(id: SalvageId): number {
    let count = 0
    for (const [key, quantity] of this.carrying) {
      if (this.sources.get(key)!.definition.id === id) count += quantity
    }
    return count
  }

  stock(id: SalvageId): number {
    return this.storage.get(id) ?? 0
  }

  spend(cost: SalvageAmounts): boolean {
    if (this.diving) return false
    const entries = Object.entries(cost) as [SalvageId, number][]
    if (!entries.length || entries.some(([id, count]) =>
      !Object.hasOwn(names, id) || !Number.isInteger(count) || count <= 0 || this.stock(id) < count,
    )) return false
    for (const [id, count] of entries) this.storage.set(id, this.stock(id) - count)
    return true
  }

  /** Return committed construction materials to the base, not to a salvage point. */
  refund(amounts: SalvageAmounts): void {
    for (const [id, count] of Object.entries(amounts) as [SalvageId, number][]) {
      if (Object.hasOwn(names, id) && Number.isInteger(count) && count > 0) {
        this.storage.set(id, this.stock(id) + count)
      }
    }
  }

  settle(kind: ReturnKind = 'safe'): ReturnReceipt | undefined {
    if (!this.diving) return undefined
    const kept: Partial<Record<SalvageId, number>> = {}
    const lost: Partial<Record<SalvageId, number>> = {}
    for (const [key, quantity] of this.carrying) {
      const source = this.sources.get(key)!
      const { id } = source.definition
      let lostCount = 0
      if (kind === 'oxygen') {
        for (let i = 0; i < quantity; i++) {
          if (this.random() < rescueLossChance) lostCount++
        }
      }
      const keptCount = quantity - lostCount
      if (keptCount) {
        kept[id] = (kept[id] ?? 0) + keptCount
        this.storage.set(id, this.stock(id) + keptCount)
      }
      if (lostCount) {
        lost[id] = (lost[id] ?? 0) + lostCount
        source.recover += lostCount
      }
    }
    this.carrying.clear()
    this.diving = false
    return { kind, region: this.region, kept, lost }
  }
}
