import { salvageItems, type ReturnReceipt, type SalvageAmounts } from '../core/salvage.ts'

import { regions } from '../core/regions.ts'

const list = (items: SalvageAmounts) =>
  salvageItems.map(({ id, name }) => items[id]
    ? `<li data-unit="${id}" data-count="${items[id]}">${name} <b>×${items[id]}</b></li>`
    : '').join('') || '<li>无</li>'

export function showReturn(dialog: HTMLDialogElement, receipt: ReturnReceipt) {
  if (receipt.kind === 'safe' && !Object.keys(receipt.kept).length) return
  const rescue = receipt.kind === 'oxygen'
  const hasLoss = rescue && Object.keys(receipt.lost).length > 0
  dialog.returnValue = ''
  dialog.innerHTML = `<div class="return-receipt" data-return="${receipt.kind}">
  <h3 id="dialog-title">${rescue ? '紧急救援 · 氧气耗尽' : '安全返航'}</h3>
  <p>${rescue ? '已救援返回基地。' : '本次携带物资已全部入库。'}</p>
  ${hasLoss ? `<p data-recovery>重访航段${regions[receipt.region].leg}的原拾取点可找回遗失物资。</p>` : ''}
  <div class="return-items">
    <section data-receipt="kept"><strong>成功入库</strong><ul>${list(receipt.kept)}</ul></section>
    ${rescue ? `<section data-receipt="lost"><strong>途中遗失</strong><ul>${list(receipt.lost)}</ul></section>` : ''}
  </div>
  <form method="dialog"><button type="submit" value="close" class="primary">知道了</button></form></div>`
  dialog.showModal()
}
