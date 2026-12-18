import { base } from './construction.ts'
import { driftPanel, paintDrift } from './drift.ts'
import { equipmentButton } from './equipment.ts'
import { salvage, salvageLedger } from './salvage.ts'
import { catalog, floors, options, size, sounderParts, type Unit, type Kind, type Floor } from '../core/base.ts'
import { refresh, fit, floorProjection, cell, highlight, pickUnit } from '../view/world.ts'
import type { Mode } from '../view/platform.ts'
import { icon, partIcon } from './icons.ts'
export const root = document.querySelector('main')!
export { base }
let mode: Mode = 'iso',
  floor: Floor = 'deck',
  tool: Kind | 'remove' | undefined,
  turn = 0,
  selected: Unit | undefined
let message = ''
export function showBase() {
  document.body.className = mode
  refresh(base, mode, floor)
  panel()
}
const views = { iso: '等距', section: '剖面', floor: '分层' }
function panel() {
  const section = mode === 'section',
    removing = tool === 'remove'
  const reason = selected && !removing ? base.check(selected) : ''
  highlight(selected, !!selected && !removing && !reason)
  root.innerHTML = `
  <header class="base-header"><div class="brand">${icon('logo')}<div>潮汐之后<small>海上工程基地</small></div></div>
  <nav>${Object.entries(views)
    .map(
      ([v, name]) =>
        `<button data-id="${v}" class="${mode === v ? 'on' : ''}">${icon(v)}${name}</button>`,
    )
    .join('')}</nav>
  <div class="actions"><span class="stock">${icon('steel')}钢材 <b>${base.stock.steel}</b></span>
  <button class="primary" data-id="dive">${icon('dive')}下潜探索</button></div></header>
  ${salvageLedger('stock')}
  ${equipmentButton()}
  ${driftPanel()}
  ${section ? '<div class="level">海平面　± 0 m</div>' : `<aside>${(['upper', 'deck', 'lower'] as Floor[]).map((f) => `<button data-id="${f}" class="${mode === 'floor' && floor === f ? 'on' : ''}"><strong>${floors[f].code}</strong>${floors[f].name}</button>`).join('')}</aside>`}
  <footer>${
    section
      ? '<div class="hint">侧面剖视　·　切换至分层视图可建造</div>'
      : `
    <div class="hint" data-sounder-action="${tool === 'sounder' || (removing && selected?.kind === 'sounder') ? 'yes' : 'no'}" data-build-status="${selected && !removing ? reason ? 'invalid' : 'valid' : ''}">${message || hint()}
      ${selected && (removing ? !selected.locked : !reason) ? `<button class="primary" data-id="confirm">${icon('check')}${removing ? '确认拆除' : '确认建造'}</button>` : ''}
      ${tool ? `<button data-id="cancel" aria-label="取消">${icon('close')}</button>` : ''}
    </div>
    <div class="shelf">${options(floor)
      .map(
        (k) =>
          `<button data-id="${k}" class="${tool === k ? 'active' : ''}">${partIcon(k)}<span>${catalog[k].name}<small${k === 'sounder' ? ' class="sounder-cost"' : ''}>${icon('steel')}${catalog[k].cost}${k === 'sounder' ? `<span title="电子元件" aria-label="电子元件 ${sounderParts.electronics}">${icon('chip')}${sounderParts.electronics}</span>` : ''}</small></span></button>`,
      )
      .join('')}
    <i></i><button data-id="rotate" ${!tool || removing ? 'disabled' : ''}>${icon('rotate')}旋转</button>
    <button data-id="remove" class="${removing ? 'active' : ''}">${icon('remove')}拆除</button></div>`
  }
  </footer><button class="help" aria-label="操作说明" data-id="help">${icon('help')}</button>`
  paintDrift(root)
  fit(mode, floor, mode === 'floor' ? constructionArea() : undefined)
}

function constructionArea() {
  const bounds = (selector: string) => root.querySelector(selector)!.getBoundingClientRect()
  const pad = 7
  const top = bounds('.base-header').bottom + pad
  const bottom = bounds('footer').top - pad
  // Keep the full grid off the floor selector, help control and the right
  // status rail. Ignore panels outside the vertical work area.
  const overlaps = (r: DOMRect) => r.top < bottom && r.bottom > top
  const left = Math.max(0, ...['aside', '.equipment-entry'].map(bounds).filter(overlaps).map(r => r.right)) + pad
  const right = Math.min(innerWidth, ...['.drift-status', '[data-ledger=stock]', '.help'].map(bounds)
    .filter(overlaps).map(r => r.left)) - pad
  return { left, right, top, bottom }
}

if (new URLSearchParams(location.search).has('tide-build-probe')) {
  Object.assign(window, { __tideBuildProbe: () => ({
    floor, selected: selected && { ...selected }, units: base.units.map(u => ({ ...u })),
    ...floorProjection(floor),
  }) })
}
function hint() {
  if (mode === 'iso') return '选择下方模块开始建造，或点击左侧楼层'
  const load = `承载 ${base.load(floor)} / ${base.capacity(floor)}`
  if (!tool) return floors[floor].name + '　·　' + load + '　·　点击空格选址'
  if (tool === 'remove')
    return selected
      ? selected.locked
        ? '基础结构不可拆除'
        : `拆除${catalog[selected.kind].name}　返还 ${catalog[selected.kind].cost} 钢材${selected.kind === 'sounder' ? `、${sounderParts.electronics} 电子元件` : ''}`
      : '点击要拆除的建筑底部'
  const [w, h] = size({ kind: tool, turn } as Unit)
  const price = tool === 'sounder'
    ? selected ? '' : `　·　钢材 ${catalog.sounder.cost} / 电子元件 ${sounderParts.electronics}`
    : `　·　${turn * 90}°`
  const initial = tool !== 'sounder' ? '' : base.has('sounder') ? '最多建造 1 台测深仪'
    : base.stock.steel < catalog.sounder.cost ? '钢材不足'
      : salvage.stock('electronics') < sounderParts.electronics ? '电子元件不足' : ''
  return `${catalog[tool].name} ${w}×${h}${price}　·　${selected ? base.check(selected) || '可建造' : initial || '点击空格选址'}　·　${load}`
}
function reset() {
  tool = undefined
  selected = undefined
  turn = 0
  message = ''
}
export function baseAction(id: string) {
  message = ''
  if (id in views || id in floors) {
    reset()
    if (id in floors) {
      floor = id as Floor
      mode = 'floor'
    } else {
      mode = id as Mode
      if (mode !== 'floor') floor = 'deck'
    }
    showBase()
    return
  }
  if (id === 'rotate' && tool && tool !== 'remove') {
    turn = (turn + 1) % 4
    if (selected) selected.turn = turn
  } else if (id === 'cancel') {
    reset()
  } else if (id === 'confirm' && selected) {
    const err = tool === 'remove' ? base.remove(selected) : base.place(selected)
    if (err) {
      message = err
      panel()
      return
    }
    const name = catalog[selected.kind].name
    message = tool === 'remove'
      ? selected.kind === 'sounder' ? `已拆除${name}，返还 ${catalog.sounder.cost} 钢材、${sounderParts.electronics} 电子元件` : '已拆除' + name + '，钢材已返还'
      : '已建造' + name
    selected = undefined
    showBase()
    return
  } else if (id === 'remove' || options(floor).includes(id as Kind)) {
    reset()
    tool = id as typeof tool
    mode = 'floor'
    showBase()
    return
  }
  panel()
}
export function pick(x: number, y: number, hover = false) {
  if (mode === 'section' || (hover && (!tool || selected))) return
  const pos = cell(x, y, floor)
  const hit = tool === 'remove' ? pickUnit(x, y) : undefined
  if (!pos && !hit) {
    if (hover) highlight()
    return
  }
  const target = hit || (pos && base.at(floor, pos.x, pos.z))
  const kind = tool || options(floor)[0]
  const u = kind === 'remove' ? target : { floor, kind, turn, ...pos! }
  if (hover) {
    highlight(u, kind !== 'remove' && !!u && !base.check(u))
    return
  }
  message = ''
  if (!tool && target) {
    message = catalog[target.kind].name + '　·　' + (target.locked ? '固定结构' : '选择拆除工具可回收')
    panel()
    return
  }
  if (!tool) tool = kind
  selected = u
  if (!u) message = '这里没有建筑'
  if (mode === 'iso') {
    mode = 'floor'
    showBase()
  } else panel()
}
