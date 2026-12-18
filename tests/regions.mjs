import assert from 'node:assert/strict'
import { preview } from './preview.mjs'
import { mkdir } from 'node:fs/promises'

const viewports = [[1280, 800], [844, 390], [667, 375], [568, 320], [640, 280]]
for (const [width, height] of viewports) {
  const tag = `regions-${width}x${height}`
  if (process.env.TIDE_REGION_VIEWPORT && process.env.TIDE_REGION_VIEWPORT !== `${width}x${height}`) continue
  const touch = width !== 1280
  const record = !touch && process.env.TIDE_DRIFT_FRAMES
  let frameTimer, recording
  const { browser, page, errors } = await preview(width, height, touch)
  const control = (id) => page.locator(`[data-id="${id}"]`)
  const activate = (target) => touch ? target.tap({ timeout: 4000 }) : target.click({ timeout: 4000 })
  const act = (id) => activate(control(id))
  const dialog = page.locator('dialog[open]')
  const status = page.locator('.drift-status')
  const snapshot = (label) => page.screenshot({ path: `.test-output/${tag}-${label}.jpg`, quality: 90 })
  const zone = (id) => page.locator(`body.city[data-region="${id}"]`)
  const settle = () => activate(dialog.locator('button[value=close]'))
  const readyRegion = async (id) => {
    await page.locator(`.drift-status[data-region="${id}"]`).waitFor({ timeout: 60000 })
    const note = await status.innerText()
    assert.match(note, /水深未知/)
    assert.doesNotMatch(note, /(?:泵站|储罐|控制柜|配电柜|海床\s*[0-9])/)
    const panel = await status.boundingBox()
    assert(panel && panel.x >= 0 && panel.y >= 0 && panel.x + panel.width <= width &&
      panel.y + panel.height <= height)
    for (const selector of ['.base-header nav', '.base-header .actions', '.equipment-entry', '[data-ledger=stock]', 'footer']) {
      const other = await page.locator(selector).boundingBox()
      if (!other) continue
      assert(Math.min(panel.x + panel.width, other.x + other.width) - Math.max(panel.x, other.x) <= 0.5 ||
        Math.min(panel.y + panel.height, other.y + other.height) - Math.max(panel.y, other.y) <= 0.5,
      `drift panel overlaps ${selector}`)
    }
    return await status.locator('.drift-position').innerText()
  }

  async function swim(dirs, until, arg) {
    let cdp
    const keys = { up: 'w', down: 's', left: 'a', right: 'd' }
    if (touch) {
      cdp = await page.context().newCDPSession(page)
      const points = await Promise.all(dirs.map(async (dir, id) => {
        const box = await page.locator(`[data-dir="${dir}"]`).boundingBox()
        assert(box, `missing ${dir} touch button`)
        return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
    } else {
      for (const dir of dirs) await page.keyboard.down(keys[dir])
    }
    try {
      await page.waitForFunction(until, arg, { timeout: 12000, polling: 'raf' })
    } finally {
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await cdp.detach()
      } else {
        for (const dir of dirs) await page.keyboard.up(keys[dir])
      }
    }
  }

  async function room(action, id) {
    await act(action)
    await page.locator(`[aria-current=location][data-room="${id}"]`).waitFor({ timeout: 4500 })
  }

  async function reachStation() {
    await swim(['right', 'down'], () => Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2)
    await room('enter', 0)
  }

  async function collect(id, count) {
    await act(touch ? 'inspect-salvage' : `loot-${id}`)
    await activate(dialog.locator('button[value=take]'))
    await page.locator(`.salvage-ledger[data-ledger=carried] [data-unit="${id}"][data-count="${count}"]`).waitFor()
  }

  const ticks = () => page.locator('.scale > span:visible').allTextContents()
  try {
    if (record) {
      await mkdir(record, { recursive: true })
      // Capture the real display (wall-clock sampled) rather than composing stills.
      let seq = 0
      let busy = false
      frameTimer = setInterval(() => {
        if (busy || page.isClosed()) return
        busy = true
        recording = page.screenshot({ path: `${record}/${String(++seq).padStart(5,'0')}.jpg`, quality: 72, timeout: 4000 })
          .catch(() => {}).finally(() => { busy = false })
      }, 480)
    }
    const firstPosition = await readyRegion('city')
    await page.waitForFunction((old) => document.querySelector('.drift-position')?.textContent.trim() !== old.trim(),
      firstPosition, { timeout: 6000 })
    await snapshot('01-base-city')
    await act('dive')
    await zone('city').waitFor()
    const cityTicks = await ticks()
    assert(cityTicks.length >= 3, 'depth ruler is visible on first dive')
    await snapshot('02-shallow-city')
    await reachStation()
    await room('door0', 1)
    await room('door2', 3)
    await collect('metal-parts', 2)
    await room('door2', 1)
    await room('door0', 0)
    await room('door1', 5)
    await room('stairs', 6)
    await room('door3', 2)
    await collect('electronics', 1)
    await room('door3', 6)
    await room('stairs', 5)
    await room('door1', 0)
    await act('exit')
    assert(await zone('city').isVisible(), 'city and entrance remain locked throughout the station trip')
    await act('base')
    await settle()
    await readyRegion('city')
    await act('equipment')
    await activate(dialog.locator('[data-id=upgrade-equipment]'))
    await dialog.locator('.equipment-card[data-level="2"]').waitFor()
    await settle()
    await page.locator('[data-id=equipment][data-level="2"]').waitFor()
    assert.equal(await page.locator('.actions .stock b').innerText(), '80')
    assert.equal(await page.locator('.salvage-ledger[data-ledger=stock] [data-unit]').count(), 0)
    const industryPosition = await readyRegion('industry')
    assert.notEqual(industryPosition, firstPosition)
    await snapshot('03-base-industry')
    const departure = await status.locator('.drift-position').innerText()
    await act('dive')
    await zone('industry').waitFor()
    assert.deepEqual(await ticks(), cityTicks, 'initial ruler uses the same depth reference, not the local seabed')
    assert.equal(await control('enter').count(), 0, 'the city pump-station must not appear in industry')
    assert.equal(await page.locator('#safe-depth').innerText(), '30')
    await snapshot('04-industry-entry')
    if (!touch) {
      await swim(['up'], () => document.querySelector('#guide')?.textContent.includes('海面补氧中'))
      await page.waitForTimeout(25_000)
      assert(await zone('industry').isVisible(), 'a full current leg cannot change the active dive')
      assert.deepEqual(await ticks(), cityTicks, 'ruler did not reveal a different bottom while waiting')
      await swim(['down'], () => Boolean(document.querySelector('[data-id=inspect-cache]:enabled')))
      await act('inspect-cache')
      await activate(dialog.locator('button[value=take]'))
      await page.locator('[data-ledger=carried] [data-unit=electronics][data-count="1"]').waitFor()
      await snapshot('04b-industrial-cache')
    }
    await swim(['down'], () => document.querySelector('#guide')?.textContent.includes('已达潜深极限'))
    const deep = await page.evaluate(() => ({
      depth: Number(document.querySelector('#meters')?.textContent),
      multiplier: document.querySelector('#risk-multiplier')?.textContent,
      region: document.body.dataset.region,
    }))
    assert.equal(deep.depth, 46)
    assert.equal(deep.multiplier, '×8')
    assert.equal(deep.region, 'industry')
    await snapshot('05-industry-high-pressure')
    await swim(['up'], () => Number(document.querySelector('#meters')?.textContent) <= 29.9)
    assert.equal(await page.locator('#risk-multiplier').innerText(), '×1')
    await swim(['up'], () => document.querySelector('#guide')?.textContent.includes('海面补氧中'))
    const low = await page.locator('progress').evaluate((p) => p.value)
    assert(low < 110, 'checked after measurable deep-water oxygen use')
    await page.waitForFunction((low) => document.querySelector('progress')?.value >= low + 3, low)
    assert(await zone('industry').isVisible())
    await act('base')
    await readyRegion('industry')
    const resumedPosition = await status.locator('.drift-position').innerText()
    const coordinates = (label) => [...label.matchAll(/-?\d+/g)].map(([n]) => Number(n))
    const [beforeE,beforeN] = coordinates(departure)
    const [afterE,afterN] = coordinates(resumedPosition)
    assert(Math.hypot(afterE - beforeE, afterN - beforeN) <= 15,
      `surface position must resume near departure, not advance underwater: ${departure} → ${resumedPosition}`)
    if (!touch) await settle()
    await page.locator('[data-id=equipment][data-level="2"]').waitFor()
    assert.equal(await page.locator('[data-ledger=stock] [data-unit=electronics]').count(), touch ? 0 : 1)
    await readyRegion('city')
    await act('dive')
    await zone('city').waitFor()
    await reachStation()
    assert.match(await page.locator('.inside .stock').innerText(), /6\s*\/\s*7/)
    await room('door0', 1)
    await room('door2', 3)
    assert.equal(await control('loot-metal-parts').count(), 0, 'spent metal must not respawn after A→B→A')
    assert.equal(await control('inspect-salvage').count(), 0)
    await snapshot('06-city-returned')
    assert.deepEqual(errors, [], 'offline browser errors')
    console.log(`${tag} passed: drift A→B→A, undisclosed seabed, Lv.2 at ${deep.depth} m ×8, surface refill, preserved station and shared inventory`)
  } catch (cause) {
    throw new Error(`${tag}: ${cause.message}`, { cause })
  } finally {
    clearInterval(frameTimer)
    await recording
    await browser.close()
  }
}
