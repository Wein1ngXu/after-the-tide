export type RiskLevel = 'safe' | 'caution' | 'pressure' | 'danger'
export type DepthRisk = Readonly<{
  level: RiskLevel
  multiplier: number
  excess: number
}>

const bands = [
  { maxExcess: 0, level: 'safe', multiplier: 1 },
  { maxExcess: 5, level: 'caution', multiplier: 2 },
  { maxExcess: 10, level: 'pressure', multiplier: 4 },
  { maxExcess: 20, level: 'danger', multiplier: 8 },
  { maxExcess: Infinity, level: 'danger', multiplier: 15 },
] as const

export function depthRisk(depth: number, safeDepth: number): DepthRisk {
  const excess = Math.max(0, depth - safeDepth)
  const band = bands.find(({ maxExcess }) => excess <= maxExcess) ?? bands[bands.length - 1]
  return { level: band.level, multiplier: band.multiplier, excess }
}

export const surfaceDepth = 0.2
export const inSurfaceBand = (depth: number): boolean => depth <= surfaceDepth
const surfaceRefill = 16
const baseConsumption = (depth: number) => 0.65 + 0.043 * depth

type DiveInterval = Readonly<{
  depth: number
  verticalSpeed: number
  maxDepth: number
  seconds: number
  safeDepth: number
  oxygen: number
  oxygenCapacity: number
}>

// A frame may cross several pressure bands, surface, or stop at the seabed.
// Between boundaries the depth is linear or fixed and the oxygen integral is exact.
export function integrateDiveOxygen({
  depth,
  verticalSpeed,
  maxDepth,
  seconds,
  safeDepth,
  oxygen,
  oxygenCapacity,
}: DiveInterval) {
  const depthAt = (t: number) => Math.max(0, Math.min(maxDepth, depth + verticalSpeed * t))
  if (oxygen <= 0) return { time: 0, depth: depthAt(0), oxygen: 0 }
  if (seconds <= 0) return { time: 0, depth: depthAt(0), oxygen }

  const times = [0, seconds]
  if (verticalSpeed) {
    const boundaries = [
      0,
      surfaceDepth,
      ...bands.filter(({ maxExcess }) => Number.isFinite(maxExcess))
        .map(({ maxExcess }) => safeDepth + maxExcess),
      maxDepth,
    ]
    for (const boundary of boundaries) {
      if (boundary < 0 || boundary > maxDepth) continue
      const time = (boundary - depth) / verticalSpeed
      if (time > 0 && time < seconds) times.push(time)
    }
    times.sort((a, b) => a - b)
  }

  for (let i = 1; i < times.length; i++) {
    const start = times[i - 1]
    const end = times[i]
    const duration = end - start
    if (!duration) continue
    const midpoint = depthAt((start + end) / 2)
    if (inSurfaceBand(midpoint)) {
      oxygen = Math.min(oxygenCapacity, oxygen + surfaceRefill * duration)
      continue
    }

    const { multiplier } = depthRisk(midpoint, safeDepth)
    const first = baseConsumption(depthAt(start)) * multiplier
    const last = baseConsumption(depthAt(end)) * multiplier
    const consumption = (first + last) * duration / 2
    if (oxygen <= consumption) {
      // Solve the partial interval's linear-rate integral without subtracting
      // nearly equal roots. Do not let a later surface interval revive the diver.
      const slope = (last - first) / duration
      const terminalRate = Math.sqrt(Math.max(0, first * first + 2 * slope * oxygen))
      const time = start + Math.min(duration, 2 * oxygen / (first + terminalRate))
      return { time, depth: depthAt(time), oxygen: 0 }
    }
    oxygen -= consumption
  }
  return { time: seconds, depth: depthAt(seconds), oxygen }
}
