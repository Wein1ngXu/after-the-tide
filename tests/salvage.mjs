import assert from 'node:assert/strict'
import { preview } from './preview.mjs'
import { desktopPeek, touchscreenPeek } from './pump-station.mjs'

const items = {
  'metal-parts': { name: '金属零件', count: 2, room: 3 },
  'sealed-supplies': { name: '密封补给箱', count: 1, room: 1 },
  electronics: { name: '电子元件', count: 1, room: 2 },
}
const fullLoad = Object.fromEntries(Object.entries(items).map(([id, { count }]) => [id, count]))
const viewports = [
  [1280, 800, false],
  [844, 390, true],
  [667, 375, true],
  [568, 320, true],
  [640, 280, true],
]

for (const [width, height, touch] of viewports) {
  const label = `salvage-${width}x${height}`
  const { browser, page, errors, shot } = await preview(width, height, touch)
  const control = (id) => page.locator(`[data-id="${id}"]`)
  const activate = (locator) => touch ? locator.tap({ timeout: 4000 }) : locator.click({ timeout: 4000 })
  const action = (id) => activate(control(id))
  const allPickups = page.locator('.salvage-pickup')
  const dialog = page.locator('dialog')
  const take = dialog.locator('button[value=take]')
  const cancel = dialog.locator('button[value=cancel]')
  const current = page.locator('[aria-current=location]')
  const holdPeek = touch ? touchscreenPeek(page) : desktopPeek(page)
  const carry = {}

  async function checkLedger(kind, expected) {
    const ledger = page.locator(`.salvage-ledger[data-ledger="${kind}"]`)
    const other = page.locator(`.salvage-ledger[data-ledger="${kind === 'stock' ? 'carried' : 'stock'}"]`)
    assert(await ledger.isVisible(), `${kind} ledger should be visible`)
    assert(!(await other.isVisible()), 'the off-scene ledger should not be visible')
    const entries = await ledger.locator('[data-unit]').evaluateAll((nodes) =>
      nodes.map((node) => [node.dataset.unit, Number(node.dataset.count)]))
    assert.equal(entries.length, Object.keys(expected).length, `${kind} has extra or duplicate rows`)
    assert.deepEqual(Object.fromEntries(entries), expected, `${kind} quantities`)
  }

  async function reachGate() {
    await page.keyboard.down('d')
    await page.keyboard.down('s')
    try {
      await page.waitForFunction(() =>
        Boolean(document.querySelector('[data-id=enter]:enabled')) &&
        Number(document.querySelector('#meters')?.textContent) >= 13.2,
      null, { timeout: 16000 })
    } finally {
      await page.keyboard.up('s')
      await page.keyboard.up('d')
    }
  }

  async function waitForRoom(id) {
    await page.locator(`[aria-current=location][data-room="${id}"]`).waitFor({ timeout: 4000 })
    assert.equal(await current.getAttribute('data-room'), String(id))
  }

  async function transit(id, room) {
    await action(id)
    await waitForRoom(room)
  }

  async function ensureHidden(id) {
    const item = items[id]
    const room = page.locator(`.room-cutaway[data-room="${item.room}"]`)
    assert.equal(await room.getAttribute('data-light'), 'off', 'unexplored room must remain dark')
    assert.equal(await room.locator(`.salvage-prop[data-prop="${id}"]`).count(), 0,
      'hidden prop must not be rendered in the normal room layer')
    assert.equal(await allPickups.count(), 0, 'a hidden prop may not have an interaction target')
    assert(!(await control('inspect-salvage').isVisible()), 'peeking must not show the inspect shortcut')
    assert(!(await dialog.isVisible()), 'peeking must not open an inspect dialog')
    const accessible = await page.locator('main').ariaSnapshot()
    assert(!accessible.includes(item.name), 'unexplored item name leaked to accessibility')
    await checkLedger('carried', carry)
  }

  async function peekAt(port, id) {
    await ensureHidden(id)
    const priorRoom = await current.getAttribute('data-room')
    const visited = await page.locator('.inside .stock').innerText()
    await holdPeek(page.locator(`button[data-peek="${port}"]`), async () => {
      await page.waitForFunction((port) => {
        const ray = document.querySelector(`.elevation[data-peek="${port}"] .peek-ray[data-port="${port}"]`)
        return ray && Number(getComputedStyle(ray).opacity) >= 0.9 &&
          getComputedStyle(ray).visibility !== 'hidden'
      }, port, { timeout: 2500 })
      const ray = page.locator(`.peek-ray[data-port="${port}"]`)
      assert.equal(await ray.getAttribute('data-room'), String(items[id].room))
      assert(await ray.evaluate((node, propId) => {
        const prop = `.salvage-prop[data-prop="${propId}"]`
        return Boolean(node.querySelector(prop)) || [...node.querySelectorAll('use')].some((use) => {
          const href = use.getAttribute('href') || use.getAttribute('xlink:href')
          const reference = href?.startsWith('#') && document.getElementById(href.slice(1))
          return reference && (reference.matches(prop) || reference.querySelector(prop)) &&
            Boolean(use.closest('[clip-path], [mask]'))
        })
      }, id), 'the optical ray should reuse the salvage prop without exposing its interaction')
      await ensureHidden(id)
      if (!touch) await shot(`${label}-peek-${id}`)
    })
    await page.locator('.elevation[data-peek]').waitFor({ state: 'detached', timeout: 2500 })
    assert.equal(await current.getAttribute('data-room'), priorRoom, 'peeking may not move the player')
    assert.equal(await page.locator('.inside .stock').innerText(), visited, 'peeking may not explore a room')
    await ensureHidden(id)
  }

  async function inspect(id, inWorld = false) {
    const item = items[id]
    await waitForRoom(item.room)
    const pickup = control(`loot-${id}`)
    assert.equal(await allPickups.count(), 1, 'only the item in the current room can be picked up')
    assert(await pickup.isVisible())
    const shortcut = control('inspect-salvage')
    if (touch) {
      const box = await shortcut.boundingBox()
      assert(box && box.width >= 44 && box.height >= 44, 'inspect shortcut needs a 44×44 touch target')
    }
    await activate(touch && !inWorld ? shortcut : pickup)
    await page.locator('dialog[open]').waitFor({ timeout: 3000 })
    const details = await dialog.innerText()
    assert(details.includes(item.name), 'item name should appear after inspect')
    assert.match(details, new RegExp(`[×x]\\s*${item.count}\\b`), 'inspect should show item quantity')
    assert(await take.isEnabled())
    assert(await cancel.isEnabled())
    assert(await cancel.evaluate((button) => button === document.activeElement),
      'inspect should default focus to Cancel')
    await checkLedger('carried', carry)
  }

  async function collect(id, double = false) {
    await inspect(id)
    if (double) {
      // Repeat activation of the same confirmation control before the game can redraw it.
      // This calls the native form action, not the game state or receipt API.
      await take.evaluate((button) => { button.click(); button.click() })
    } else {
      await activate(take)
    }
    await dialog.waitFor({ state: 'hidden', timeout: 3000 })
    carry[id] = items[id].count
    await page.locator(`.salvage-ledger[data-ledger=carried] [data-unit="${id}"][data-count="${carry[id]}"]`)
      .waitFor({ timeout: 3000 })
    await checkLedger('carried', carry)
    assert.equal(await allPickups.count(), 0, 'a collected item must no longer be offered')
    assert.equal(await current.getAttribute('data-room'), String(items[id].room))
  }

  try {
    await checkLedger('stock', {})
    assert.equal(await page.locator('.stock b').innerText(), '80')
    await action('dive')
    await checkLedger('carried', {})
    await reachGate()
    await transit('enter', 0)
    await peekAt(0, 'sealed-supplies')

    await transit('door0', 1)
    if (!touch || height === 280) await shot(`${label}-before-pickup`)
    await inspect('sealed-supplies', true)
    if (!touch || height === 280) await shot(`${label}-inspect`)
    await activate(cancel)
    await dialog.waitFor({ state: 'hidden', timeout: 3000 })
    await checkLedger('carried', {})
    assert(await control('loot-sealed-supplies').isVisible(), 'cancel must leave item available')
    await transit('door0', 0)
    assert.equal(await allPickups.count(), 0, 'a discovered item in another room is not interactive')
    assert(await page.locator('.room-cutaway[data-room="1"] .salvage-prop[data-prop="sealed-supplies"]').isVisible(),
      'uncollected item artwork should persist in the discovered room')
    await transit('door0', 1)
    if (!touch) {
      await inspect('sealed-supplies')
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden', timeout: 3000 })
      await checkLedger('carried', {})
      assert(await control('loot-sealed-supplies').isVisible(), 'Escape must leave item available')
    }
    await collect('sealed-supplies', true)
    if (!touch || height === 280) await shot(`${label}-after-pickup`)

    await transit('door2', 3)
    await collect('metal-parts')
    await transit('door2', 1)
    assert.equal(await allPickups.count(), 0, 'revisiting duty room did not retain pickup state')
    await transit('door0', 0)
    await action('exit')
    await checkLedger('carried', carry)
    assert(await control('enter').isEnabled())
    await transit('enter', 0)
    await checkLedger('carried', carry)
    await transit('door0', 1)
    assert.equal(await allPickups.count(), 0, 'leaving and reentering the station restored taken loot')
    await transit('door0', 0)

    await transit('door1', 5)
    await transit('stairs', 6)
    await peekAt(3, 'electronics')
    await transit('door3', 2)
    await collect('electronics')
    await checkLedger('carried', fullLoad)
    await shot(`${label}-all-carried`)
    await transit('door3', 6)
    await transit('stairs', 5)
    await transit('door1', 0)
    await action('exit')
    await checkLedger('carried', fullLoad)
    await action('base')
    await checkLedger('stock', fullLoad)
    assert(await page.locator('.salvage-return[data-return=safe]').isVisible(), 'manual return should be marked safe')
    assert.equal(await page.locator('.stock b').innerText(), '80', 'deposit must not change steel balance')
    await shot(`${label}-deposited`)

    await action('dive')
    await checkLedger('carried', {})
    await reachGate()
    await transit('enter', 0)
    for (const [door, room] of [
      ['door0', 1], ['door2', 3], ['door2', 1], ['door0', 0],
      ['door1', 5], ['stairs', 6], ['door3', 2], ['door3', 6], ['stairs', 5], ['door1', 0],
    ]) {
      await transit(door, room)
      assert.equal(await allPickups.count(), 0, 'a new dive restored already deposited items')
    }
    await checkLedger('carried', {})
    await action('exit')
    await action('base')
    await checkLedger('stock', fullLoad)
    assert(await page.locator('.salvage-return[data-return=safe]').isVisible(), 'manual return should be marked safe')
    assert.equal(await page.locator('.stock b').innerText(), '80')
    assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
    console.log(`${label} passed: hidden props, optical-only reveals, cancel/double pick, reentry, deposit and repeat return`)
  } catch (cause) {
    throw new Error(`${label}: ${cause.message}`, { cause })
  } finally {
    await browser.close()
  }
}
