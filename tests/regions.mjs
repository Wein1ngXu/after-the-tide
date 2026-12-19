import assert from 'node:assert/strict'
import { surfaceDepth } from '../src/core/dive-risk.ts'
import { preview } from './preview.mjs'
import { mkdir } from 'node:fs/promises'

// Deterministic timing evidence, separate from the browser/game checks below.
const simulationInterval = 1000 / 45
for (const hz of [60, 90, 120, 144, 240]) {
  const displayInterval = 1000 / hz
  const frames = Array.from({ length: 12 }, (_, i) => (i + 1) * displayInterval)
  const firstSimulation = frames.findIndex(time => time + 1e-9 >= simulationInterval)
  assert(firstSimulation >= 0, `${hz} Hz schedule must contain a simulation update`)
  const tick = frames[firstSimulation]
  assert(tick >= simulationInterval - 1e-9 && tick < simulationInterval + displayInterval)
  if (hz >= 120) assert(firstSimulation >= 2, 'two display frames must not be treated as a simulation update')
  console.log(`Frame sequence model ${hz} Hz: next 45Hz-gated simulation update after ${firstSimulation + 1} display frames (${tick.toFixed(2)} ms)`)
}

const failures = []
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

  async function holdSwim(dirs, whileHeld) {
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
      return await whileHeld()
    } finally {
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await cdp.detach()
      } else {
        for (const dir of dirs) await page.keyboard.up(keys[dir])
      }
    }
  }

  const swim = (dirs, until, arg) => holdSwim(dirs, () =>
    page.waitForFunction(until, arg, { timeout: 12000, polling: 'raf' }))
  const depth = () => page.locator('#meters').innerText().then(Number)
  const atDepth = (meters, dir = 'down') => swim([dir], ({ meters, dir }) => {
    const current = Number(document.querySelector('#meters')?.textContent)
    return dir === 'down' ? current >= meters : current <= meters
  }, { meters, dir })
  const diveState = () => page.evaluate(() => {
    const tank = document.querySelector('.hud progress')
    return {
      depth: Number(document.querySelector('#meters')?.textContent),
      oxygen: tank?.value,
      capacity: tank?.max,
      guide: document.querySelector('#guide')?.textContent,
      region: document.body.dataset.region,
      x: document.body.style.getPropertyValue('--diverX'),
    }
  })

  async function room(action, id) {
    await act(action)
    await page.locator(`[aria-current=location][data-room="${id}"]`).waitFor({ timeout: 4500 })
  }

  async function reachStation(capture) {
    await swim(['right', 'down'], () => Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2)
    if (capture) await snapshot(capture)
    await room('enter', 0)
  }

  async function collect(id, count) {
    await act(touch ? 'inspect-salvage' : `loot-${id}`)
    await activate(dialog.locator('button[value=take]'))
    await page.locator(`.salvage-ledger[data-ledger=carried] [data-unit="${id}"][data-count="${count}"]`).waitFor()
  }

  async function cabinetLayout(targets) {
    // Poll the actual rendered frames while swimming continuously. Waiting for
    // a target and then sending a separate touch-end is too coarse at 6m/s.
    const measurePass = (direction) => holdSwim([direction], () => page.evaluate(({ targets, direction }) => new Promise((resolve) => {
      const intersect = (a, b) => a && b &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
      function rect(node) {
        if (!node || !node.getClientRects().length || getComputedStyle(node).visibility !== 'visible') return null
        const b = node.getBoundingClientRect()
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }
      }
      function measure(depth) {
        const button = document.querySelector('button[data-id=inspect-cache]')
        const area = rect(button)
        const siteMark = rect(document.querySelector('.marker i'))
        const body = getComputedStyle(document.body)
        const px = (property, dimension) => {
          const value = body.getPropertyValue(property).trim()
          return parseFloat(value) * (value.endsWith('%') ? dimension / 100 : 1)
        }
        const x = px('--diverX', innerWidth), y = px('--diverY', innerHeight)
        const m = innerHeight / 36
        const diver = Number.isFinite(x) && Number.isFinite(y)
          ? { left: x - 1.35 * m, right: x + 1.35 * m, top: y - 0.66 * m, bottom: y + 0.46 * m }
          : null
        const blocks = Object.fromEntries([
          ['diver', diver],
          ...[...document.querySelectorAll('.hud, .scale > span, .safety-tick, .pad button, .city [data-ledger=carried], .city [data-id=base]')]
            .map((node, i) => [node.dataset.dir || node.dataset.mark || node.className || `hud-${i}`, rect(node)]),
        ])
        const overlaps = Object.entries(blocks).filter(([, other]) => intersect(area, other)).map(([name]) => name)
        const center = area && document.elementFromPoint((area.left + area.right) / 2, (area.top + area.bottom) / 2)
        return { depth, area, siteMark, overlaps, blocks, diver: !!diver,
          hit: !!center && button.contains(center), enabled: button && !button.disabled }
      }
      const samples = targets.map(() => null)
      const violations = []
      let timeout
      const observer = new MutationObserver(check)
      function finish() {
        clearTimeout(timeout)
        observer.disconnect()
        resolve({ samples, violations })
      }
      function check() {
        const depth = Number(document.querySelector('#meters')?.textContent)
        if (depth >= targets[0] - 0.2 && depth <= targets.at(-1) + 0.42 &&
          document.querySelector('[data-id=inspect-cache]:enabled')) {
          const frame = measure(depth)
          if (frame.overlaps.length) violations.push({
            depth, cabinet: frame.area,
            overlaps: Object.fromEntries(frame.overlaps.map((name) => [name, frame.blocks[name]])),
          })
          for (const [i, target] of targets.entries()) {
            if (!samples[i] || Math.abs(depth - target) < Math.abs(samples[i].depth - target))
              samples[i] = frame
          }
        }
        const endReached = direction === 'up' ? depth < targets[0] - 0.18 : depth >= targets.at(-1) + 0.18
        if (endReached) finish()
      }
      timeout = setTimeout(finish, 8000)
      observer.observe(document.querySelector('#meters'), { childList: true, subtree: true, characterData: true })
      check()
    }), { targets, direction }))

    // Geometry only: severe software-render stalls can move >1 m in one
    // real frame and skip an entire required depth window. Leave real RAF
    // callbacks/rendering and real input active, but supply bounded frame
    // timestamps during this scan. Physics, oxygen and position are not set
    // directly. Reset the game's clock through its lifecycle boundary and
    // restore the genuine timestamp source before testing oxygen/recovery.
    await page.evaluate(() => {
      const nativeRaf = window.requestAnimationFrame
      let active = true
      let prior = performance.now()
      let simulated = prior
      window.requestAnimationFrame = (callback) => nativeRaf.call(window, (frameTime) => {
        if (!active) return callback(frameTime)
        if (frameTime > prior) {
          simulated += Math.min(frameTime - prior, 32)
          prior = frameTime
        }
        callback(simulated)
      })
      window.__restoreCabinetScanClock = () => {
        active = false
        window.requestAnimationFrame = nativeRaf
        delete window.__restoreCabinetScanClock
        document.dispatchEvent(new Event('freeze'))
        document.dispatchEvent(new Event('resume'))
      }
    })
    try {
      const report = await measurePass('down')
      const eligible = (frame, i) => frame && Math.abs(frame.depth - targets[i]) <= 0.4
      // Heavy WebGL frames can jump past a rounded depth. When that happens,
      // sample additional actual passes instead of relaxing any layout assertion.
      for (const dir of ['up', 'down', 'up', 'down', 'up', 'down']) {
        if (report.samples.every(eligible)) break
        const alternate = await measurePass(dir)
        report.violations.push(...alternate.violations)
        alternate.samples.forEach((frame, i) => {
          if (frame && (!report.samples[i] ||
            Math.abs(frame.depth - targets[i]) < Math.abs(report.samples[i].depth - targets[i]))) {
            report.samples[i] = frame
          }
        })
      }
      assert.deepEqual(report.violations, [], 'cabinet control overlaps during approach')
      for (const [i, target] of targets.entries()) {
        const measured = report.samples[i]
        assert(measured && Math.abs(measured.depth - target) <= 0.4,
          `no rendered cabinet frame near ${target} m: ${JSON.stringify(measured)}`)
        assert(measured.enabled && measured.hit && measured.area?.width >= 44 &&
          measured.area.height >= 44, `cache target must be independently usable at ${measured.depth} m`)
        assert(measured.area.left >= -0.5 && measured.area.top >= -0.5 &&
          measured.area.right <= width + 0.5 && measured.area.bottom <= height + 0.5)
        assert(measured.siteMark?.width > 0 && measured.siteMark.height > 0 &&
          measured.siteMark.left >= -0.5 && measured.siteMark.right <= width + 0.5 &&
          measured.siteMark.top >= -0.5 && measured.siteMark.bottom <= height + 0.5, 'cabinet world marker is clipped')
        assert(measured.diver, 'camera failed to publish the diver projection')
      }
      if (!touch || height === 280) await snapshot('04c-cabinet-approach-active')
      return report.samples.map(({ depth }) => depth)
    } finally {
      await page.evaluate(() => window.__restoreCabinetScanClock?.())
    }
  }

  async function confirmNoMovementDuringInspect() {
    await holdSwim(touch ? ['down', 'right'] : ['down'], async () => {
      // Open by the game's actual E shortcut while a physical direction
      // remains held; this covers stale keyboard and multitouch input.
      await page.waitForFunction(() => document.querySelector('[data-id=inspect-cache]:enabled') &&
        Number(document.querySelector('#meters')?.textContent) >= 33, null, { timeout: 4000 })
      await page.keyboard.press('e')
      await dialog.locator('[value=take]').waitFor({ timeout: 4000 })
      const before = await diveState()
      await page.waitForTimeout(1150)
      const during = await diveState()
      assert.equal(during.region, 'industry')
      assert.equal(during.depth, before.depth, 'held movement must be cleared at modal open')
      assert.equal(during.x, before.x, 'held horizontal touch must be cleared at modal open')
      assert(during.oxygen < before.oxygen - 0.5, 'oxygen must continue running with the modal open')
      if (!touch) await snapshot('04c-cabinet-inspect')
      // Do not synthesize another touch gesture while the original CDP
      // fingers are still down: Escape dismisses a real native modal.
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await page.waitForTimeout(420)
      const closed = await diveState()
      assert.equal(closed.depth, before.depth, 'stale input moved the diver after cancel')
      assert.equal(closed.x, before.x, 'stale horizontal touch moved the diver after cancel')
      return closed.depth
    })
  }

  async function visibleReceipt(kind, kept, lost, recovery) {
    const receipt = page.locator(`.return-receipt[data-return="${kind}"]`)
    await receipt.waitFor({ timeout: 35_000 })
    for (const [group, expected] of [['kept', kept], ['lost', lost]]) {
      const units = await receipt.locator(`[data-receipt="${group}"] [data-unit]`).evaluateAll((rows) =>
        rows.map((row) => [row.dataset.unit, Number(row.dataset.count)]))
      assert.equal(units.length, Object.keys(expected).length, `${kind} ${group} rows`)
      assert.deepEqual(Object.fromEntries(units), expected, `${kind} ${group} quantities`)
    }
    if (recovery) assert.match(await receipt.locator('[data-recovery]').innerText(), recovery)
    else assert.equal(await receipt.locator('[data-recovery]').count(), 0, 'no loss must not show a recovery message')
  }

  async function surfaceWithRecovery(capture) {
    const result = await swim(['up'], () => {
      const tank = document.querySelector('.hud progress')
      return document.querySelector('#guide')?.textContent.includes('海面补氧中') &&
        { oxygen: tank?.value, capacity: tank?.max }
    })
    const before = await result.jsonValue()
    assert(before.oxygen < before.capacity - 2, 'expected dive oxygen use before refill')
    await page.waitForFunction((goal) => document.querySelector('.hud progress')?.value >= goal,
      Math.max(before.oxygen + 2, before.capacity * 0.26), { timeout: 5000 })
    assert(!(await page.locator('#low-oxygen').isVisible()), 'low-oxygen banner must clear after refilling')
    if (capture) await snapshot(capture)
  }

  async function verifyLowOxygenSurfaceFrame() {
    // Use the full-precision rendered diver only near the surface, where the
    // camera is unshifted. The one-decimal depth label can show 0.2 above
    // the actual refill boundary. MutationObserver samples the committed HUD
    // in the very same frame, rather than waiting until the guide is correct.
    // Projection inversion can introduce a few ULPs at the same boundary.
    const boundary = surfaceDepth + 1e-7
    const surface = await holdSwim(['up'], () => page.evaluate((boundary) => new Promise((resolve) => {
      const meters = document.querySelector('#meters')
      const tank = document.querySelector('.hud progress')
      const guide = document.querySelector('#guide')
      const warning = document.querySelector('#low-oxygen')
      const sample = () => ({
        depth: parseFloat(document.body.style.getPropertyValue('--diverY')) * 36 / 100 - 6,
        oxygen: tank.value,
        guide: guide.textContent,
        warning: !warning.hidden,
        warningText: warning.textContent,
      })
      let prior = sample()
      let first
      let deadline
      const finish = (result) => {
        clearTimeout(deadline)
        observer.disconnect()
        resolve(result)
      }
      const observer = new MutationObserver(() => {
        const current = sample()
        if (first) {
          // The game updates at up to 45 Hz, independent of the browser's
          // display refresh. A different oxygen value marks an actual
          // simulation update; counting animation frames cannot do that.
          if (current.oxygen !== first.oxygen) {
            // Hold this real committed frame only for the screenshot.
            // Browser capture latency must not move it out of low oxygen.
            if (current.oxygen < tank.max * 0.25) document.dispatchEvent(new Event('freeze'))
            finish({ first, second: current })
          }
          return
        }
        if (current.depth <= boundary) {
          first = { ...current, tank: tank.max, prior }
          clearTimeout(deadline)
          deadline = setTimeout(() => finish({ first, second: null }), 2000)
          return
        }
        prior = current
      })
      deadline = setTimeout(() => finish(null), 12_000)
      observer.observe(meters, { childList: true, subtree: true, characterData: true })
      observer.observe(tank, { attributes: true, attributeFilter: ['value'] })
    }), boundary))
    assert(surface, 'did not reach the surface on the real low-oxygen ascent')
    const { first, second } = surface
    assert(first.prior.depth > boundary && first.depth <= boundary, 'measure the first surface frame')
    assert(first.oxygen > 0 && first.oxygen < first.tank * 0.25, 'first surface frame must still be low oxygen')
    assert.match(first.prior.guide, /低氧警告/)
    assert.match(first.guide, /海面补氧中/)
    if (first.warning) assert.doesNotMatch(first.warningText, /上浮/, 'surface HUD cannot instruct the player to ascend again')
    assert(second, 'surface reached but no distinct oxygen update was committed')
    assert(second.depth <= boundary, 'the refill sample must remain in the surface band')
    assert(second.oxygen > first.oxygen, 'real replenishment must begin on the surface')
    try {
      assert(second.oxygen < first.tank * 0.25, 'low-oxygen surface evidence must be below 25%')
      const capture = await diveState()
      assert.equal(capture.oxygen, second.oxygen, 'screenshot must preserve the checked low-oxygen surface frame')
      await snapshot('05c0-surface-low-oxygen')
    } finally {
      await page.evaluate(() => document.dispatchEvent(new Event('resume')))
    }
    // Redive immediately before the tank leaves the low-oxygen range. Read
    // the condition before releasing the input, not after another round trip.
    const redive = await swim(['down'], () => {
      const tank = document.querySelector('.hud progress')
      if (Number(document.querySelector('#meters')?.textContent) < 0.8) return false
      return {
        fraction: tank.value / tank.max,
        guide: document.querySelector('#guide')?.textContent,
        warning: !document.querySelector('#low-oxygen').hidden,
      }
    })
    const under = await redive.jsonValue()
    assert(under.fraction < 0.25, 'redive must exercise the low-oxygen branch')
    assert.match(under.guide, /低氧警告/)
    assert(under.warning)
    console.log(`${tag}: first surface frame at ${first.depth.toFixed(3)} m used refill at ${(100 * first.oxygen / first.tank).toFixed(1)}% oxygen; refill rose to ${(100 * second.oxygen / first.tank).toFixed(1)}%; low-oxygen warning restored on redive at ${(100 * under.fraction).toFixed(1)}%`)
  }

  async function reachCabinet() {
    // Use the real dive controls and verify range after releasing. A loaded
    // WebGL frame may carry the diver past the first enabled sample before
    // the touch-end reaches the browser, in either direction.
    const half = Math.max(width / height * 18, 19)
    let last
    for (let attempt = 0; attempt < 10; attempt++) {
      assert(await zone('industry').isVisible(), 'cannot approach cabinet outside industrial dive')
      const current = await diveState()
      const x = (parseFloat(current.x) / 50 - 1) * half
      last = { x, depth: current.depth }
      if (Math.abs(x + 8) > 1.1) {
        const sign = x < -8 ? 1 : -1
        await swim([sign > 0 ? 'right' : 'left'], ({ half, sign }) => {
          const projected = parseFloat(document.body.style.getPropertyValue('--diverX'))
          return ((projected / 50 - 1) * half + 8) * sign >= -0.5
        }, { half, sign })
      } else if (Math.abs(current.depth - 35) > 1.1) {
        const goingDown = current.depth < 35
        await atDepth(goingDown ? 34.5 : 35.5, goingDown ? 'down' : 'up')
      } else if (await control('inspect-cache').isEnabled({ timeout: 1500 })) {
        return
      }
    }
    assert.fail(`cabinet not actionable at rest: ${JSON.stringify(last)}`)
  }

  async function collectCabinet(repeat) {
    await act('inspect-cache')
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /电子元件\s*×\s*1/)
    const take = dialog.locator('button[value=take]')
    if (repeat) {
      await take.evaluate(button => { button.click(); button.click() })
    } else {
      await activate(take)
    }
    await dialog.waitFor({ state: 'hidden' })
    const load = page.locator('[data-ledger=carried] [data-unit=electronics]')
    await load.waitFor()
    assert.equal(await load.getAttribute('data-count'), '1', 'confirmation cannot duplicate the cache')
  }

  async function rejectStaleTake() {
    await act('inspect-cache')
    await dialog.locator('button[value=take]').waitFor()
    // Exercise the genuine submit handler with a document lifecycle guard
    // active, without changing oxygen, depth, or stock.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('freeze'))
      document.querySelector('dialog[open] button[value=take]').click()
    })
    try {
      const feedback = dialog.locator('.salvage-feedback')
      await feedback.waitFor({ timeout: 3500 })
      assert.match(await feedback.innerText(), /未能拾取/)
      assert.equal(await page.locator('[data-ledger=carried] [data-unit]').count(), 0)
    } finally {
      await page.evaluate(() => document.dispatchEvent(new Event('resume')))
    }
    await activate(dialog.locator('button[value=cancel]'))
    await dialog.waitFor({ state: 'hidden' })
  }

  async function lowOxygenModal(capture) {
    // At 46m the ×8 band makes this practical using the real simulation.
    await atDepth(46)
    const deep = await page.evaluate((capture) => {
      const state = {
        depth: Number(document.querySelector('#meters')?.textContent),
        multiplier: document.querySelector('#risk-multiplier')?.textContent,
        region: document.body.dataset.region,
      }
      if (capture) document.dispatchEvent(new Event('freeze'))
      return state
    }, capture)
    try {
      assert.deepEqual(deep, { depth: 46, multiplier: '×8', region: 'industry' })
      if (capture) await snapshot('05-industry-high-pressure')
    } finally {
      if (capture) await page.evaluate(() => document.dispatchEvent(new Event('resume')))
    }
    await page.waitForFunction(() => document.querySelector('.hud progress')?.value <= 61,
      null, { polling: 'raf', timeout: 12000 })
    await reachCabinet()
    await act('inspect-cache')
    await dialog.locator('button[value=take]').waitFor({ timeout: 4000 })
    await page.locator('#low-oxygen:visible').waitFor({ timeout: 8000 })
    await dialog.locator('.dialog-oxygen:visible').waitFor({ timeout: 8000 })
    const warned = await diveState()
    assert(warned.oxygen > 0 && warned.oxygen < warned.capacity * 0.25)
    assert.match(warned.guide, /低氧警告/)
    assert(await page.locator('#low-oxygen').isVisible())
    assert(await dialog.locator('.dialog-oxygen').isVisible())
    await snapshot(capture ? '05b-low-oxygen' : '05d-rescue-imminent')
    return deep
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
    await reachStation('02b-pump-entrance')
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
    }
    // Discovery requires both distance and a camera-frustum sighting. Stop
    // when the disabled action first renders, not at the distance-only depth.
    const firstSight = await swim(['down'], () => {
      const button = document.querySelector('button[data-id=inspect-cache]:disabled')
      return button && !button.closest('.marker')?.hidden &&
        Number(document.querySelector('#meters')?.textContent)
    })
    assert((await firstSight.jsonValue()) < 32.7, 'cabinet should become visible before it is reachable')
    assert(await control('inspect-cache').isVisible())
    await snapshot('04a-industrial-cabinet-first-sight')
    const depths = await cabinetLayout([32.8, 34.1, 35])
    // A real key/touch release can overshoot the scan range on software WebGL;
    // re-establish actionable range at rest before using the control.
    await reachCabinet()
    if (!touch) await rejectStaleTake()
    await confirmNoMovementDuringInspect()
    const afterInspect = await depth()
    await atDepth(afterInspect + 0.85)
    assert((await depth()) > afterInspect, 'freshly pressed movement must resume after the modal')
    await surfaceWithRecovery()
    await page.waitForFunction(() => document.querySelector('.hud progress')?.value >= 112,
      null, { timeout: 12000 })
    const deep = await lowOxygenModal(true)
    await page.waitForFunction(() => {
      const tank = document.querySelector('.hud progress')
      return tank.value / tank.max <= 0.19
    }, null, { timeout: 8000 })
    await activate(dialog.locator('button[value=cancel]'))
    await dialog.waitFor({ state: 'hidden' })
    await atDepth(29.5, 'up')
    assert.equal(await page.locator('#risk-multiplier').innerText(), '×1')
    await verifyLowOxygenSurfaceFrame()
    await surfaceWithRecovery('05c-surface-recovery')
    assert(await zone('industry').isVisible())
    await page.waitForFunction(() => document.querySelector('.hud progress')?.value >= 112,
      null, { timeout: 12000 })
    await page.evaluate(() => {
      window.__regionRescueDialogs = 0
      const dialog = document.querySelector('dialog')
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node instanceof Element && node.matches('.return-receipt[data-return=oxygen]')) {
              window.__regionRescueDialogs++
              window.__regionReturnPosition = document.querySelector('.drift-position')?.textContent
            }
          }
        }
      }).observe(dialog, { childList: true })
    })
    await lowOxygenModal(false)
    await visibleReceipt('oxygen', {}, {})
    assert.equal(await dialog.locator('[value=take]').count(), 0, 'rescue must replace the pickup modal')
    assert.equal(await page.evaluate(() => window.__regionRescueDialogs), 1,
      'only one rescue modal is allowed for a dive')
    await snapshot('05e-inspect-interrupted-by-rescue')
    await settle()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('[data-ledger=stock] [data-unit]').count(), 0,
      'closing or interrupting an inspection cannot collect the item')
    await readyRegion('industry')
    const resumedPosition = await page.evaluate(() => window.__regionReturnPosition)
    assert(resumedPosition, 'capture the actual base position at rescue, not after UI delay')
    const coordinates = (label) => [...label.matchAll(/-?\d+/g)].map(([n]) => Number(n))
    const [beforeE,beforeN] = coordinates(departure)
    const [afterE,afterN] = coordinates(resumedPosition)
    assert(Math.hypot(afterE - beforeE, afterN - beforeN) <= 15,
      `surface position must resume near departure, not advance underwater: ${departure} → ${resumedPosition}`)

    // The interrupted inspection did not spend the cabinet. A second, real
    // dive can take exactly one unit. Desktop also proves regional loss/recovery.
    await act('dive')
    await zone('industry').waitFor()
    await reachCabinet()
    await collectCabinet(true)
    await snapshot('04b-industrial-cache')
    if (!touch) {
      await atDepth(46)
      await page.waitForFunction(() => {
        const remaining = document.querySelector('.hud progress')?.value
        if (!(remaining > 0 && remaining <= 12)) return false
        const original = Math.random
        Math.random = () => { Math.random = original; return 0.1 }
        return true
      }, null, { polling: 'raf', timeout: 25000 })
      await visibleReceipt('oxygen', {}, { electronics: 1 }, /航段\s*B.*原拾取点/)
      await snapshot('05f-industrial-loss-receipt')
    } else {
      await act('base')
      await visibleReceipt('safe', { electronics: 1 }, {})
    }
    await settle()
    await page.locator('[data-id=equipment][data-level="2"]').waitFor()
    assert.equal(await page.locator('[data-ledger=stock] [data-unit=electronics]').count(), touch ? 1 : 0)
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
    if (!touch) {
      await room('door2', 1)
      await room('door0', 0)
      await room('door1', 5)
      await room('stairs', 6)
      await room('door3', 2)
      assert.equal(await control('loot-electronics').count(), 0, 'B loss must not replenish the A electronics source')
      await room('door3', 6)
      await room('stairs', 5)
      await room('door1', 0)
      await act('exit')
      await act('base')
      await readyRegion('industry')
      await act('dive')
      await zone('industry').waitFor()
      await reachCabinet()
      await act('inspect-cache')
      await dialog.waitFor()
      assert.match(await dialog.innerText(), /电子元件\s*×\s*1/)
      await snapshot('07-original-region-recovered')
      await activate(dialog.locator('button[value=take]'))
      await page.locator('[data-ledger=carried] [data-unit=electronics][data-count="1"]').waitFor()
      await act('base')
      await visibleReceipt('safe', { electronics: 1 }, {})
      await settle()
      assert.equal(await page.locator('[data-ledger=stock] [data-unit=electronics]').getAttribute('data-count'), '1')
    }
    assert.deepEqual(errors, [], 'offline browser errors')
    console.log(`${tag} passed: cabinet layout at ${depths.join('/')} m; movement lock, low oxygen, refill, one modal rescue, drift A→B→A, undisclosed seabed, Lv.2 at ${deep.depth} m ×8${touch ? '' : ', B-loss/A-isolation/B-recovery'}`)
  } catch (cause) {
    const state = await diveState().catch(() => undefined)
    const detail = new Error(`${tag}: ${cause.message}${state ? ` | last HUD snapshot ${JSON.stringify(state)}` : ''}`, { cause })
    failures.push(detail)
    console.error(detail)
  } finally {
    clearInterval(frameTimer)
    await recording
    await browser.close()
  }
}

if (failures.length) throw new AggregateError(failures, `Region regressions failed in ${failures.length} attempted viewport(s)`)
