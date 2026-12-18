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

function sameDive(expected, seen, context) {
  assert.equal(seen.scene, 'city', context)
  assert.equal(seen.depth, expected.depth, `${context}: depth changed`)
  assert.equal(seen.oxygen, expected.oxygen, `${context}: oxygen changed`)
}

function verifyResume(start, frames, context) {
  assert(start.depth >= 8.2 && start.depth < 20, `${context}: expected submerged test position`)
  assert(Number.isFinite(start.oxygen) && start.oxygen > 0)
  assert.equal(frames.length, resumeFrames)
  for (const frame of frames) {
    assert.equal(frame.scene, 'city', `${context}: unexpected rescue/scene change`)
    assert.equal(frame.depth, start.depth, `${context}: movement key held before pause was not cleared`)
    // Below 20 m, even the caution band consumes < 3.1 oxygen units per second.
    // Only actual active time since the resume event may have been charged.
    const elapsed = (frame.at - start.at) / 1000
    const consumed = start.oxygen - frame.oxygen
    assert(consumed >= -1e-6, `${context}: submerged resume unexpectedly refilled oxygen`)
    assert(consumed <= 0.15 + 3.1 * elapsed, `${context}: charged ${consumed} oxygen after ${elapsed}s active`)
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
        at: performance.now(),
      }),
      observe: (state) => {
        state.resume = probe.read()
        state.frames = []
        const sample = () => {
          state.frames.push(probe.read())
          if (state.frames.length < frameCount) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      },
      native: {},
      hidden: {},
    }
    window.diveLifecycleProbe = probe
    document.addEventListener('freeze', (event) => {
      probe.native.freeze = probe.read()
      probe.native.trustedFreeze = event.isTrusted
    })
    document.addEventListener('resume', (event) => {
      probe.native.trustedResume = event.isTrusted
      probe.observe(probe.native)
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
    await startWhileSwimming()
    const cdp = await page.context().newCDPSession(page)
    let native
    let frozen = false
    try {
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
      frozen = true
      await delay(pauseMs)
      await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      frozen = false
      await page.bringToFront()
      await page.waitForFunction((count) => window.diveLifecycleProbe.native.frames?.length >= count,
        resumeFrames, { timeout: 6000 })
      native = await page.evaluate(() => window.diveLifecycleProbe.native)
    } finally {
      if (frozen) await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      await cdp.detach()
    }
    assert.equal(native.trustedFreeze, true, 'CDP must cause a real Chromium freeze event')
    assert.equal(native.trustedResume, true, 'CDP must cause a real Chromium resume event')
    sameDive(native.freeze, native.resume, 'native freeze/resume')
    verifyResume(native.resume, native.frames, 'native freeze/resume')
    await verifyActiveAgain(native.resume, 'native freeze/resume')
    console.log('Dive lifecycle passed: Chromium CDP freeze/resume, with trusted events')
  }
  assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
  console.log('Dive lifecycle passed: simulated document visibilitychange with real animation frames')
} finally {
  await browser.close()
}
