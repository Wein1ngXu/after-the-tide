import { gate, maxDepth, rooms, doors, type Dive, type Interior } from '../core/explore.ts'
import { icon } from './icons.ts'
import { root } from './base.ts'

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
// 五间房以门为交互点，未揭示房间不输出名称和内容。
const layouts = [
  [0, 0, 1, 2],
  [1, 0, 1, 1],
  [1, 1, 1, 1],
  [2, 0, 1, 1],
  [2, 1, 1, 1],
]
const doorPos = [
  [1, 0.5],
  [1, 1.5],
  [2, 0.5],
  [2, 1.5],
]
export function inside(r: Interior) {
  document.body.className = 'inside'
  root.innerHTML = `<header><div class="brand">${icon('logo')}<div>沿海泵站<small>建筑内部</small></div></div>
 <div class="stock">已探索　${r.visited.size} / ${rooms.length}</div></header>
 <div class="plan">${layouts.map(([x, y, w, h], i) => `<div class="room ${r.visited.has(i) ? 'lit' : ''} ${i === r.current ? 'here' : ''}" style="grid-area:${y + 1}/${x + 1}/span ${h}/span ${w}">${r.visited.has(i) ? rooms[i] : '?'}${i === r.current ? '<i></i>' : ''}${i === 0 ? '<small>海侧入口</small>' : ''}</div>`).join('')}
 ${doors
   .map(([a, b], i) => {
     if (!r.visited.has(a) && !r.visited.has(b)) return ''
     const to = r.neighbor(i),
       [x, y] = doorPos[i]
     return `<button data-id="door${i}" class="door ${r.opened.has(i) ? 'open' : ''}" style="left:${(x / 3) * 100}%;top:${(y / 2) * 100}%" ${to === undefined ? 'disabled' : ''}>${r.opened.has(i) ? icon(to === a ? 'back' : 'arrow') : '开门'}</button>`
   })
   .join('')}</div>
 <footer><div class="hint">当前位置　${rooms[r.current]}　·　点击相邻房门通行${r.exit ? `<button class="primary" data-id="exit">${icon('back')}离开建筑</button>` : '，从入口大厅离开'}</div></footer>`
}
