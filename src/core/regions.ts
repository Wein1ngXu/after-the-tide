export type RegionId = 'city' | 'industry'
export type SiteId = string
export type Site = Readonly<{
  id: SiteId
  kind: 'interior' | 'cache'
  x: number
  depth: number
  radius: number
}>
export type Region = Readonly<{
  id: RegionId
  title: string
  leg: 'A' | 'B'
  seabedDepth: number
  bounds: Readonly<{ left: number; right: number; deepest: number }>
  sites: readonly Site[]
}>

export const cityGate = Object.freeze({ id: 'coastal-pump-station', kind: 'interior', x: 4, depth: 14, radius: 2.5 } as const)
export const maintenanceCache = Object.freeze({ id: 'submerged-switchgear', kind: 'cache', x: -8, depth: 35, radius: 2.3 } as const)
const citySeabed = 26
const industrySeabed = 46
export const regions: Readonly<Record<RegionId, Region>> = Object.freeze({
  city: Object.freeze({
    id: 'city', title: '沉没城区', leg: 'A', seabedDepth: citySeabed,
    bounds: Object.freeze({ left: -17, right: 17, deepest: citySeabed }), sites: Object.freeze([cityGate]),
  }),
  industry: Object.freeze({
    id: 'industry', title: '深水工业区', leg: 'B', seabedDepth: industrySeabed,
    bounds: Object.freeze({ left: -20, right: 20, deepest: industrySeabed }), sites: Object.freeze([maintenanceCache]),
  }),
})

export const seaLevel = 0
const radius = 38
export const legSeconds = 24
const lapSeconds = legSeconds * 2
const angularSpeed = 2 * Math.PI / lapSeconds

/** Stable circular current. Only the surface scene supplies active elapsed time. */
export class Drift {
  private elapsed = 0
  private locked: Region | undefined

  get region(): Region {
    return this.locked ?? (this.elapsed < legSeconds ? regions.city : regions.industry)
  }
  get position() {
    const angle = this.elapsed * angularSpeed
    return { east: radius * Math.sin(angle), north: -radius * Math.cos(angle) }
  }
  get heading() {
    return (90 - this.elapsed * angularSpeed * 180 / Math.PI + 360) % 360
  }
  get speed() {
    return this.locked ? 0 : angularSpeed * radius
  }
  get nextLegIn() {
    return legSeconds - (this.elapsed % legSeconds)
  }
  advance(seconds: number) {
    if (!this.locked && Number.isFinite(seconds) && seconds > 0) this.elapsed = (this.elapsed + seconds) % lapSeconds
  }
  beginDive() {
    return (this.locked ??= this.region)
  }
  endDive() {
    this.locked = undefined
  }
}

// Future constructed sonar can implement this capability. No free reading or
// hidden-site access through the current surface UI.
export interface SoundingCapability {
  measure(region: Region): number | undefined
}
export function sounding(region: Region, capability?: SoundingCapability): number | undefined {
  return capability?.measure(region)
}
