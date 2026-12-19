import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

if (process.env.TIDE_NATIVE_FREEZE === '1') {
  await import('./native-dive-lifecycle.mjs')
} else {
  await runSimulation()
}
async function runSimulation() {
  const { preview } = await import('./preview.mjs')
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
        hidden: {},
      }
      window.diveLifecycleProbe = probe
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

    console.log('Simulation only: run again with TIDE_NATIVE_FREEZE=1 for independent raw Chrome CDP')
    assert.deepEqual(errors, [], 'browser exceptions, console errors, or failed resources')
  } finally {
    await browser.close()
  }
}
