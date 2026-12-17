import { canvas, resize, drawBase } from './view/world.ts'
import { root, showBase, baseAction, pick } from './ui/base.ts'
import { Dive, Interior } from './core/explore.ts'
import { createCity } from './view/city.ts'
import { inside, underwater, updateDive } from './ui/explore.ts'

type Scene = 'base' | 'city' | 'inside'
let scene: Scene = 'base',
  city: ReturnType<typeof createCity> | undefined
let dive = new Dive()
const rooms = new Interior()
const pressed = new Set<string>(),
  touches = new Map<number, string>()
const dialog = document.querySelector('dialog')!
function clearInput() {
  pressed.clear()
  touches.clear()
}
function openScene(next: Scene) {
  scene = next
  clearInput()
  if (scene === 'base') showBase()
  if (scene === 'city') {
    city ??= createCity()
    city.layout()
    underwater(dive)
  }
  if (scene === 'inside') inside(rooms)
}
function explain(title: string, body: string) {
  dialog.innerHTML = `<h3>${title}</h3><p>${body}</p><form method="dialog"><button class="primary">知道了</button></form>`
  dialog.showModal()
}
function act(id: string, keyboard = false) {
  if (scene === 'base') {
    if (id === 'help')
      return explain(
        '操作说明',
        '选择楼层和建筑，点击格子预览。绿色可建，红色表示冲突。按 R 旋转，确认后扣除钢材。用拆除工具点选建筑底部并确认。Esc 取消。<br><br>下潜后用 WASD、方向键或屏幕按钮游向泵站。靠近后按 E 进入。浮至海面恢复氧气。室内通过房门移动，返回大厅即可离开。',
      )
    if (id === 'dive') {
      dive = new Dive()
      openScene('city')
    } else baseAction(id)
  } else if (scene === 'city') {
    if (id === 'enter' && dive.near) {
      openScene('inside')
      if (keyboard) root.querySelector<HTMLButtonElement>('.hatch:enabled')?.focus()
    }
    if (id === 'base') openScene('base')
  } else {
    if (id === 'exit' && rooms.exit) {
      openScene('city')
      if (keyboard) root.querySelector<HTMLButtonElement>('[data-id=enter]:enabled')?.focus()
    }
    if (id.startsWith('door') && rooms.cross(Number(id.slice(4)))) inside(rooms)
  }
}
root.onclick = (e) => {
  const id = (e.target as Element).closest('button')?.dataset.id
  if (id) act(id, e.detail === 0)
}
canvas.onclick = (e) => {
  if (scene === 'base') pick(e.clientX, e.clientY)
}
canvas.onpointermove = (e) => {
  if (scene === 'base' && e.pointerType === 'mouse') pick(e.clientX, e.clientY, true)
}
root.onpointerdown = (e) => {
  const button = (e.target as Element).closest('button')
  if (button?.dataset.dir) {
    button.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, button.dataset.dir)
  }
}
window.onpointerup = window.onpointercancel = (e) => touches.delete(e.pointerId)
window.onblur = clearInput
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
window.onkeydown = (e) => {
  if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return
  if (scene === 'city' && dirs[e.code]) {
    pressed.add(e.code)
    e.preventDefault()
  }
  // Intercept keyboard button activation before native repeat can cross a
  // freshly rendered hatch (or toggle between the station and the city).
  if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') && (scene === 'inside' || scene === 'city')) {
    const button = e.target
    if (button instanceof HTMLButtonElement && root.contains(button) && !button.disabled) {
      const id = button.dataset.id
      if (id && (scene === 'inside' || id === 'enter')) {
        e.preventDefault()
        if (!e.repeat) act(id, true)
        return
      }
    }
  }
  if (e.repeat) return
  if (e.code === 'KeyE' && scene === 'city') act('enter', true)
  if (scene === 'base') {
    if (e.code === 'KeyR') act('rotate')
    if (e.code === 'Escape') act('cancel')
  }
}
window.onkeyup = (e) => pressed.delete(e.code)
window.onresize = () => {
  resize()
  openScene(scene)
}
let last = 0
function loop(t: number) {
  requestAnimationFrame(loop)
  if (t - last < 1000 / 45) return
  const dt = Math.min((t - last) / 1000, 0.1)
  last = t
  if (scene === 'base') drawBase(t / 1000)
  if (scene !== 'city') return
  const input = new Set([...Array.from(pressed, (k) => dirs[k]), ...touches.values()])
  const dx = Number(input.has('right')) - Number(input.has('left'))
  const dy = Number(input.has('down')) - Number(input.has('up'))
  if (dive.step(dt, dx, dy)) {
    openScene('base')
    return explain('氧气耗尽', '已返回平台。本次灰模保留已探索的房间。')
  }
  city!.draw(dive, t / 1000)
  updateDive(dive)
}
resize()
openScene('base')
requestAnimationFrame(loop)
