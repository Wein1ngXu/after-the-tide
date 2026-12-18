import { Drift, sounding } from '../core/regions.ts'
export const drift = new Drift()
export function driftPanel() {
  return `<section class="drift-status" aria-label="基地漂流">
    <div><strong class="drift-leg"></strong><span class="drift-sounding"></span></div>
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
  const values = {
    'drift-leg': `漂流航段 ${region.leg}`,
    'drift-sounding': sounding(region) === undefined ? '水深未知' : '水深已测',
    'drift-position': `相对航标 ${Math.round(east)} E · ${Math.round(north)} N`,
    'drift-course': `流向 ${Math.round(drift.heading) % 360}° · ${drift.speed.toFixed(1)} m/s ｜ ${Math.ceil(drift.nextLegIn)} 秒后到航段 ${region.leg === 'A' ? 'B' : 'A'}`,
  }
  for (const [field, value] of Object.entries(values)) {
    const node = panel.querySelector(`.${field}`)!
    if (node.textContent !== value) node.textContent = value
  }
}
