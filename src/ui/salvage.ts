import type { Interior } from '../core/explore.ts'
import { Salvage, salvageItems, type ReturnKind, type ReturnReceipt } from '../core/salvage.ts'

// A single session owns both the diver's load and the deposited resources.
export const salvage = new Salvage()
let lastReturn: ReturnReceipt | undefined

export function settleReturn(kind: ReturnKind) {
  const receipt = salvage.settle(kind)
  if (receipt) lastReturn = receipt
  return receipt
}

export function salvageLedger(ledger: 'carried' | 'stock') {
  const label = ledger === 'carried' ? '本次携带' : '回收库存'
  const units = salvageItems.map(({ id, name }) => {
    const count = salvage[ledger](id)
    return count ? `<span data-unit="${id}" data-count="${count}">${name} <b>×${count}</b></span>` : ''
  }).join('')
  const notice = ledger === 'stock' && lastReturn
    ? `<span class="salvage-return" data-return="${lastReturn.kind}">${lastReturn.kind === 'safe'
      ? Object.keys(lastReturn.kept).length ? '安全返航' : '安全返航 · 空手'
      : '耗氧自动返航'}</span>`
    : ''
  return `<section class="salvage-ledger" data-ledger="${ledger}" aria-label="${label}"><strong>${label}</strong>${units || '<span class="empty-ledger">空</span>'}${notice}</section>`
}

export function offerSalvage(dialog: HTMLDialogElement, location: Interior | string, id: string, taken: () => void, stillReachable = () => true) {
  const item = salvage.inspect(id, location)
  if (!item || dialog.open) return
  dialog.returnValue = ''
  dialog.innerHTML = `<h3 id="dialog-title">${item.name} <span>×${item.quantity}</span></h3>
  <p>${item.description}。返航后计入基地回收库存。</p>
  <form method="dialog"><button type="submit" value="cancel" autofocus>取消</button>
  <button type="submit" value="take" class="primary">拾取</button></form>`
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'take' && stillReachable() && salvage.collect(item.id, location)) taken()
  }, { once: true })
  dialog.showModal()
}
