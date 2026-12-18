import type { Dive } from '../core/explore.ts'
export const viewMeters = 36
export const skyMeters = 6
export const viewShift = (dive: Dive) => dive.region.id === 'city' ? 0 : Math.max(0, dive.depth - 24)
export const depthPercent = (depth: number, shift: number) =>
  (depth + skyMeters - shift) / viewMeters * 100
