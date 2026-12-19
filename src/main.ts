import { offerSalvage, salvage, settleReturn } from './ui/salvage.ts'
import type { ReturnKind } from './core/salvage.ts'
import { equipment, showEquipment } from './ui/equipment.ts'
import { showReturn } from './ui/return.ts'
import { paintDialogOxygen } from './ui/dive-hud.ts'
import { eligibleSalvage } from './ui/salvage-art.ts'
import { canvas, resize, drawBase } from './view/world.ts'
import { root, showBase, baseAction, pick } from './ui/base.ts'
import { Dive, Interior, stairs } from './core/explore.ts'
import { createCity } from './view/city.ts'
import { inside, poseDiver, underwater, updateDive, updatePeek } from './ui/explore.ts'
import { Expedition } from './core/expedition.ts'
import type { RegionId } from './core/regions.ts'
import { drift, paintDrift } from './ui/drift.ts'
import { stairPath } from './ui/sideview-layout.ts'

type Scene = 'base' | 'city' | 'inside'
let scene: Scene = 'base',
  city: ReturnType<typeof createCity> | undefined
const cities = new Map<RegionId, ReturnType<typeof createCity>>()
const expedition = new Expedition()
let dive = new Dive()
let last: number | undefined
let frozen = false
let pageInactive = false
const paused = () => document.hidden || frozen || pageInactive
let rooms = new Interior()
const pressed = new Set<string>(),
  touches = new Map<number, string>()
let peekInput: { pointer: number } | { key: string } | undefined
function endPeek(immediate = false) {
  if (!peekInput && !immediate) return
  peekInput = undefined
  rooms.clearPeek()
  updatePeek(rooms, immediate)
}
function startPeek(door: number, input: NonNullable<typeof peekInput>) {
  if (scene !== 'inside' || peekInput || !rooms.peek(door)) return false
  peekInput = input
  updatePeek(rooms)
  return true
}
function moveStairs(keyboard: boolean) {
  const before = rooms.visited.size
  if (!rooms.beginStairs()) return
  endPeek()
  const moving = rooms.motion!
  inside(rooms)
  if (keyboard) root.querySelector<HTMLElement>('.elevation')?.setAttribute('aria-busy', 'true')
  const path = moving.from === stairs[0] ? [...stairPath] : [...stairPath].reverse()
  const distances = path.slice(1).map(([x,y],i) => Math.hypot(x-path[i][0],y-path[i][1]))
  const length = distances.reduce((a,b) => a+b, 0)
  const started = performance.now()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  function frame(now: number) {
    if (rooms.motion !== moving || scene !== 'inside') return
    const t = reduced ? 1 : Math.min(1, (now-started)/960)
    if (t >= 1) {
      rooms.finishStairs()
      inside(rooms, rooms.visited.size > before ? rooms.current : undefined)
      if (keyboard) root.querySelector<HTMLButtonElement>('[data-id=stairs]')?.focus({preventScroll:true})
      return
    }
    let left = length * t
    let i = 0
    while (left > distances[i] && i < distances.length - 1) left -= distances[i++]
    const [x,y] = path[i]
    const mix = left / distances[i]
    poseDiver(x + (path[i+1][0]-x)*mix, y + (path[i+1][1]-y)*mix)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
const dialog = document.querySelector('dialog')!
dialog.setAttribute('aria-labelledby', 'dialog-title')
function clearInput(redraw = true) {
  peekInput = undefined
  rooms.clearPeek()
  if (redraw) updatePeek(rooms, true)
  pressed.clear()
  touches.clear()
}
function openScene(next: Scene) {
  if (scene !== next) last = undefined
  scene = next
  if (scene !== 'city') {
    delete document.body.dataset.risk
    delete document.body.dataset.region
  }
  // Input is already cleared; don't touch the outgoing DOM just before replacing it.
  clearInput(false)
  if (scene === 'base') showBase()
  if (scene === 'city') {
    city = cities.get(dive.region.id)
    if (!city) {
      city = createCity(dive.region)
      cities.set(dive.region.id, city)
    }
    city.layout(dive)
    underwater(dive)
    city.draw(dive, performance.now() / 1000)
  }
  if (scene === 'inside') inside(rooms)
}
function returnToBase(kind: ReturnKind) {
  if (scene !== 'city') return
  const receipt = settleReturn(kind)
  if (!receipt) return
  if (dialog.open) {
    dialog.returnValue = ''
    dialog.close()
  }
  drift.endDive()
  openScene('base')
  showReturn(dialog, receipt)
}
function explain(title: string, body: string) {
  dialog.innerHTML = `<h3 id="dialog-title">${title}</h3><p>${body}</p>${scene === 'city' ? '<p class="dialog-oxygen" role="status" hidden></p>' : ''}<form method="dialog"><button class="primary">知道了</button></form>`
  dialog.showModal()
}
function act(id: string, keyboard = false, point?: string) {
  if (paused() || dialog.open) return
  if (scene === 'base') {
    if (id === 'help')
      return explain(
        '操作说明',
        '选择楼层和建筑，点击格子预览。绿色可建，红色表示冲突。按 R 旋转，确认后扣除钢材。用拆除工具点选建筑底部并确认。Esc 取消。<br><br>下潜后用 WASD、方向键或屏幕按钮游向泵站。靠近后按 E 进入。浮至海面恢复氧气。室内通过相邻房门移动；按住 Q 或窥探按钮查看门后，松开复原。楼梯可上下两层，返回一楼大厅即可离开。点场景物品或底部「查看物品」确认拾取，主动返航全部入库；耗氧救援可能遗失物资，重访救援提示所标航段的原拾取点可找回。在基地可升级潜水装备。主甲板可建测深仪，建成后只显示基地正下方海床深度，拆除返还电子元件。页面切到后台会暂停潜水，回来后需重新按下移动键。基地顺着环流依次经过 A、B 两段；潜水时锁定海域，返航后继续漂流。',
      )
    if (id === 'equipment') return showEquipment(dialog, showBase)
    if (id === 'dive') {
      if (!salvage.beginDive(drift.region.id)) return
      dive = new Dive(equipment.level, drift.beginDive())
      openScene('city')
    } else baseAction(id)
  } else if (scene === 'city') {
    if (id === 'enter' && dive.near && dive.site) {
      const interior = expedition.interior(dive.region, dive.site)
      if (!interior) return
      expedition.discover(dive.region, dive.site)
      rooms = interior
      openScene('inside')
      if (keyboard) root.querySelector<HTMLButtonElement>('.hatch:enabled')?.focus()
    }
    if (id === 'inspect-cache' && dive.near && dive.site?.kind === 'cache') {
      clearInput(false)
      const trip = dive
      const site = dive.site
      expedition.discover(dive.region, site)
      const item = salvage.atSite(site.id)[0]
      if (!item) {
        explain(site.title ?? '沉没配电柜', '已搜空。成功入库的资源不会刷新。')
        paintDialogOxygen(dialog, dive)
        return
      }
      offerSalvage(dialog, site.id, item.id, () => {
        underwater(dive)
      }, () => !paused() && scene === 'city' && dive === trip && dive.near && dive.site?.id === site.id && dive.oxygen > 0, item.point)
      paintDialogOxygen(dialog, dive)
      return
    }
    if (id === 'base') returnToBase('safe')
  } else {
    if (id === 'exit' && rooms.exit) {
      openScene('city')
      if (keyboard) root.querySelector<HTMLButtonElement>('[data-id=enter]:enabled')?.focus()
    }
    const shortcut = id === 'inspect-salvage' ? eligibleSalvage(rooms) : undefined
    const lootId = shortcut?.id ?? (id.startsWith('loot-') ? id.slice(5) : undefined)
    if (lootId) {
      offerSalvage(dialog, rooms, lootId, () => {
        inside(rooms)
        root.querySelector<HTMLButtonElement>('.hatch:enabled')?.focus({ preventScroll: true })
      }, undefined, shortcut?.point ?? point)
      return
    }
    if (id === 'stairs') return moveStairs(keyboard)
    if (id.startsWith('door')) {
      const before = rooms.visited.size
      if (rooms.cross(Number(id.slice(4)))) {
        endPeek()
        inside(rooms, rooms.visited.size > before ? rooms.current : undefined)
      }
    }
  }
}
root.onclick = (e) => {
  const button = (e.target as Element).closest('button')
  if (button?.dataset.id) act(button.dataset.id, e.detail === 0, button.dataset.point)
}
canvas.onclick = (e) => {
  if (scene === 'base') pick(e.clientX, e.clientY)
}
canvas.onpointermove = (e) => {
  if (scene === 'base' && e.pointerType === 'mouse') pick(e.clientX, e.clientY, true)
}
root.onpointerdown = (e) => {
  if (paused() || dialog.open) return
  const button = (e.target as Element).closest('button')
  if (button?.dataset.peek !== undefined && e.button === 0 && startPeek(Number(button.dataset.peek), {pointer:e.pointerId})) {
    button.setPointerCapture(e.pointerId)
    e.preventDefault()
    return
  }
  if (button?.dataset.dir) {
    button.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, button.dataset.dir)
  }
}
function releasePointer(e: PointerEvent, cancelled = false) {
  touches.delete(e.pointerId)
  if (peekInput && 'pointer' in peekInput && peekInput.pointer === e.pointerId) endPeek(cancelled)
}
window.onpointerup = (e) => releasePointer(e)
window.onpointercancel = (e) => releasePointer(e, true)
root.onlostpointercapture = (e) => {
  if (peekInput && 'pointer' in peekInput && peekInput.pointer === e.pointerId) endPeek(true)
}
root.addEventListener('focusout', () => {
  if (peekInput && 'key' in peekInput) endPeek(true)
})
// Lifecycle changes are not elapsed play time. Rebase both going away and
// coming back, even if Chromium delivered no animation frames in between.
function resetAfterLifecycleChange() {
  last = undefined
  clearInput()
}
document.addEventListener('visibilitychange', resetAfterLifecycleChange)
document.addEventListener('freeze', () => {
  frozen = true
  resetAfterLifecycleChange()
})
document.addEventListener('resume', () => {
  frozen = false
  resetAfterLifecycleChange()
})
window.addEventListener('pagehide', () => {
  pageInactive = true
  resetAfterLifecycleChange()
})
window.addEventListener('pageshow', () => {
  pageInactive = false
  frozen = false
  resetAfterLifecycleChange()
})
window.onblur = () => clearInput()
const dirs: Record<string, string> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
}
function peekShortcut(button?: HTMLButtonElement) {
  const focusedPort = button?.dataset.peek ?? button?.dataset.id?.match(/^door(\d+)$/)?.[1]
  if (focusedPort !== undefined && rooms.canPeek(Number(focusedPort))) return focusedPort

  const leftPort = root.querySelector<SVGGElement>('.peek-ray[data-direction="left"]')?.dataset.port
  if (leftPort !== undefined && rooms.canPeek(Number(leftPort))) return leftPort
  return root.querySelector<HTMLButtonElement>('button[data-peek]:enabled')?.dataset.peek
}
window.onkeydown = (e) => {
  if (paused()) return
  if (dialog.open) {
    if (e.repeat && ['Space', 'Enter', 'NumpadEnter'].includes(e.code)) e.preventDefault()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (scene === 'city' && dirs[e.code]) {
    if (!e.repeat) pressed.add(e.code)
    e.preventDefault()
  }
  const focused = e.target instanceof HTMLButtonElement && root.contains(e.target)
    ? e.target : undefined
  const peekButton = focused?.dataset.peek
  const activation = ['Space', 'Enter', 'NumpadEnter'].includes(e.code)
  if (scene === 'inside' && (e.code === 'KeyQ' || (activation && peekButton !== undefined))) {
    const peek = e.code === 'KeyQ' ? peekShortcut(focused) : peekButton
    if (peek !== undefined) {
      e.preventDefault()
      if (!e.repeat) startPeek(Number(peek), {key:e.code})
      return
    }
  }
  // Intercept keyboard button activation before native repeat can cross a
  // freshly rendered hatch (or toggle between the station and the city).
  if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') && (scene === 'inside' || scene === 'city')) {
    const button = e.target
    if (button instanceof HTMLButtonElement && root.contains(button) && !button.disabled) {
      const id = button.dataset.id
      if (id && (scene === 'inside' || id === 'enter' || id === 'inspect-cache')) {
        e.preventDefault()
        if (!e.repeat) act(id, true, button.dataset.point)
        return
      }
    }
  }
  if (e.repeat) return
  if (e.code === 'KeyE' && scene === 'city') act(dive.site?.kind === 'cache' ? 'inspect-cache' : 'enter', true)
  if (scene === 'base') {
    if (e.code === 'KeyR') act('rotate')
    if (e.code === 'Escape') act('cancel')
  }
}
window.onkeyup = (e) => {
  pressed.delete(e.code)
  if (peekInput && 'key' in peekInput && peekInput.key === e.code) endPeek()
}
window.onresize = () => {
  resize()
  openScene(scene)
  // Do not leave an old rendered frame under the newly fitted picking camera.
  if (scene === 'base') drawBase(performance.now() / 1000, drift.position)
}
function loop(t: number) {
  requestAnimationFrame(loop)
  if (paused()) return
  last ??= t
  if (t - last < 1000 / 45) return
  const dt = (t - last) / 1000
  last = t
  if (scene === 'base') {
    drift.advance(dt)
    paintDrift(root)
    drawBase(t / 1000, drift.position)
  }
  if (scene !== 'city') return
  const input = dialog.open ? new Set<string>() : new Set([...Array.from(pressed, (k) => dirs[k]), ...touches.values()])
  const dx = Number(input.has('right')) - Number(input.has('left'))
  const dy = Number(input.has('down')) - Number(input.has('up'))
  if (dive.step(dt, dx, dy)) return returnToBase('oxygen')
  city!.draw(dive, t / 1000)
  updateDive(dive)
  if (dialog.open) paintDialogOxygen(dialog, dive)
}
resize()
openScene('base')
requestAnimationFrame(loop)
