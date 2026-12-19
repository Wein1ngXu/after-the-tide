import { Equipment } from '../core/equipment.ts'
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
    // Stop at a receipt. Even if the player can afford consecutive tiers,
    // the next purchase requires reopening the equipment dialog.
    const next = upgraded ? undefined : equipment.next
    const costs = salvageItems.flatMap(({ id, name }) => {
      const needed = next?.cost[id]
      if (!needed) return []
      const count = salvage.stock(id)
      return [{ id, name, count, needed, missing: Math.max(0, needed - count) }]
    })
    const affordable = costs.every(({ missing }) => !missing)
    dialog.innerHTML = `<div class="equipment-card" data-level="${equipment.level}">
     <h3 id="dialog-title">潜水装备</h3>
     <div class="gear-specs">
      <section><strong>Lv.${equipment.level} ${current.name}</strong><span>安全深度 ${current.safeDepth} m</span><span>氧气容量 ${current.oxygenCapacity}</span></section>
      ${next ? `<section><strong>Lv.${next.level} ${next.spec.name}</strong><span>安全深度 ${next.spec.safeDepth} m</span><span>氧气容量 ${next.spec.oxygenCapacity}</span></section>` : ''}
     </div>
     ${next ? `<p class="gear-materials">升级材料（已入库 / 所需）</p>
      <ul>${costs.map(({ id, name, count, needed, missing }) =>
      `<li data-material="${id}" data-count="${count}" data-required="${needed}" data-missing="${missing}">${name} <b>${count} / ${needed}</b>${missing ? ` <span class="gear-missing">缺 ${missing}</span>` : ''}</li>`).join('')}</ul>` : ''}
     ${upgraded ? `<p role="status">已升级至 Lv.${equipment.level}。</p>` : ''}
     ${equipment.level === 3 ? '<p>本次试作已到最高可升级等级。</p>' : ''}
     <form method="dialog"><button type="submit" value="close" autofocus>${next ? '取消' : '关闭'}</button>
     ${next ? `<button type="button" class="primary" data-id="upgrade-equipment" ${affordable ? '' : 'disabled'}>${affordable ? `确认升至 Lv.${next.level}` : '材料不足'}</button>` : ''}
     </form></div>`
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-id=upgrade-equipment]')
    confirm?.addEventListener('click', () => {
      if (!dialog.contains(confirm) || !next || !dialog.open || upgraded ||
          !equipment.upgrade(next.level, salvage)) return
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
