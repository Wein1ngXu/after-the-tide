import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { preview } from './preview.mjs'

const { browser, page, click, errors } = await preview()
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
  assert.equal(seen.depth, expected.depth, `${context}: depth changed`)
  assert.equal(seen.oxygen, expected.oxygen, `${context}: oxygen changed`)
  assert.equal(seen.gateDistance, expected.gateDistance, `${context}: gate distance changed`)
  assert.deepEqual(seen.cargo, expected.cargo, `${context}: carried resources changed`)
}

function verifyResume(start, frames, context, maxRate = 3.1) {
  assert(start.depth >= 8.2 && start.depth <= 26, `${context}: expected submerged test position`)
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
        depth: Number(document.querySelector('#meters')?.textContent),
        oxygen: document.querySelector('.hud progress')?.value,
        gateDistance: Number(document.querySelector('[data-id=enter]')?.textContent.match(/([\d.]+)\s*m$/)?.[1]),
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
  for (const kind of ['visibility', 'freeze', 'pagehide']) {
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

  if (process.env.TIDE_NATIVE_FREEZE === '1') {
    await click('base')
    // preview() uses Browser.newPage() with an owned context; open a real companion
    // tab through the page so that both targets share the same Chromium context.
    const [companion] = await Promise.all([
      page.waitForEvent('popup', { timeout: 5000 }),
      page.evaluate(() => { window.open('about:blank', '_blank') }),
    ])
    await page.bringToFront()
    await click('dive')
    await swim(['d', 's'], () =>
      Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2)
    await enterRoom('enter', 0)
    await enterRoom('door0', 1)
    await click('loot-sealed-supplies')
    const dialog = page.locator('dialog[open]')
    await dialog.locator('button[value=take]').click()
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('[data-ledger=carried] [data-unit=sealed-supplies][data-count="1"]').waitFor()
    await enterRoom('door0', 0)
    const explored = await page.locator('.inside .stock').innerText()
    assert.match(explored, /2\s*\/\s*7/)
    await click('exit')

    // Swim to the right of the gate and leave space before the horizontal clamp.
    await swim(['d'], () =>
      Number(document.querySelector('[data-id=enter]')?.textContent.match(/([\d.]+)\s*m$/)?.[1]) >= 6)
    await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) === 26)
    const before = await page.evaluate(() => {
      const probe = window.diveLifecycleProbe
      // A previous synthetic freeze/resume or visibility test cannot supply native evidence.
      probe.native = { armed: true, events: [] }
      return probe.read()
    })
    assert.equal(before.depth, 26)
    assert(before.oxygen > 45)
    assert.deepEqual(before.cargo, [['sealed-supplies', 1]])
    const cdp = await page.context().newCDPSession(page)
    let native
    let frozen = false
    let heldFor
    await page.keyboard.down('d')
    try {
      // Chromium's focused-tab change must be genuine. No visibility overrides or
      // dispatchEvent here: use a second tab and CDP's actual renderer freeze.
      await companion.bringToFront()
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
      frozen = true
      const frozenAt = performance.now()
      await delay(10_000)
      heldFor = performance.now() - frozenAt
      await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      frozen = false
      await page.bringToFront()
      await page.waitForFunction(() => {
        const { hidden, freeze, resumeEvent, visible } = window.diveLifecycleProbe.native
        return hidden && freeze && resumeEvent && visible
      }, null, { polling: 40, timeout: 1200 }).catch(() => {})
      native = await page.evaluate(() => window.diveLifecycleProbe.native)
      const events = native.events.join(' → ') || '(none)'
      assert(native.hidden, `missing trusted Chromium hidden transition; events: ${events}`)
      assert(native.freeze, `missing trusted Chromium freeze; events: ${events}`)
      assert(native.resumeEvent, `missing trusted Chromium resume; events: ${events}`)
      assert(native.visible, `missing trusted Chromium visible transition; events: ${events}`)
      await page.waitForFunction((count) => window.diveLifecycleProbe.native.frames?.length >= count,
        resumeFrames, { timeout: 6000 })
      native = await page.evaluate(() => window.diveLifecycleProbe.native)
      assert(heldFor >= 9990, 'Chromium must remain frozen for at least ten seconds')
      const pausedX = xFromGate(native.freeze)
      assert(pausedX > 8 && pausedX < 16, `horizontal position must be off both clamps, got ${pausedX}`)
      assert.equal(native.freeze.depth, 26)
      assert.deepEqual(native.freeze.cargo, [['sealed-supplies', 1]])
      sameDive(native.hidden, native.freeze, 'trusted hidden → freeze')
      sameDive(native.freeze, native.resumeEvent, 'trusted native freeze → resume')
      sameDive(native.freeze, native.visible, 'trusted native freeze → visible')
      verifyResume(native.resume, native.frames, 'native freeze/resume at 26 m', 14.2)
      await page.waitForFunction((oxygen) => document.querySelector('.hud progress')?.value < oxygen - 0.25,
        native.resume.oxygen, { timeout: 6000 })
      const active = await page.evaluate(() => window.diveLifecycleProbe.read())
      assert.equal(active.depth, 26, 'post-resume movement requires a fresh key press')
      assert.equal(xFromGate(active), pausedX, 'held horizontal key leaked through native resume')
      assert.deepEqual(active.cargo, before.cargo)
      console.log(`Native Chromium lifecycle: trusted ${native.events.join(' → ')}; ${Math.round(heldFor)} ms frozen at 26 m; x≈${pausedX.toFixed(1)} m and oxygen ${native.freeze.oxygen.toFixed(3)} unchanged; cargo preserved`)
    } finally {
      if (frozen) await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      await page.keyboard.up('d')
      await cdp.detach()
      await companion.close()
    }

    await swim(['w'], () => Number(document.querySelector('#meters')?.textContent) <= 14.1)
    await swim(['a'], () => Boolean(document.querySelector('[data-id=enter]:enabled')))
    await enterRoom('enter', 0)
    assert.equal(await page.locator('.inside .stock').innerText(), explored)
    await enterRoom('door0', 1)
    assert.equal(await page.locator('[data-id=loot-sealed-supplies]').count(), 0)
    assert.equal(await page.locator('[data-ledger=carried] [data-unit=sealed-supplies]').getAttribute('data-count'), '1')
    console.log('Native Chromium lifecycle: normal controls recovered, with station discoveries and collected item preserved on reentry')
  } else {
    console.log('Native Chromium lifecycle not requested; only simulated lifecycle cases were run')
  }
  assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
  console.log('Dive lifecycle passed: simulated document visibilitychange with real animation frames')
} finally {
  await browser.close()
}
