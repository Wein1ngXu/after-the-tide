import type { Dive } from '../core/explore.ts'
import { inSurfaceBand } from '../core/dive-risk.ts'
import { cacheRevealRange, diveMarkerSite, siteDistance } from '../core/regions.ts'
import { depthPercent, viewShift } from '../view/dive-projection.ts'

const lowOxygen = (d: Dive) => d.oxygen / d.oxygenCapacity < 0.25
const oxygenWarning = '低氧警告：请上浮至海面补氧'

export function paintDialogOxygen(dialog: HTMLDialogElement, d: Dive) {
  const warning = dialog.querySelector<HTMLElement>('.dialog-oxygen')
  if (!warning) return
  const low = lowOxygen(d)
  warning.hidden = !low
  const message = !low ? ''
    : `氧气仅剩 ${Math.ceil(100 * d.oxygen / d.oxygenCapacity)}% · ${inSurfaceBand(d.depth) ? '海面补氧中' : '关闭窗口后立即上浮补氧'}`
  if (warning.textContent !== message) warning.textContent = message
}

const fixedTicks = [0, 8, 19, 26, 34, 42, 50, 58]
const riskLabels = { safe: '安全水深', caution: '超出安全深度', pressure: '高压 · 耗氧加快', danger: '危险 · 氧气急降' }

export function diveHUD(d: Dive) {
  return `<div class="hud" aria-label="潜水状态">
    <div>深度 <b id="meters"></b> m <span id="zone"></span></div>
    <div>氧气 <b id="oxygen"></b> % <progress max="${d.oxygenCapacity}" aria-label="氧气储备"></progress></div>
    <div id="low-oxygen" role="status" hidden>低氧 · 立即上浮</div>
    <div class="safety-row">装备安全 <b id="safe-depth">${d.safeDepth}</b> m</div>
    <div class="risk-row"><span id="risk-status" role="status"></span> <b id="risk-multiplier"></b></div>
  </div>
  <div class="scale">${(d.region.id === 'city' ? fixedTicks.slice(0, 4) : fixedTicks).map((n) => `<span data-mark="${n}" hidden>— ${n} m</span>`).join('')}
  <div class="safety-tick"></div></div>`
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
  const surface = inSurfaceBand(d.depth)
  const low = lowOxygen(d)
  root.querySelector<HTMLElement>('#low-oxygen')!.hidden = !low
  if (low) label(root, '#low-oxygen', surface ? '低氧 · 海面补氧中' : '低氧 · 立即上浮')
  label(root, '#risk-status', riskLabels[level])
  label(root, '#risk-multiplier', `×${multiplier}`)
  root.querySelector('progress')!.value = d.oxygen

  const shift = viewShift(d)
  for (const tick of root.querySelectorAll<HTMLElement>('.scale [data-mark]')) {
    const position = depthPercent(Number(tick.dataset.mark), shift)
    tick.hidden = position < 13 || position > 93
    tick.style.top = position + '%'
  }
  const mark = root.querySelector<HTMLElement>('.safety-tick')!
  // Fixed graduations pan with the camera; they never scale to a region's bed.
  // In the familiar city we keep the existing out-of-range gear label.
  const limit = d.region.bounds.deepest
  const offScale = d.region.id === 'city' && d.safeDepth > limit
  const position = depthPercent(offScale ? limit : d.safeDepth, shift)
  mark.toggleAttribute('data-off-scale', offScale)
  mark.toggleAttribute('data-edge', position > 89 && !offScale)
  mark.style.top = Math.max(22, Math.min(89, position)) + '%'
  if (offScale) mark.style.top = position + '%'
  label(root, '.safety-tick', `安全 ${d.safeDepth} m${offScale ? ' ↓ · 超出本区' : position > 89 ? ' ↓' : position < 22 ? ' ↑' : ' ─'}`)

  const site = diveMarkerSite(d.region, d.site, d.x, d.depth)
  const distance = site ? siteDistance(site, d.x, d.depth) : Infinity
  const near = !!site && distance <= site.radius
  const siteTitle = site?.title ?? '沉没配电柜'
  const button = root.querySelector<HTMLButtonElement>('.marker button')!
  const marker = button.parentElement!
  const sitePosition = site ? depthPercent(site.depth, shift) : 0
  marker.hidden = !site || (site.kind === 'cache' &&
    (distance > cacheRevealRange || sitePosition < 10 || sitePosition > 94))
  button.disabled = !near
  const kind = site?.kind ?? ''
  if (marker.dataset.siteKind !== kind) marker.dataset.siteKind = kind
  const siteId = site?.id ?? ''
  if (button.dataset.site !== siteId) button.dataset.site = siteId
  const action = kind === 'cache' ? 'inspect-cache' : 'enter'
  if (button.dataset.id !== action) button.dataset.id = action
  if (site?.kind === 'interior') {
    label(root, '.marker button', near ? '进入泵站  ·  E' : `泵站入口  ·  ${distance.toFixed(1)} m`)
  } else if (site) {
    label(root, '.marker button', near ? `调查${siteTitle}  ·  E` : `${siteTitle}  ·  ${distance.toFixed(1)} m`)
  }
  label(root, '#guide',
    surface ? '海面补氧中'
      : low ? oxygenWarning
      : d.depth >= d.maxDepth ? '已达潜深极限，向上浮潜'
      : near ? site?.kind === 'interior' ? '点击入口或按 E 进入' : `点击${siteTitle}或按 E 调查`
      : site?.kind === 'interior' ? `方向键 / WASD　·　游向橙色入口（深度 ${site.depth} m）`
      : '方向键 / WASD　·　靠近后才可调查遗迹')
}
