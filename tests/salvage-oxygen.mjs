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
    assert.match(await badge.innerText(), reason === 'oxygen' ? /耗氧.*返航/ : /安全返航/)
  }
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

  // Observe the actual file:// game's UI while its normal animation loop consumes
  // the oxygen supply. Do not mutate browser state or advance/replace the clock.
  await page.waitForFunction(() => {
    const remaining = document.querySelector('body.city .hud progress')?.value
    return remaining > 0 && remaining <= 6
  }, null, { polling: 200, timeout: 100_000 })
  assert.equal(await page.locator('#meters').innerText(), '26.0')
  assert(Number(await page.locator('#oxygen').innerText()) <= 6)
  await shot('salvage-oxygen-01-near-empty')

  await dialog.waitFor({ timeout: 30000 })
  assert.match(await dialog.locator('h3').innerText(), /氧气耗尽/)
  assert.match(await dialog.innerText(), /返回.*入库/s)
  assert.equal(await page.locator('#oxygen').count(), 0, 'automatic return must leave the dive scene')
  await checkStock(boxOnly, 'oxygen')
  console.log(`At 26.0 m: oxygen ${oxygenAtDepth}% → automatic return in ${((performance.now() - waitStarted) / 1000).toFixed(1)} real seconds; box ×1 deposited`)
  await shot('salvage-oxygen-02-automatic-return-modal')
  await dialog.getByRole('button', { name: '知道了' }).click()
  await dialog.waitFor({ state: 'hidden' })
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
  assert(!(await dialog.isVisible()), 'manual return must not show the oxygen warning modal')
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
  assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
  console.log('Salvage: natural oxygen depletion, safe deposit, and empty return passed; steel stayed at 80')
} finally {
  await browser.close()
}
