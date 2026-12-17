import assert from 'node:assert/strict'
import { checkCount, checkRapidPeekSwitch, placeNames, touchscreenPeek, walkPumpStation } from './pump-station.mjs'
import { preview } from './preview.mjs'

const baseline = process.argv.includes('--capture-baseline')
const viewports = [
  { width: 844, height: 390, build: true, partial: true, stress: true },
  { width: 667, height: 375, build: true, partial: true },
  { width: 568, height: 320, build: true },
  { width: 640, height: 280, build: true },
]
const cargoPoint = (width, height) => ({
  // Keep the established 844×390 deck board position as the scaled ordinate.
  x: width / 2 + (28 * height) / 390,
  y: height / 2 - (5 * height) / 390,
})

async function reachGate(page) {
  const cdp = await page.context().newCDPSession(page)
  const points = await Promise.all(
    ['down', 'right'].map(async (dir, id) => {
      const { x, y, width, height } = await page.locator(`[data-dir=${dir}]`).boundingBox()
      return { x: x + width / 2, y: y + height / 2, id }
    }),
  )
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
  try {
    // Stop well inside the gate instead of at the first enabled frame.
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-id=enter]:enabled')) &&
        Number(document.querySelector('#meters')?.textContent) >= 13.2,
      null,
      { polling: 'raf', timeout: 16000 },
    )
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  }
}

async function measureNavigation(cdp) {
  // Sample both endpoints after the city has painted, not while Chromium can
  // still be presenting the last frame of the detached indoor scene.
  await cdp.send('Runtime.evaluate', {
    expression: 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
    awaitPromise: true,
  })
  const absolute = {}
  try {
    // Check actual Chromium listeners on the two persistent event targets.
    for (const target of ['window', 'document']) {
      const { result: { objectId } } = await cdp.send('Runtime.evaluate', {
        expression: target, objectGroup: 'pump-station-measurement',
      })
      const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId })
      absolute[target] = listeners.map(({ type, useCapture, passive, once }) =>
        JSON.stringify([type, useCapture, passive, once])).sort()
    }
  } finally {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'pump-station-measurement' })
  }
  await cdp.send('HeapProfiler.collectGarbage')
  return { absolute, ...(await cdp.send('Memory.getDOMCounters')) }
}

for (const { width, height, build, partial, stress } of viewports) {
  if (baseline && height > 320) continue
  const name = `phone-${width}x${height}`
  const { browser, page, shot, errors } = await preview(width, height, true)
  const tap = (id) => page.locator(`[data-id="${id}"]`).tap({ timeout: 4000 })
  const stock = () => page.locator('.stock b').innerText()
  const count = (n) => checkCount(page, n)
  const enter = page.locator('[data-id=enter]')
  const depth = () => page.locator('#meters').innerText()
  const oxygen = () => page.locator('#oxygen').innerText().then(Number)
  const deck = cargoPoint(width, height)
  try {
    if (build && !baseline) {
      assert.equal(await stock(), '80')
      if (stress) await shot('phone')
      await tap('deck')
      await tap('cargo')
      await page.touchscreen.tap(deck.x, deck.y)
      await tap('rotate')
      if (stress) await shot('phone-build')
      await tap('confirm')
      assert.equal(await stock(), '74')
    }
    await tap('dive')
    if (stress) await shot('phone-city')
    await reachGate(page)
    const atGate = await depth()
    await tap('enter')
    if (baseline) {
      await shot(`${name}-baseline-entrance`)
      await tap('exit')
      await tap('base')
      continue
    }
    await count(1)
    await checkRapidPeekSwitch(page, true)

    await shot(`${name}-entrance`)
    if (partial) {
      await tap('door1')
      await count(2)
      await shot(`${name}-first-discovery`)
      await tap('door1')
      await tap('exit')
      assert(await enter.isEnabled())
      assert.equal(await depth(), atGate)
      await tap('enter')
      await count(2)
    }
    await walkPumpStation(page, tap, {
      shot: (phase) => {
        if (phase === '05-hold-peek') return shot(`13-${name}-peek`)
        if (phase === 'upper-hold-peek' || phase === '11-upper-landing' || phase === '12-all-rooms')
          return shot(`${name}-${phase}`)
      },
      holdPeek: touchscreenPeek(page),
      tapAt: (x, y) => page.touchscreen.tap(x, y),
      priorRoom: partial ? 5 : undefined,
      testCancellation: true,
    })
    await shot(`${name}-all-rooms`)
    if (stress) await shot('phone-room')

    await tap('exit')
    assert(await enter.isEnabled())
    assert.equal(await depth(), atGate)
    {
      // Stay at the entrance with the real click path and ensure each transition runs once.
      const before = await oxygen()
      const start = Date.now()
      const cdp = stress ? await page.context().newCDPSession(page) : undefined
      try {
        const startMetrics = cdp && await measureNavigation(cdp)
        for (let i = 0; i < 20; i++) {
          await tap('enter')
          await count(placeNames.length)
          assert.equal(await page.locator('[data-id=exit]').count(), 1, `cycle ${i + 1}: exit`)
          await tap('exit')
          assert(await enter.isEnabled(), `cycle ${i + 1}: pump entrance`)
          assert.equal(await depth(), atGate, `cycle ${i + 1}: return depth`)
        }
        if (startMetrics) {
          const endMetrics = await measureNavigation(cdp)
          assert.deepEqual(endMetrics.absolute, startMetrics.absolute, 'persistent listeners changed')
          assert.equal(endMetrics.documents, startMetrics.documents, 'document count changed')
          assert(endMetrics.nodes <= startMetrics.nodes + 64,
            `DOM node count grew from ${startMetrics.nodes} to ${endMetrics.nodes} after collection`)
        }
      } finally {
        await cdp?.detach()
      }
      assert(await oxygen() <= before, 'oxygen unexpectedly increased while underwater')
      assert(Date.now() - start < 60_000, 'continuous transitions became unresponsive')
    }
    if (build) {
      await tap('base')
      assert.equal(await stock(), '74')
      await tap('deck')
      await tap('remove')
      await page.touchscreen.tap(deck.x, deck.y)
      await tap('confirm')
      assert.equal(await stock(), '80')
    }
    assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
    console.log(`${name} passed: two floors, seven rooms, hold/release/touchcancel peek, base building returned intact and dismantled, 20 further reentries`)
  } catch (cause) {
    throw new Error(`${name}: ${cause.message}`, { cause })
  } finally {
    await browser.close()
  }
}
