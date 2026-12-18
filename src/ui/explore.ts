import { diveHUD, paintDiveHUD } from './dive-hud.ts'
import { salvageLedger } from './salvage.ts'
import { eligibleSalvage } from './salvage-art.ts'
import { floorOf, peekableDoors, rooms, stairs, type Dive, type Interior } from '../core/explore.ts'
import { icon } from './icons.ts'
import { root } from './base.ts'
import { dock, peekDirection, peekPose, sideview } from './sideview.ts'

export function underwater(d: Dive) {
  document.body.className = 'city'
  document.body.dataset.region = d.region.id
  root.innerHTML = `<div class="water"></div>
 <header class="dive-header"><div class="brand">${icon('logo')}<div>${d.region.title}<small>航段 ${d.region.leg} · 本次海域锁定</small></div></div>
 ${salvageLedger('carried')}
 <button class="stock" data-id="base">${icon('back')}返回基地</button></header>
 ${diveHUD(d)}
 <div class="marker" data-site-kind="${d.site?.kind ?? ''}"><button data-id="${d.site?.kind === 'interior' ? 'enter' : 'inspect-cache'}"></button><i></i></div>
 <div class="pad">${['up', 'left', 'down', 'right'].map((dir, i) => `<button data-dir="${dir}" aria-label="${['上浮', '向左', '下潜', '向右'][i]}">${icon('arrow')}</button>`).join('')}</div>
 <footer><div class="hint" id="guide"></div></footer>`
  updateDive(d)
}
export function updateDive(d: Dive) {
  paintDiveHUD(root, d)
}
export function poseDiver(x: number, feet: number, facing: 'left' | 'right' = 'right') {
  const diver = root.querySelector<SVGGElement>('.room-diver')
  if (!diver) return
  diver.dataset.facing = facing
  const mirror = facing === 'left' ? ' scale(-1 1)' : ''
  diver.setAttribute('transform', `translate(${x} ${feet})${mirror}`)
}
export function updatePeek(r: Interior, immediate = false) {
  const elevation = root.querySelector<HTMLElement>('.elevation')
  if (!elevation) return
  const active = r.peeking
  let facing: 'left' | 'right' = 'right'
  if (active !== undefined || immediate) {
    // A ray may still be fading after release. Retire every other port before
    // enabling a new one so their opacity transitions can never overlap.
    elevation.querySelectorAll<SVGGElement>('.peek-ray').forEach((ray) => {
      const selected = !immediate && active !== undefined && Number(ray.dataset.port) === active
      ray.toggleAttribute('data-peek-muted', !selected)
      if (selected && ray.dataset.direction === 'left') facing = 'left'
    })
  }
  if (active === undefined) delete elevation.dataset.peek
  else elevation.dataset.peek = String(active)
  root.querySelectorAll<HTMLButtonElement>('button[data-peek]').forEach((button) => {
    button.setAttribute('aria-pressed', String(active === Number(button.dataset.peek)))
  })
  root.querySelectorAll<HTMLButtonElement>('.salvage-pickup, .salvage-shortcut').forEach((button) => {
    button.disabled = active !== undefined
  })
  const [x, y] = active === undefined ? dock(r.current) : peekPose(active, r.current)
  if (!r.motion) poseDiver(x, y, facing)
}
export function inside(r: Interior, reveal?: number) {
  // Keep the focused room control when rebuilding the scene (door traversal or resize).
  const focused = document.activeElement
  const focusedId =
    focused instanceof HTMLButtonElement && root.contains(focused) ? focused.dataset.id : undefined
  const focusedPeek = focused instanceof HTMLButtonElement && root.contains(focused)
    ? focused.dataset.peek : undefined
  const peeks = [...peekableDoors].filter((id) => r.canPeek(id))
  const peekControls = peeks.map((id, i) => {
    const direction = peekDirection(id, r.current) === 'right' ? '右' : '左'
    return `<button type="button" class="peek-control" data-peek="${id}" aria-pressed="false"
      aria-label="按住窥探${direction}侧门缝${i===0?'（Q）':''}">按住看${direction}门${i===0?' <kbd>Q</kbd>':''}</button>`
  }).join('')
  const loot = eligibleSalvage(r) ? '<button type="button" class="salvage-shortcut" data-id="inspect-salvage">查看物品</button>' : ''
  const stairControl = r.motion ? '<span class="stair-status">楼梯通行中</span>'
    : r.current === stairs[0] || r.current === stairs[1]
      ? `<button type="button" class="stair-control" data-id="stairs">${r.current === stairs[0] ? '↑ 前往二楼' : '↓ 返回一楼'}</button>`
      : ''
  document.body.className = 'inside'
  root.innerHTML = `<header><div class="brand">${icon('logo')}<div>沿海泵站<small>${floorOf(r.current)}F · 建筑横剖面</small></div></div>
 ${salvageLedger('carried')}<div class="stock">已探索　${r.visited.size} / ${rooms.length}</div></header>
 <div class="interior-stage">${sideview(r, reveal)}</div>
 <footer><div class="hint"><span role="status"><strong>${rooms[r.current]}</strong></span>${peekControls}${loot}${stairControl}${r.exit ? `<button class="primary" data-id="exit">${icon('back')}离开建筑</button>` : ''}</div></footer>`
  if (focusedId || focusedPeek !== undefined) {
    const replacement = root.querySelector<HTMLButtonElement>(
      focusedId ? `button[data-id="${CSS.escape(focusedId)}"]:enabled` : `button[data-peek="${CSS.escape(focusedPeek!)}"]:enabled`,
    )
    replacement?.focus({ preventScroll: true })
  }
  updatePeek(r)
}
