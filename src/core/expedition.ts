import { Interior } from './explore.ts'
import type { Region, RegionId, Site } from './regions.ts'

type RegionMemory = { interiors: Map<string, Interior>; discovered: Set<string> }

export class Expedition {
  private readonly memories = new Map<RegionId, RegionMemory>()
  private memory(region: Region): RegionMemory {
    let record = this.memories.get(region.id)
    if (!record) {
      record = { interiors: new Map(), discovered: new Set() }
      this.memories.set(region.id, record)
    }
    return record
  }
  discover(region: Region, site: Site) {
    if (region.sites.includes(site)) this.memory(region).discovered.add(site.id)
  }
  hasDiscovered(region: Region, site: Site) {
    return region.sites.includes(site) && this.memory(region).discovered.has(site.id)
  }
  interior(region: Region, site: Site) {
    if (site.kind !== 'interior' || !region.sites.includes(site)) return undefined
    const interiors = this.memory(region).interiors
    let state = interiors.get(site.id)
    if (!state) {
      state = new Interior(site.id)
      interiors.set(site.id, state)
    }
    return state
  }
}
