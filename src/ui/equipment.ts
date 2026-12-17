import { Equipment, upgradeCost } from '../core/equipment.ts'
import { salvageItems } from '../core/salvage.ts'
import { icon } from './icons.ts'
import { salvage } from './salvage.ts'

export const equipment = new Equipment()

export function equipmentButton() {
  return `<button class="equipment-entry" data-id="equipment" data-level="${equipment.level}">
  ${icon('dive')}潜水装备 <b>Lv.${equipment.level}</b></button>`
}

export function showEquipment(dialog: HTMLDialogElement, changed: () => void) {
  let upgraded = false
  const render = () => {
    const current = equipment.spec
    const next = equipment.next
    const costs = salvageItems.flatMap(({ id, name }) => {
      const needed = id === 'metal-parts' || id === 'electronics' ? upgradeCost[id] : undefined
      if (!needed) return []
      const count = salvage.stock(id)
      return [{ id, name, count, needed }]
    })
    const affordable = costs.every(({ count, needed }) => count >= needed)
    dialog.innerHTML = `<div class="equipment-card" data-level="${equipment.level}">
     <h3 id="dialog-title">潜水装备</h3>
     <div class="gear-specs">
      <section><strong>Lv.${equipment.level} ${current.name}</strong><span>安全深度 ${current.safeDepth} m</span><span>氧气容量 ${current.oxygenCapacity}</span></section>
      ${next ? `<section><strong>Lv.2 ${next.name}</strong><span>安全深度 ${next.safeDepth} m</span><span>氧气容量 ${next.oxygenCapacity}</span></section>` : ''}
     </div>
     ${next ? `<p class="gear-materials">升级材料（库存 / 所需）</p>
      <ul>${costs.map(({ id, name, count, needed }) =>
      `<li data-material="${id}" data-count="${count}" data-required="${needed}">${name} <b>${count} / ${needed}</b></li>`).join('')}</ul>` :
      `<p>${upgraded ? '升级完成。' : ''}本次试作已到最高可升级等级。</p>`}
     <form method="dialog"><button type="submit" value="close" autofocus>关闭</button>
     ${next ? `<button type="button" class="primary" data-id="upgrade-equipment" ${affordable ? '' : 'disabled'}>${affordable ? '升至 Lv.2' : '材料不足'}</button>` : ''}
     </form></div>`
    dialog.querySelector<HTMLButtonElement>('[data-id=upgrade-equipment]')?.addEventListener('click', () => {
      if (!equipment.upgrade(salvage)) return
      upgraded = true
      changed()
      render()
      dialog.querySelector<HTMLButtonElement>('[value=close]')?.focus()
    })
  }
  dialog.returnValue = ''
  render()
  dialog.showModal()
}
