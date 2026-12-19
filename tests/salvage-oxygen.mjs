import assert from 'node:assert/strict'
import { preview } from './preview.mjs'

const { browser, page, click, errors, shot } = await preview()
const control = (id) => page.locator(`[data-id="${id}"]`)
const dialog = page.locator('dialog[open]')
const boxOnly = { 'sealed-supplies': 1 }
const otherFinds = { 'metal-parts': 2, electronics: 1 }
const fullStock = { ...boxOnly, ...otherFinds }

async function checkLedger(kind, expected) {
  const ledger = page.locator(`.salvage-ledger[data-ledger="${kind}"]`)
  await ledger.waitFor()
  const entries = await ledger.locator('[data-unit]').evaluateAll((nodes) =>
    nodes.map((node) => [node.dataset.unit, Number(node.dataset.count)]),
  )
  assert.equal(entries.length, Object.keys(expected).length, `${kind}: extra or duplicate rows`)
  assert.deepEqual(Object.fromEntries(entries), expected, `${kind}: wrong quantities`)
}

async function checkStock(expected, reason) {
  await checkLedger('stock', expected)
  assert.equal(await page.locator('.actions .stock b').innerText(), '80', 'steel must not change')
  assert.equal(await page.locator('.salvage-ledger[data-ledger=carried]').count(), 0)
  if (reason) {
    const badge = page.locator(`.salvage-return[data-return="${reason}"]`)
    assert(await badge.isVisible(), `expected ${reason} return receipt`)
    assert.match(await badge.innerText(), reason === 'oxygen' ? /耗氧|救援/ : /安全返航/)
  }
}

async function receipt(kind, kept, lost = {}) {
  const result = page.locator(`.return-receipt[data-return="${kind}"]`)
  await result.waitFor()
  for (const [status, expected] of [['kept', kept], ['lost', lost]]) {
    const units = await result.locator(`[data-receipt="${status}"] [data-unit]`).evaluateAll((nodes) =>
      nodes.map((node) => [node.dataset.unit, Number(node.dataset.count)]))
    assert.equal(units.length, Object.keys(expected).length)
    assert.deepEqual(Object.fromEntries(units), expected, `receipt ${status}`)
  }
}

async function closeReceipt() {
  await dialog.locator('button[value=close]').click()
  await dialog.waitFor({ state: 'hidden' })
}

async function swim(keys, until, timeout) {
  for (const key of keys) await page.keyboard.down(key)
  try {
    await page.waitForFunction(until, null, { polling: 'raf', timeout })
  } finally {
    for (const key of keys.reverse()) await page.keyboard.up(key)
  }
}

async function startingDive() {
  await click('dive')
  await checkLedger('carried', {})
  assert(Number(await page.locator('#oxygen').innerText()) > 95, 'a new dive starts with fresh oxygen')
  await swim(['d', 's'], () =>
    Boolean(document.querySelector('[data-id=enter]:enabled')) &&
    Number(document.querySelector('#meters')?.textContent) >= 13.2, 16000)
  await enterRoom('enter', 0)
}

async function enterRoom(action, room) {
  await click(action)
  await page.locator(`[aria-current=location][data-room="${room}"]`).waitFor({ timeout: 4000 })
}

async function pickUp(id, name, expected) {
  await click(`loot-${id}`)
  await dialog.waitFor()
  assert((await dialog.innerText()).includes(name), 'inspected the wrong item')
  await dialog.locator('button[value=take]').click()
  await dialog.waitFor({ state: 'hidden' })
  await page.locator(`.salvage-ledger[data-ledger=carried] [data-unit="${id}"]`).waitFor()
  await checkLedger('carried', expected)
}

try {
  await checkStock({})
  await startingDive()
  await enterRoom('door0', 1)
  await pickUp('sealed-supplies', '密封补给箱', boxOnly)
  await enterRoom('door0', 0)
  await click('exit')
  await checkLedger('carried', boxOnly)
  assert.equal(await page.locator('.salvage-ledger[data-ledger=stock]').count(), 0,
    'leaving the station is not a return to base')

  await swim(['s'], () =>
    Number(document.querySelector('#meters')?.textContent) === 26 &&
    document.querySelector('#guide')?.textContent.includes('已达潜深极限'), 8000)
  const oxygenAtDepth = Number(await page.locator('#oxygen').innerText())
  assert(oxygenAtDepth > 25)
  const waitStarted = performance.now()

  // The actual file:// animation loop must consume the oxygen: no clock or
  // oxygen override. Seed just the one upcoming rescue draw to keep this box.
  const nearEmpty = await page.waitForFunction(() => {
    const remaining = document.querySelector('body.city .hud progress')?.value
    if (!(remaining > 0 && remaining <= 14)) return false
    const original = Math.random
    Math.random = () => { Math.random = original; return 0.9 }
    return { remaining, depth: document.querySelector('#meters')?.textContent }
  }, null, { polling: 'raf', timeout: 100_000 })
  const sample = await nearEmpty.jsonValue()
  assert.equal(sample.depth, '26.0')
  assert(sample.remaining <= 14)
  await page.screenshot({ path: '.test-output/salvage-oxygen-01-near-empty.jpg', quality: 90 })

  await dialog.waitFor({ timeout: 30000 })
  assert.match(await dialog.innerText(), /氧气耗尽/)
  await receipt('oxygen', boxOnly)
  assert.equal(await page.locator('#oxygen').count(), 0, 'automatic return must leave the dive scene')
  await checkStock(boxOnly, 'oxygen')
  console.log(`At 26.0 m: oxygen ${oxygenAtDepth}% → automatic return in ${((performance.now() - waitStarted) / 1000).toFixed(1)} real seconds; box ×1 deposited`)
  await shot('salvage-oxygen-02-automatic-return-modal')
  await closeReceipt()
  await checkStock(boxOnly, 'oxygen')
  await shot('salvage-oxygen-03-automatic-return-stock')

  await startingDive()
  await enterRoom('door0', 1)
  assert.equal(await control('loot-sealed-supplies').count(), 0, 'deposited box must not respawn')
  await enterRoom('door2', 3)
  await pickUp('metal-parts', '金属零件', { 'metal-parts': 2 })
  await enterRoom('door2', 1)
  await enterRoom('door0', 0)
  await enterRoom('door1', 5)
  await enterRoom('stairs', 6)
  await enterRoom('door3', 2)
  await pickUp('electronics', '电子元件', otherFinds)
  await enterRoom('door3', 6)
  await enterRoom('stairs', 5)
  await enterRoom('door1', 0)
  await click('exit')
  await checkLedger('carried', otherFinds)
  await click('base')
  await receipt('safe', otherFinds)
  await closeReceipt()
  await checkStock(fullStock, 'safe')
  await shot('salvage-oxygen-04-safe-return-stock')

  await startingDive()
  for (const [door, room] of [
    ['door0', 1], ['door2', 3], ['door2', 1], ['door0', 0],
    ['door1', 5], ['stairs', 6], ['door3', 2], ['door3', 6], ['stairs', 5], ['door1', 0],
  ]) {
    await enterRoom(door, room)
    assert.equal(await page.locator('.salvage-pickup').count(), 0, 'collected items must not respawn')
  }
  await checkLedger('carried', {})
  await click('exit')
  await click('base')
  await checkStock(fullStock)
  assert(!(await dialog.isVisible()), 'empty safe return must not show a rescue modal')
  assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
  console.log('Salvage: natural oxygen depletion, safe deposit, and empty return passed; steel stayed at 80')
} finally {
  await browser.close()
}
