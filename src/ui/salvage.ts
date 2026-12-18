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

export function offerSalvage(dialog: HTMLDialogElement, location: Interior | string, id: string, taken: () => void, stillReachable = () => true, point?: string) {
  const item = salvage.inspect(id, location, point)
  if (!item || dialog.open) return
  dialog.returnValue = ''
  dialog.innerHTML = `<h3 id="dialog-title">${item.name} <span>×${item.quantity}</span></h3>
  <p>${item.description}。返航后计入基地回收库存。</p>
  <p class="dialog-oxygen" role="status" hidden></p>
  <p class="salvage-feedback" role="alert" hidden></p>
  <form method="dialog"><button type="submit" value="cancel" autofocus>取消</button>
  <button type="submit" value="take" class="primary">拾取</button></form>`
  // Commit from this form only. Closing or replacing the dialog during rescue
  // must not run a stale confirmation against the next scene.
  dialog.querySelector('form')!.addEventListener('submit', (e) => {
    if (!(e.submitter instanceof HTMLButtonElement) || e.submitter.value !== 'take') return
    e.preventDefault()
    if (!dialog.open) return
    if (stillReachable() && salvage.collect(item.id, location, item.point)) {
      dialog.close('take')
      taken()
    } else {
      const feedback = dialog.querySelector<HTMLElement>('.salvage-feedback')!
      feedback.textContent = '未能拾取：请确认仍在拾取点附近，且该处还有物资。'
      feedback.hidden = false
    }
  })
  dialog.showModal()
}
