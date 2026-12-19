import assert from 'node:assert/strict'
import { cityGate } from '../src/core/regions.ts'

export async function boundNavigationTimestamps(page) {
  // Only a fallback after repeated real touch corrections fail under
  // software-render stalls. Keep real frames, controls, integrator and
  // raycasts; cap unusually long frame deltas during fine positioning.
  // Never use this during actual oxygen exhaustion, drift or settlement.
  await page.evaluate(() => {
    const native = window.requestAnimationFrame
    let active = true, previous = performance.now(), stamp = previous
    const rebase = () => {
      document.dispatchEvent(new Event('freeze'))
      document.dispatchEvent(new Event('resume'))
    }
    window.requestAnimationFrame = callback => native.call(window, t => {
      if (!active) return callback(t)
      if (t > previous) {
        stamp += Math.min(t - previous, 32)
        previous = t
      }
      callback(stamp)
    })
    window.__restoreTideNavigationClock = () => {
      active = false
      window.requestAnimationFrame = native
      delete window.__restoreTideNavigationClock
      rebase()
    }
    rebase()
  })
  return () => page.evaluate(() => window.__restoreTideNavigationClock())
}

// The idle rendering cadence differs between GPUs: holding a fixed diagonal
// may sail clean past the entrance in a long frame. Approach the actual
// landmark, recheck after releasing, and correct any overshoot with input.
export async function reachPumpEntrance(page, { touch = false } = {}) {
  const controls = { left: 'a', right: 'd', up: 'w', down: 's' }
  const cdp = touch && await page.context().newCDPSession(page)
  async function movement(name, stop) {
    if (cdp) {
      const box = await page.locator(`[data-dir=${name}]`).boundingBox()
      assert(box, `missing ${name} movement pad`)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
      })
    } else await page.keyboard.down(controls[name])
    try {
      await stop()
    } finally {
      if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      else await page.keyboard.up(controls[name])
    }
  }
  let last, restoreClock
  try {
    for (let misses = 0; misses < 15; misses++) {
      last = await page.evaluate(() => ({
        depth: Number(document.querySelector('#meters')?.textContent),
        x: (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) *
          Math.max(innerWidth / innerHeight * 18, 19),
        enter: !!document.querySelector('[data-id=enter]:enabled'),
      }))
      assert(Number.isFinite(last.x), 'diver left the water before reaching the pump')
      // The actual entrance button is the authority. Recheck after releasing
      // input; requiring a smaller rectangle can cause unnecessary tap retries.
      if (last.enter) return
      if (misses === 5 && touch) {
        restoreClock = await boundNavigationTimestamps(page)
        console.log('Pump entrance: bounded frame delays after five touch overshoots; clock restored before entering')
      }
      const axis = Math.abs(last.x - cityGate.x) > 1.15 ? 'x' : 'depth'
      const sign = last[axis] < cityGate[axis] ? 1 : -1
      const value = cityGate[axis] - sign * 0.35
      const name = axis === 'x' ? (sign > 0 ? 'right' : 'left') : (sign > 0 ? 'down' : 'up')
      try {
        await movement(name, () => page.waitForFunction(({ axis, sign, value }) => {
          if (document.querySelector('[data-id=enter]:enabled')) return true
          const actual = axis === 'x'
            ? (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) *
              Math.max(innerWidth / innerHeight * 18, 19)
            : Number(document.querySelector('#meters')?.textContent)
          return sign * (actual - value) >= 0
        }, { axis, sign, value }, { timeout: 6500 }))
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error
        // An input packet can be released at the same time as a late software
        // frame. Our controls are released in movement(); resample and try again.
      }
    }
    assert.fail(`could not stop at pump entrance: ${JSON.stringify(last)}`)
  } finally {
    try { await restoreClock?.() } finally { await cdp?.detach?.() }
  }
}
