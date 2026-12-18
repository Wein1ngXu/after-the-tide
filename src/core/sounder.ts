import type { Base } from './base.ts'
import { sounding, type Region, type SoundingCapability } from './regions.ts'

/** The installed instrument reports local vertical range only. */
const depthSounder: SoundingCapability = {
  measure: ({ seabedDepth }) => seabedDepth,
}

export function equippedSounding(base: Pick<Base, 'has'>, region: Region): number | undefined {
  return sounding(region, base.has('sounder') ? depthSounder : undefined)
}
