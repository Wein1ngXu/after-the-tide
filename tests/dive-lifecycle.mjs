import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { preview } from './preview.mjs'

const nativeMode = process.env.TIDE_NATIVE_FREEZE === '1'
if (nativeMode && process.env.TIDE_NATIVE_CHROME) {
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE = process.env.TIDE_NATIVE_CHROME
}
// Each invocation launches a new browser process and a fresh Playwright profile.
const desktop = process.platform === 'win32' || process.platform === 'darwin' ||
  Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
const headless = !nativeMode || !desktop
const { browser, page, click, errors } = await preview(1280, 800, false, { headless, nativeLifecycle: nativeMode })
const pauseMs = 1750
const resumeFrames = 4

async function startWhileSwimming() {
  await click('dive')
  await page.keyboard.down('s')
  await page.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) >= 8.2)
}

async function swim(keys, until) {
  for (const key of keys) await page.keyboard.down(key)
  try {
    await page.waitForFunction(until, null, { timeout: 12000 })
  } finally {
    for (const key of [...keys].reverse()) await page.keyboard.up(key)
  }
}

async function enterRoom(action, room) {
  await click(action)
  await page.locator(`[aria-current=location][data-room="${room}"]`).waitFor({ timeout: 4000 })
}

// Horizontal position inferred at HUD precision from the displayed Euclidean
// distance to the gate at (4, 14). The test intentionally stays right of it.
function xFromGate(snapshot) {
  assert(Number.isFinite(snapshot.gateDistance), 'the gate HUD must report its distance')
  return 4 + Math.sqrt(Math.max(0, snapshot.gateDistance ** 2 - (snapshot.depth - 14) ** 2))
}

function sameDive(expected, seen, context) {
  assert.equal(seen.scene, 'city', context)
  assert.equal(seen.region, expected.region, `${context}: region changed`)
  assert.equal(seen.depth, expected.depth, `${context}: depth changed`)
  assert.equal(seen.oxygen, expected.oxygen, `${context}: oxygen changed`)
  assert.equal(seen.gateDistance, expected.gateDistance, `${context}: gate distance changed`)
  assert.deepEqual(seen.cargo, expected.cargo, `${context}: carried resources changed`)
}

function verifyResume(start, frames, context, maxRate = 3.1) {
  assert(start.depth >= 8.2 && start.depth <= 46, `${context}: expected submerged test position`)
  assert(Number.isFinite(start.oxygen) && start.oxygen > 0)
  assert.equal(frames.length, resumeFrames)
  for (const frame of frames) {
    assert.equal(frame.scene, 'city', `${context}: unexpected rescue/scene change`)
    assert.equal(frame.depth, start.depth, `${context}: movement key held before pause was not cleared`)
    assert.equal(frame.gateDistance, start.gateDistance, `${context}: horizontal key held before pause was not cleared`)
    assert.deepEqual(frame.cargo, start.cargo, `${context}: carried resources changed`)
    // Only actual active time since the resume event may have been charged.
    const elapsed = (frame.at - start.at) / 1000
    const consumed = start.oxygen - frame.oxygen
    assert(consumed >= -1e-6, `${context}: submerged resume unexpectedly refilled oxygen`)
    assert(consumed <= 0.15 + maxRate * elapsed, `${context}: charged ${consumed} oxygen after ${elapsed}s active`)
  }
}

async function verifyActiveAgain(resume, context) {
  await page.waitForFunction(({ oxygen }) => document.querySelector('.hud progress')?.value < oxygen - 0.25,
    resume, { timeout: 6000 })
  const atRest = await page.evaluate(() => window.diveLifecycleProbe.read())
  assert.equal(atRest.depth, resume.depth, `${context}: held movement leaked through resume`)

  // The original physical key release happens only after the stale-input assertion.
  await page.keyboard.up('s')
  await page.keyboard.down('s')
  try {
    await page.waitForFunction((depth) => Number(document.querySelector('#meters')?.textContent) >= depth + 0.5,
      atRest.depth, { timeout: 6000 })
  } finally {
    await page.keyboard.up('s')
  }
}

try {
  await page.evaluate((frameCount) => {
    const probe = {
      read: () => ({
        scene: document.body.className,
        region: document.body.dataset.region,
        visibility: document.visibilityState,
        depth: Number(document.querySelector('#meters')?.textContent),
        oxygen: document.querySelector('.hud progress')?.value,
        gateDistance: Number(document.querySelector('[data-id=enter], [data-id=inspect-cache]')?.textContent.match(/([\d.]+)\s*m$/)?.[1]),
        cargo: [...document.querySelectorAll('[data-ledger=carried] [data-unit]')]
          .map((node) => [node.dataset.unit, Number(node.dataset.count)]),
        at: performance.now(),
      }),
      observe: (state) => {
        state.resume = probe.read()
        const frames = state.frames = []
        const sample = () => {
          frames.push(probe.read())
          if (frames.length < frameCount) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      },
      native: {},
      hidden: {},
    }
    window.diveLifecycleProbe = probe
    const nativeEvent = (event, kind) => {
      if (!event.isTrusted || !probe.native.armed) return
      probe.native.events.push(kind)
      probe.native[kind] = probe.read()
    }
    document.addEventListener('visibilitychange', (event) => {
      nativeEvent(event, document.hidden ? 'hidden' : 'visible')
      if (!document.hidden && event.isTrusted && probe.native.resumeEvent) probe.observe(probe.native)
    })
    document.addEventListener('freeze', (event) => nativeEvent(event, 'freeze'))
    document.addEventListener('resume', (event) => {
      nativeEvent(event, 'resumeEvent')
      if (!document.hidden && event.isTrusted && probe.native.resumeEvent) probe.observe(probe.native)
    })
  }, resumeFrames)

  // The app guards are exercised while the real browser's animation
  // frames continue. This catches unwanted game ticks, not just a browser
  // that happened to stop rendering while frozen. OS tab/window behavior
  // is separate; on compatible Chrome builds, run the trusted CDP case too.
  if (!nativeMode) for (const kind of ['visibility', 'freeze', 'pagehide']) {
    if (kind !== 'visibility') await click('base')
    await startWhileSwimming()
    const before = await page.evaluate((kind) => {
      const probe = window.diveLifecycleProbe
      const visibility = { hidden: true, visibilityState: 'hidden' }
      const originals = Object.keys(visibility).map((key) => [key, Object.getOwnPropertyDescriptor(document, key)])
      if (kind === 'visibility') {
        for (const [key, value] of Object.entries(visibility)) {
          Object.defineProperty(document, key, { value, configurable: true })
        }
        document.dispatchEvent(new Event('visibilitychange'))
      } else if (kind === 'freeze') document.dispatchEvent(new Event('freeze'))
      else window.dispatchEvent(new Event('pagehide'))

      let paused = true
      probe.hideFrames = 0
      probe.hidden = {}
      probe.restoreVisibility = () => {
        paused = false
        if (kind === 'visibility') {
          for (const [key, original] of originals) {
            if (original) Object.defineProperty(document, key, original)
            else delete document[key]
          }
          document.dispatchEvent(new Event('visibilitychange'))
        } else if (kind === 'freeze') document.dispatchEvent(new Event('resume'))
        else window.dispatchEvent(new Event('pageshow'))
        probe.observe(probe.hidden)
      }
      const tick = () => {
        if (!paused) return
        probe.hideFrames++
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      return probe.read()
    }, kind)
    await delay(pauseMs)
    const during = await page.evaluate(() => {
      const probe = window.diveLifecycleProbe
      return { snapshot: probe.read(), frames: probe.hideFrames }
    })
    assert(during.frames >= resumeFrames, 'the browser must keep producing real frames')
    sameDive(before, during.snapshot, `simulated ${kind}`)
    await page.evaluate(() => window.diveLifecycleProbe.restoreVisibility())
    await page.waitForFunction((count) => window.diveLifecycleProbe.hidden.frames?.length >= count,
      resumeFrames, { timeout: 6000 })
    const restored = await page.evaluate(() => window.diveLifecycleProbe.hidden)
    sameDive(before, restored.resume, `simulated ${kind} restore`)
    verifyResume(restored.resume, restored.frames, `simulated ${kind}`)
    await verifyActiveAgain(restored.resume, `simulated ${kind}`)
    console.log(`Dive lifecycle passed: simulated ${kind} with real Chromium animation frames`)
  }

  if (nativeMode) {
    const dialog = page.locator('dialog[open]')
    async function take(action) {
      await click(action)
      await dialog.locator('button[value=take]').click()
      await dialog.waitFor({ state: 'hidden' })
    }
    async function stock(id) {
      const unit = page.locator(`[data-ledger=stock] [data-unit="${id}"]`)
      return await unit.count() ? Number(await unit.getAttribute('data-count')) : 0
    }
    async function station() {
      await swim(['d', 's'], () =>
        Boolean(document.querySelector('[data-id=enter]:enabled')) &&
        Number(document.querySelector('#meters')?.textContent) >= 13.2)
      await enterRoom('enter', 0)
    }

    // Same browser context / real sibling tab, separate from simulation mode's
    // fresh process and profile. Use browser-level activation rather than popup
    // focus heuristics (a popup can live in another visible window).
    const companion = await page.context().newPage()
    await companion.goto('about:blank')
    const browserCdp = await browser.newBrowserCDPSession()
    async function targetId(tab) {
      const session = await tab.context().newCDPSession(tab)
      try {
        const { targetInfo } = await session.send('Target.getTargetInfo')
        return targetInfo.targetId
      } finally {
        await session.detach()
      }
    }
    const gameId = await targetId(page)
    const companionId = await targetId(companion)
    assert.notEqual(gameId, companionId)
    const activate = (targetId) => browserCdp.send('Target.activateTarget', { targetId })
    await activate(gameId)
    await page.waitForFunction(() => document.visibilityState === 'visible')
    console.log(`Native Chromium request: ${browser.version()}; mode=${headless ? 'headless' : 'headed'}; distinct CDP game and sibling tabs`)

    async function freezeDive(region, target, maxRate, expectedCargo) {
      await page.waitForFunction((target) => Number(document.querySelector('#meters')?.textContent) === target, target)
      const before = await page.evaluate(() => {
        const probe = window.diveLifecycleProbe
        probe.native = { armed: true, events: [] }
        return probe.read()
      })
      assert.equal(before.region, region)
      assert.equal(before.depth, target)
      assert.equal(before.visibility, 'visible')
      assert(before.oxygen > 32)
      assert.deepEqual(before.cargo, expectedCargo)
      const cdp = await page.context().newCDPSession(page)
      let frozen = false
      await page.keyboard.down('d')
      try {
        await cdp.send('Page.enable')
        await activate(companionId)
        // CDP itself can perform WasHidden before freezing. Do not require a
        // pre-freeze hidden event from tab activation; that deadlocks the test
        // on Chrome configurations which only hide at SetWebLifecycleState.
        // The game still must receive a trustworthy hidden event before freeze.
        await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
        frozen = true
        const frozenAt = performance.now()
        // Inspector evaluation normally still works when renderer work is
        // frozen. If it replies, fail immediately on silent CDP no-ops so
        // real-time oxygen drain cannot prevent the second region diagnostic.
        // If the renderer does not answer while frozen, keep the full hold and
        // require all trusted event samples after resumption.
        await delay(350)
        const inspectorSample = await Promise.race([
          cdp.send('Runtime.evaluate', {
            expression: 'JSON.stringify(window.diveLifecycleProbe.native.events)',
            returnByValue: true,
          }).then(({ result }) => result.value).catch(() => undefined),
          delay(450).then(() => undefined),
        ])
        if (typeof inspectorSample === 'string' && JSON.parse(inspectorSample).length === 0) {
          throw new Error(`${region}: CDP freeze acknowledged but native events: (none)`)
        }
        await delay(Math.max(0, 10_050 - (performance.now() - frozenAt)))
        assert(performance.now() - frozenAt >= 10_000)
        await cdp.send('Page.setWebLifecycleState', { state: 'active' })
        frozen = false
        await activate(gameId)
        await page.waitForFunction((count) => window.diveLifecycleProbe.native.frames?.length >= count,
          resumeFrames, { polling: 40, timeout: 5000 }).catch(() => {})
        const native = await page.evaluate(() => window.diveLifecycleProbe.native)
        const events = native.events.join(' → ') || '(none)'
        assert(native.hidden && native.freeze && native.resumeEvent && native.visible,
          `${region}: incomplete trusted Chromium events: ${events}`)
        const order = ['hidden', 'freeze', 'resumeEvent', 'visible'].map((name) => native.events.indexOf(name))
        assert(order.every((index, i) => !i || index > order[i - 1]), `${region}: unexpected event order: ${events}`)
        assert.equal(native.hidden.visibility, 'hidden')
        assert.equal(native.freeze.visibility, 'hidden')
        assert.equal(native.visible.visibility, 'visible')
        assert(native.resumeEvent.at - native.freeze.at >= 10_000,
          `${region}: browser freeze/resume samples are less than 10 seconds apart`)
        assert(Number.isFinite(native.freeze.gateDistance))
        if (region === 'city') assert(xFromGate(native.freeze) > 8 && xFromGate(native.freeze) < 16)
        sameDive(native.hidden, native.freeze, `${region}: hidden → freeze`)
        sameDive(native.freeze, native.resumeEvent, `${region}: freeze → resume`)
        sameDive(native.freeze, native.visible, `${region}: freeze → visible`)
        verifyResume(native.resume, native.frames ?? [], `${region}: native freeze/resume at ${target} m`, maxRate)
        const active = await page.waitForFunction(({ oxygen }) => {
          const current = window.diveLifecycleProbe.read()
          return current.oxygen < oxygen - 0.25 && current
        }, native.resume, { timeout: 4000 }).then((value) => value.jsonValue())
        assert.equal(active.region, region)
        assert.equal(active.depth, target)
        assert.equal(active.gateDistance, native.freeze.gateDistance, 'stale horizontal input leaked')
        assert.deepEqual(active.cargo, before.cargo)
        console.log(`Native Chromium ${region}: trusted ${events}; ${Math.round(native.resumeEvent.at - native.freeze.at)} ms at ${target} m, position/oxygen/cargo unchanged`)
      } finally {
        if (frozen) await cdp.send('Page.setWebLifecycleState', { state: 'active' })
        await activate(gameId)
        await page.keyboard.up('d')
        await cdp.detach()
      }
    }
    const nativeFailures = []
    async function tryNative(region, target, maxRate, cargo) {
      try {
        await freezeDive(region, target, maxRate, cargo)
        return true
      } catch (error) {
        nativeFailures.push(error)
        console.error(`Native Chromium ${region} at ${target} m FAILED: ${error.message}`)
      }
    }
    try {
      await click('dive')
      await station()
      await enterRoom('door0', 1)
      await take('loot-sealed-supplies')
      await enterRoom('door0', 0)
      const explored = await page.locator('.inside .stock').innerText()
      assert.match(explored, /2\s*\/\s*7/)
      await click('exit')
      await swim(['d'], () => Number(document.querySelector('[data-id=enter]')?.textContent.match(/([\d.]+)\s*m$/)?.[1]) >= 6)
      await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) === 26)
      await tryNative('city', 26, 14.2, [['sealed-supplies', 1]])
      await swim(['w'], () => Number(document.querySelector('#meters')?.textContent) <= 14.1)
      await swim(['a'], () => Boolean(document.querySelector('[data-id=enter]:enabled')))
      await enterRoom('enter', 0)
      assert.equal(await page.locator('.inside .stock').innerText(), explored)
      await enterRoom('door0', 1)
      assert.equal(await page.locator('[data-id=loot-sealed-supplies]').count(), 0)

      await enterRoom('door2', 3)
      await take('loot-metal-parts')
      await enterRoom('door2', 1)
      await enterRoom('door0', 0)
      await enterRoom('door1', 5)
      await enterRoom('stairs', 6)
      await enterRoom('door3', 2)
      await take('loot-electronics')
      await enterRoom('door3', 6)
      await enterRoom('stairs', 5)
      await enterRoom('door1', 0)
      await click('exit')
      await click('base')
      await dialog.locator('button[value=close]').click()
      assert.equal(await stock('sealed-supplies'), 1)
      assert.equal(await stock('metal-parts'), 2)
      assert.equal(await stock('electronics'), 1)
      await click('equipment')
      await dialog.locator('[data-id=upgrade-equipment]').click()
      await dialog.locator('button[value=close]').click()
      await page.locator('.drift-status[data-region=industry]').waitFor({ timeout: 55000 })
      await click('dive')
      await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) >= 34.8)
      await take('inspect-cache')
      await swim(['d'], () => Number(document.querySelector('[data-id=inspect-cache]')?.textContent.match(/([\d.]+)\s*m$/)?.[1]) >= 4)
      await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) === 46)
      const industryFrozen = await tryNative('industry', 46, 21.0, [['electronics', 1]])
      if (industryFrozen) {
        await swim(['w'], () => Number(document.querySelector('#meters')?.textContent) <= 35.1)
        await swim(['a'], () => Boolean(document.querySelector('[data-id=inspect-cache]:enabled')))
        await click('inspect-cache')
        assert.match(await dialog.innerText(), /已搜空/)
        assert.equal(await page.locator('[data-ledger=carried] [data-unit=electronics]').getAttribute('data-count'), '1')
        await dialog.getByRole('button', { name: '知道了' }).click()
      }
      assert.equal(await stock('electronics'), 0, 'B cargo must not reach inventory before return')
      await click('base')
      await dialog.locator('button[value=close]').click()
      assert.equal(await stock('electronics'), 1, 'B cargo settled once on safe return')
      assert.equal(await stock('sealed-supplies'), 1, 'B settlement did not duplicate A cargo')
      assert.equal(await page.locator('[data-ledger=carried]').count(), 0)
      await click('dive')
      await click('base')
      assert.equal(await stock('electronics'), 1, 'next empty return must not settle B cargo again')
      assert.equal(await stock('sealed-supplies'), 1)
      if (nativeFailures.length) {
        throw new AggregateError(nativeFailures, `Native Chromium failed in ${nativeFailures.length}/2 attempted regions`)
      }
      console.log('Native Chromium both regions: prior exploration and collected items preserved after normal controls resumed')
    } finally {
      await browserCdp.detach()
      await companion.close()
    }
  } else {
    console.log('Simulation only: run again with TIDE_NATIVE_FREEZE=1 for an independent native Chromium process')
  }
  assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
} finally {
  await browser.close()
}
