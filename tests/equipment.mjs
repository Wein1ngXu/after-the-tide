import assert from 'node:assert/strict'
import { preview } from './preview.mjs'

const viewports = [
  [1280, 800, false],
  [844, 390, true],
  [667, 375, true],
  [568, 320, true],
  [640, 280, true],
]
const precision = 0.25

for (const [width, height, touch] of viewports) {
  const label = `equipment-${width}x${height}`
  const { browser, page, errors, shot } = await preview(width, height, touch)
  const control = (id) => page.locator(`[data-id="${id}"]`)
  const dialog = page.locator('dialog[open]')
  const activate = (locator) => touch
    ? locator.tap({ timeout: 4000 })
    : locator.click({ timeout: 4000 })
  const action = (id) => activate(control(id))
  const numeric = (text) => Number(text.match(/\d+(?:\.\d+)?/)?.[0])

  async function readRows(container) {
    const entries = await container.locator('[data-unit]').evaluateAll((nodes) =>
      nodes.map((node) => [node.dataset.unit,
        Number(node.dataset.count ?? node.textContent.match(/×\s*(\d+)/)?.[1])]),
    )
    const result = Object.fromEntries(entries)
    assert.equal(entries.length, Object.keys(result).length, 'unexpected duplicate resource row')
    return result
  }

  async function ledger(kind, expected) {
    const screen = page.locator(`.salvage-ledger[data-ledger="${kind}"]`)
    await screen.waitFor()
    assert.deepEqual(await readRows(screen), expected, `${kind} quantities`)
  }

  async function closeDialog() {
    await activate(dialog.locator('button[value=close]'))
    await dialog.waitFor({ state: 'hidden', timeout: 4000 })
  }

  async function readEquipment(level, canUpgrade, capture) {
    assert.equal(await control('equipment').getAttribute('data-level'), String(level),
      'base must expose the actual equipped level')
    await action('equipment')
    await dialog.waitFor()
    assert(await dialog.locator(`.equipment-card[data-level="${level}"]`).isVisible(),
      'equipment dialog is not showing the current level')
    const text = await dialog.innerText()
    assert.match(text, new RegExp(`Lv\\.\\s*${level}\\b`, 'i'))
    assert.match(text, new RegExp(`\\b${level === 1 ? 15 : 30}\\s*(?:m|米)`, 'i'))
    assert.match(text, new RegExp(`\\b${level === 1 ? 100 : 120}\\b`))
    const upgrade = dialog.locator('[data-id=upgrade-equipment]')
    if (level === 1) {
      const costs = await dialog.locator('[data-material]').evaluateAll((rows) =>
        Object.fromEntries(rows.map((row) => [row.dataset.material, Number(row.dataset.required)])))
      assert.deepEqual(costs, { 'metal-parts': 2, electronics: 1 }, 'upgrade shows its real material costs')
    }
    if (canUpgrade) {
      assert(await upgrade.isEnabled(), 'complete materials should unlock Lv.2')
    } else {
      assert(!(await upgrade.count()) || !(await upgrade.isEnabled()),
        'upgrade should not be enabled without materials or beyond the supported level')
    }
    const close = await dialog.locator('button[value=close]').boundingBox()
    assert(close && close.x >= 0 && close.y >= 0 && close.width >= 44 && close.height >= 44 &&
      close.x + close.width <= width + precision && close.y + close.height <= height + precision,
    'equipment dialog should have a visible 44×44 Close target')
    if (capture) await shot(`${label}-${capture}`)
  }

  async function canSwim(keys, callback) {
    if (touch) {
      const dirs = { w: 'up', s: 'down', a: 'left', d: 'right' }
      const points = await Promise.all(keys.map(async (key, id) => {
        const box = await page.locator(`[data-dir="${dirs[key]}"]`).boundingBox()
        assert(box, `${dirs[key]} touch control must be visible`)
        return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }))
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
      try {
        return await callback()
      } finally {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await cdp.detach()
      }
    }
    for (const key of keys) await page.keyboard.down(key)
    try {
      return await callback()
    } finally {
      for (const key of [...keys].reverse()) await page.keyboard.up(key)
    }
  }

  async function depthAtLeast(depth) {
    await canSwim(['s'], () => page.waitForFunction((depth) =>
      Number(document.querySelector('#meters')?.textContent) >= depth,
    depth, { timeout: 10000 }))
  }

  async function oxygen() {
    return page.locator('.hud progress').evaluate((progress) => [progress.value, progress.max])
  }

  async function checkHud(safeDepth, capacity, risk, multiplier) {
    // Sample everything in one rendered frame; many round trips at ×8 would
    // leave a live diver standing still long enough to run out of oxygen.
    const hud = await page.evaluate(() => {
      function info(selector) {
        const element = document.querySelector(selector)
        if (!element) return null
        const { x, y, right, bottom, width, height } = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return { text: element.textContent.trim(), x, y, right, bottom,
          visible: width > 0 && height > 0 && style.visibility === 'visible' && +style.opacity > 0,
          offScale: element.hasAttribute('data-off-scale') }
      }
      const progress = document.querySelector('.hud progress')
      return {
        risk: document.body.dataset.risk, status: info('#risk-status'), mark: info('.safety-tick'),
        guide: info('#guide'), pad: info('.pad'),
        ticks: [...document.querySelectorAll('.scale > span')].map((_, i) => info(`.scale > span:nth-child(${i+1})`)),
        safeDepth: info('#safe-depth')?.text, multiplier: info('#risk-multiplier')?.text,
        percent: info('#oxygen')?.text, value: progress?.value, max: progress?.max,
      }
    })
    assert.equal(numeric(hud.safeDepth ?? ''), safeDepth, 'safe depth')
    assert.equal(numeric(hud.multiplier ?? ''), multiplier, 'oxygen multiplier')
    assert.equal(hud.risk, risk, 'dive risk state')
    const { status, mark, value, max } = hud
    assert(status?.visible && status.text && status.x >= -precision && status.y >= -precision &&
      status.right <= width + precision && status.bottom <= height + precision,
    'risk guidance should be visible and not clipped')
    assert.equal(max, capacity)
    const percent = numeric(hud.percent ?? '')
    assert(percent <= 100 && Math.abs(percent - 100 * value / max) <= 2,
      `oxygen percent must use current capacity: ${percent}% for ${value}/${max}`)
    assert(mark?.visible, 'depth ruler should show the equipment safety marker')
    assert.equal(numeric(mark.text), safeDepth)
    assert.equal(mark.offScale, safeDepth > 26,
      'a marker beyond the physical dive area must be labeled out of range')
    assert(mark.x >= 0 && mark.y >= 0 && mark.right <= width + precision &&
      mark.bottom <= height + precision, 'equipment depth marker must fit on screen')
    assert(hud.guide?.visible && hud.guide.x >= -precision && hud.guide.y >= -precision &&
      hud.guide.right <= width + precision && hud.guide.bottom <= height + precision,
    'the dive guide must be visible and fit on screen')
    assert.deepEqual(hud.ticks.map((tick) => [tick.visible, numeric(tick.text)]),
      [[true, 0], [true, 8], [true, 19], [true, 26]], 'all city depth ticks remain visible')
    for (const item of [hud.guide, hud.pad, ...hud.ticks].filter((rect) => rect?.visible)) {
      const ox = Math.min(mark.right, item.right) - Math.max(mark.x, item.x)
      const oy = Math.min(mark.bottom, item.bottom) - Math.max(mark.y, item.y)
      assert(ox <= precision || oy <= precision,
        `depth marker overlaps ${item.text || 'touch controls'} by ${ox.toFixed(1)} × ${oy.toFixed(1)} px`)
    }
  }

  async function startDive(safeDepth, capacity) {
    // This regression compares Lv.1 and Lv.2 at the same city seabed.
    // Tests and screenshot capture spend active time on the drifting base,
    // so explicitly wait for a city departure with time to click.
    await page.waitForFunction(() => {
      const drift = document.querySelector('.drift-status[data-region="city"]')
      const seconds = Number(drift?.querySelector('.drift-course')?.textContent.match(/(\d+) 秒后/)?.[1])
      return seconds > 2
    }, null, { timeout: 55000 })
    await action('dive')
    assert.equal(await page.locator('body').getAttribute('data-region'), 'city')
    await ledger('carried', {})
    await checkHud(safeDepth, capacity, 'safe', 1)
    const [fill, max] = await oxygen()
    assert(fill > max * 0.96, 'each new dive starts with a full equipment tank')
  }

  async function clearReceipt(kind, kept, lost, capture) {
    const receipt = page.locator(`.return-receipt[data-return="${kind}"]`)
    const needsDialog = kind === 'oxygen' || Object.keys(kept).length > 0
    if (needsDialog) {
      await receipt.waitFor({ timeout: 25000 })
      assert.deepEqual(await readRows(receipt.locator('[data-receipt=kept]')), kept, 'receipt kept')
      assert.deepEqual(await readRows(receipt.locator('[data-receipt=lost]')), lost, 'receipt lost')
      const recovery = receipt.locator('[data-recovery]')
      if (Object.keys(lost).length) {
        assert.equal(await recovery.innerText(), '重访航段A的原拾取点可找回遗失物资。')
      } else {
        assert.equal(await recovery.count(), 0, 'no lost units: omit the recovery hint')
      }
    } else {
      const badge = page.locator('.salvage-return[data-return=safe]')
      await badge.waitFor()
      assert.match(await badge.innerText(), /安全返航.*空手/)
      assert(!(await dialog.isVisible()), 'empty safe return needs no modal')
    }
    assert.equal(await page.locator('#oxygen').count(), 0, 'return must leave the dive scene once')
    if (capture) await shot(`${label}-${capture}`)
    if (needsDialog) await closeDialog()
    assert.equal(await page.locator('.actions .stock b').innerText(), '80', 'return must not affect steel')
  }

  async function room(actionId, roomId) {
    await action(actionId)
    await page.locator(`[aria-current=location][data-room="${roomId}"]`).waitFor({ timeout: 4000 })
  }

  async function reachStation() {
    await canSwim(['d', 's'], () => page.waitForFunction(() =>
      Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2,
    null, { polling: 'raf', timeout: 16000 }))
    await room('enter', 0)
  }

  async function collect(id, quantity, capture) {
    await action(touch ? 'inspect-salvage' : `loot-${id}`)
    await dialog.waitFor()
    assert.match(await dialog.innerText(), new RegExp(`×\\s*${quantity}\\b`), `pickup units: ${id}`)
    if (capture) await shot(`${label}-${capture}`)
    await activate(dialog.locator('button[value=take]'))
    await dialog.waitFor({ state: 'hidden', timeout: 4000 })
    const row = page.locator(`.salvage-ledger[data-ledger=carried] [data-unit="${id}"][data-count="${quantity}"]`)
    await row.waitFor()
    assert(!(await control(`loot-${id}`).isVisible()), 'a picked-up source cannot duplicate')
  }

  async function measureDrain() {
    return page.evaluate(async () => {
      const progress = document.querySelector('.hud progress')
      const initial = progress.value
      const started = performance.now()
      await new Promise((resolve) => setTimeout(resolve, 750))
      const elapsed = (performance.now() - started) / 1000
      return { loss: initial - progress.value, elapsed }
    })
  }

  try {
    await ledger('stock', {})
    await readEquipment(1, false, '01-before-upgrade')
    await closeDialog()
    await startDive(15, 100)
    await depthAtLeast(16)
    await checkHud(15, 100, 'caution', 2)
    await depthAtLeast(21)
    await checkHud(15, 100, 'pressure', 4)
    await depthAtLeast(25.8)
    await checkHud(15, 100, 'danger', 8)
    const originalDrain = await measureDrain()

    await canSwim(['w'], () => page.waitForFunction(() =>
      Number(document.querySelector('#meters')?.textContent) < 14.5,
    null, { timeout: 10000 }))
    await checkHud(15, 100, 'safe', 1)
    // The display rounds to 0.2 m before actual depth reaches the refill band.
    // Read the oxygen from the same frame where the game declares surface refill.
    const surface = await canSwim(['w'], () => page.waitForFunction(() => {
      const progress = document.querySelector('.hud progress')
      if (!progress || !document.querySelector('#guide')?.textContent.includes('海面补氧中')) return false
      return { value: progress.value, max: progress.max }
    }, null, { polling: 'raf', timeout: 10000 }))
    const { value, max } = await surface.jsonValue()
    assert(value < max - 2, 'the dive should have consumed oxygen before surfacing')
    await page.waitForFunction((target) => document.querySelector('.hud progress')?.value >= target,
      Math.min(max, value + 2), { timeout: 5000 })
    await action('base')
    await clearReceipt('safe', {}, {}, touch ? '03-safe-empty' : undefined)
    await ledger('stock', {})

    if (!touch) {
      await startDive(15, 100)
      await reachStation()
      await room('door0', 1)
      await room('door2', 3)
      await collect('metal-parts', 2)
      await room('door2', 1)
      await room('door0', 0)
      await action('exit')
      await ledger('carried', { 'metal-parts': 2 })
      await depthAtLeast(25.9)
      await checkHud(15, 100, 'danger', 8)
      // Only seed the two immediately upcoming rescue draws. Simulation time
      // and oxygen are untouched and the original PRNG restores itself.
      await page.waitForFunction(() => {
        const remaining = document.querySelector('.hud progress')?.value
        if (!(remaining > 0 && remaining <= 12)) return false
        const original = Math.random
        const draws = [0.1, 0.9]
        Math.random = () => {
          const next = draws.shift()
          if (!draws.length) Math.random = original
          return next
        }
        return true
      }, null, { polling: 'raf', timeout: 25000 })
      await page.screenshot({ path: `.test-output/${label}-02-deep-risk.jpg`, quality: 90 })
      await clearReceipt('oxygen', { 'metal-parts': 1 }, { 'metal-parts': 1 }, '03-rescue-loss')
      await ledger('stock', { 'metal-parts': 1 })
      await readEquipment(1, false)
      await closeDialog()
    }

    await startDive(15, 100)
    await reachStation()
    if (!touch) assert.match(await page.locator('.inside .stock').innerText(), /3\s*\/\s*7/,
      'rescue must not reset previously discovered rooms')
    await room('door0', 1)
    await room('door2', 3)
    await collect('metal-parts', touch ? 2 : 1, touch ? '04-metal-parts' : '04-recovered-unit')
    await room('door2', 1)
    await room('door0', 0)
    await room('door1', 5)
    await room('stairs', 6)
    await room('door3', 2)
    await collect('electronics', 1)
    await room('door3', 6)
    await room('stairs', 5)
    await room('door1', 0)
    await action('exit')
    const carried = { 'metal-parts': touch ? 2 : 1, electronics: 1 }
    await ledger('carried', carried)
    await action('base')
    await clearReceipt('safe', carried, {}, '05-safe-return')
    await ledger('stock', { 'metal-parts': 2, electronics: 1 })
    await readEquipment(1, true, '06-materials-ready')
    const upgrade = dialog.locator('[data-id=upgrade-equipment]')
    if (touch) {
      const hit = await upgrade.boundingBox()
      assert(hit && hit.width >= 44 && hit.height >= 44 && hit.x >= 0 && hit.y >= 0 &&
        hit.x + hit.width <= width + precision && hit.y + hit.height <= height + precision,
      'upgrade must be a reachable 44×44 tap target')
      await activate(upgrade)
    } else {
      await upgrade.evaluate((button) => { button.click(); button.click() })
    }
    await dialog.locator('.equipment-card[data-level="2"]').waitFor({ timeout: 4000 })
    await closeDialog()
    await ledger('stock', {})
    await readEquipment(2, false, '07-after-upgrade')
    await closeDialog()

    await startDive(30, 120)
    await shot(`${label}-08-upgraded-guide`)
    await depthAtLeast(25.8)
    await checkHud(30, 120, 'safe', 1)
    const upgradedDrain = await measureDrain()
    const originalRate = originalDrain.loss / originalDrain.elapsed
    const upgradedRate = upgradedDrain.loss / upgradedDrain.elapsed
    assert(upgradedRate > 0 && originalRate > 3 * upgradedRate,
      `same depth should drain materially slower: ${originalRate} → ${upgradedRate}`)
    console.log(`Near 26 m: measured ${originalRate.toFixed(2)} → ${upgradedRate.toFixed(2)} oxygen units/sec`)
    await shot(`${label}-09-same-depth-upgraded`)
    await action('base')
    await clearReceipt('safe', {}, {})
    await ledger('stock', {})
    await readEquipment(2, false)
    await closeDialog()
    assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
    console.log(`${label} passed: gated equipment, ascent/recovery, salvage, safe deposit, paid Lv.2 and deep dive${touch ? ' through touch controls' : ', partial rescue and material recovery'}`)
  } catch (cause) {
    throw new Error(`${label}: ${cause.message}`, { cause })
  } finally {
    await browser.close()
  }
}
