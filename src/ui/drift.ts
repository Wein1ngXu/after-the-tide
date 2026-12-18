import { Drift } from '../core/regions.ts'
import { equippedSounding } from '../core/sounder.ts'
import { base } from './construction.ts'
import { equipment } from './equipment.ts'
export const drift = new Drift()
export function driftPanel() {
  return `<section class="drift-status" aria-label="基地漂流">
    <div class="drift-reading"><strong class="drift-leg"></strong><span class="drift-sounding"></span>
      <span class="drift-safe" hidden></span></div>
    <div class="drift-position"></div>
    <div class="drift-course"></div>
  </section>`
}
export function paintDrift(root: HTMLElement) {
  const panel = root.querySelector<HTMLElement>('.drift-status')
  if (!panel) return
  const region = drift.region
  panel.dataset.region = region.id
  const { east, north } = drift.position
  const depth = equippedSounding(base, region)
  const safeDepth = equipment.spec.safeDepth
  const reading = panel.querySelector<HTMLElement>('.drift-sounding')!
  const safe = panel.querySelector<HTMLElement>('.drift-safe')!
  if (depth === undefined) {
    delete reading.dataset.depth
    delete safe.dataset.safeDepth
    delete safe.dataset.overDepth
  } else {
    if (reading.dataset.depth !== String(depth)) reading.dataset.depth = String(depth)
    if (safe.dataset.safeDepth !== String(safeDepth)) safe.dataset.safeDepth = String(safeDepth)
    safe.toggleAttribute('data-over-depth', depth > safeDepth)
  }
  const unknown = depth === undefined
  const note = !unknown && depth > safeDepth ? '海床超出装备安全深度，仍可下潜' : ''
  if (safe.hidden !== unknown) safe.hidden = unknown
  if (safe.title !== note) safe.title = note
  const values = {
    'drift-leg': `漂流航段 ${region.leg}`,
    'drift-sounding': depth === undefined ? '水深未知' : `海床 ${depth} m`,
    'drift-safe': depth === undefined ? '' : `装备安全 ${safeDepth} m`,
    'drift-position': `相对航标 ${Math.round(east)} E · ${Math.round(north)} N`,
    'drift-course': `流向 ${Math.round(drift.heading) % 360}° · ${drift.speed.toFixed(1)} m/s ｜ ${Math.ceil(drift.nextLegIn)} 秒后到航段 ${region.leg === 'A' ? 'B' : 'A'}`,
  }
  for (const [field, value] of Object.entries(values)) {
    const node = panel.querySelector(`.${field}`)!
    if (node.textContent !== value) node.textContent = value
  }
}
