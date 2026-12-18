import { gate, maxDepth, type Dive } from '../core/explore.ts'

const ordinate = (depth: number) => ((depth + 6) / 36) * 100
const riskLabels = { safe: '安全水深', caution: '超出安全深度', pressure: '高压 · 耗氧加快', danger: '危险 · 氧气急降' }

export function diveHUD(d: Dive) {
  return `<div class="hud" aria-label="潜水状态">
    <div>深度 <b id="meters"></b> m <span id="zone"></span></div>
    <div>氧气 <b id="oxygen"></b> % <progress max="${d.oxygenCapacity}" aria-label="氧气储备"></progress></div>
    <div class="safety-row">装备安全 <b id="safe-depth">${d.safeDepth}</b> m</div>
    <div class="risk-row"><span id="risk-status" role="status"></span> <b id="risk-multiplier"></b></div>
  </div>
  <div class="scale">${[0, 8, 19, maxDepth].map((n) => `<span style="top:${ordinate(n)}%">— ${n} m</span>`).join('')}
  <div class="safety-tick" style="top:${ordinate(Math.min(d.safeDepth, maxDepth))}%"
    ${d.safeDepth > maxDepth ? 'data-off-scale' : ''}>安全 ${d.safeDepth} m${d.safeDepth > maxDepth ? ' ↓ · 超出本区' : ' ─'}</div></div>`
}

function label(root: HTMLElement, selector: string, value: string) {
  const node = root.querySelector(selector)!
  if (node.textContent !== value) node.textContent = value
}
export function paintDiveHUD(root: HTMLElement, d: Dive) {
  const { level, multiplier } = d.risk
  if (document.body.dataset.risk !== level) document.body.dataset.risk = level
  label(root, '#meters', d.depth.toFixed(1))
  label(root, '#oxygen', String(Math.ceil(100 * d.oxygen / d.oxygenCapacity)))
  label(root, '#zone', d.zone)
  label(root, '#risk-status', riskLabels[level])
  label(root, '#risk-multiplier', `×${multiplier}`)
  root.querySelector('progress')!.value = d.oxygen
  const button = root.querySelector<HTMLButtonElement>('[data-id=enter]')!
  button.disabled = !d.near
  label(root, '[data-id=enter]', d.near ? '进入泵站  ·  E' : `泵站入口  ·  ${d.distance.toFixed(1)} m`)
  label(root, '#guide',
    d.depth >= maxDepth ? '已达潜深极限，向上浮潜'
      : d.depth <= 0.2 ? '海面补氧中'
      : d.near ? '点击入口或按 E 进入'
      : d.oxygen / d.oxygenCapacity < 0.25 ? '氧气不足，向上浮至海面补氧'
      : `方向键 / WASD　·　游向橙色入口（深度 ${gate.depth} m）`)
}
