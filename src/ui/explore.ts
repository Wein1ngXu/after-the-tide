import { gate, maxDepth, rooms, type Dive, type Interior } from '../core/explore.ts'
import { icon } from './icons.ts'
import { root } from './base.ts'
import { sideview } from './sideview.ts'

export function underwater(d: Dive) {
  document.body.className = 'city'
  root.innerHTML = `<div class="water"></div>
 <header><div class="brand">${icon('logo')}<div>沉没城区<small>沿海工业区</small></div></div>
 <button class="stock" data-id="base">${icon('back')}返回基地</button></header>
 <div class="hud"><div>深度　<b id="meters"></b> m　<span id="zone"></span></div>
 <div>氧气　<b id="oxygen"></b> % <progress max="100"></progress></div></div>
 <div class="scale">${[0, 8, 19, maxDepth].map((n) => `<span style="top:${((n + 6) / 36) * 100}%">— ${n} m</span>`).join('')}</div>
 <div class="marker"><button data-id="enter"></button><i></i></div>
 <div class="pad">${['up', 'left', 'down', 'right'].map((dir, i) => `<button data-dir="${dir}" aria-label="${['上浮', '向左', '下潜', '向右'][i]}">${icon('arrow')}</button>`).join('')}</div>
 <footer><div class="hint" id="guide"></div></footer>`
  updateDive(d)
}
function label(selector: string, value: string) {
  const el = root.querySelector(selector)!
  if (el.textContent !== value) el.textContent = value
}
export function updateDive(d: Dive) {
  label('#meters', d.depth.toFixed(1))
  label('#oxygen', String(Math.ceil(d.oxygen)))
  label('#zone', d.zone)
  root.querySelector('progress')!.value = d.oxygen
  const button = root.querySelector<HTMLButtonElement>('[data-id=enter]')!
  button.disabled = !d.near
  label('[data-id=enter]', d.near ? '进入泵站  ·  E' : `泵站入口  ·  ${d.distance.toFixed(1)} m`)
  label(
    '#guide',
    d.depth >= maxDepth
      ? '已达潜深极限，向上浮潜'
      : d.depth <= 0.2
        ? '海面补氧中'
        : d.near
          ? '点击入口或按 E 进入'
          : d.oxygen < 25
            ? '氧气不足，向上浮至海面补氧'
            : `方向键 / WASD　·　游向橙色入口（深度 ${gate.depth} m）`,
  )
}
export function inside(r: Interior) {
  // Keep the focused room control when rebuilding the scene (door traversal or resize).
  const focused = document.activeElement
  const focusedId =
    focused instanceof HTMLButtonElement && root.contains(focused) ? focused.dataset.id : undefined
  document.body.className = 'inside'
  root.innerHTML = `<header><div class="brand">${icon('logo')}<div>沿海泵站<small>建筑横剖面</small></div></div>
 <div class="stock">已探索　${r.visited.size} / ${rooms.length}</div></header>
 <div class="interior-stage">${sideview(r)}</div>
 <footer><div class="hint"><span role="status">当前位置　<strong>${rooms[r.current]}</strong></span>${r.exit ? `<button class="primary" data-id="exit">${icon('back')}离开建筑</button>` : '<span class="interior-help">点击相邻房门 · 从大厅离开</span>'}</div></footer>`
  if (focusedId) {
    const replacement = root.querySelector<HTMLButtonElement>(
      `button[data-id="${CSS.escape(focusedId)}"]:enabled`,
    )
    replacement?.focus({ preventScroll: true })
  }
}
