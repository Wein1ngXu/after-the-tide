import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { preview } from './preview.mjs'
import { reachPumpEntrance } from './pump-entry.mjs'

const sizes = [[1280, 800], [844, 390], [667, 375], [568, 320], [640, 280]]
const shallow = 'shallow-junction-box'
const deep = 'submerged-switchgear'
const deepGear = process.argv[2] === '--deep-gear'
const baseline = process.argv[2] === '--reproduce-baseline' ? process.argv[3] : undefined
if (process.argv[2] === '--reproduce-baseline') assert(baseline, 'provide the untouched 670133b index.html')
const requestedSizes = process.env.TIDE_SOUNDER_VIEWPORT?.split(',')
if (requestedSizes) assert(requestedSizes.every(size => sizes.some(([w, h]) => size === `${w}x${h}`)),
  'TIDE_SOUNDER_VIEWPORT must name a supported viewport or a comma-separated list')
// Forensic coordinates measured on the untouched 670133b build. Never
// used by the fixed-game tests, which read the live Three.js camera probe.
const baselineTouches = {
  '568x320': { '5,3': { x: 287.04, y: 161.86 }, '9,4': { x: 337.71, y: 206.81 } },
  '640x280': { '5,3': { x: 322.66, y: 141.63 }, '9,4': { x: 367, y: 180.96 } },
}
const inventories = {
  none: {}, electronics: { electronics: 1 }, gear: { 'metal-parts': 2, electronics: 1 },
}

async function exercise(width, height, route) {
  const touch = width !== 1280
  const tag = `${deepGear ? 'deep-gear' : 'sounder'}-${width}x${height}-${route}`
  const recordingDirectory = !touch && route === 'A-C' && process.env.TIDE_SOUNDER_FRAMES
  let captureTimer, framePromise
  const { browser, page, errors } = await preview(width, height, touch)
  const control = id => page.locator(`[data-id="${id}"]`)
  const act = id => activate(control(id))
  const activate = locator => touch ? locator.tap({ timeout: 5000 }) : locator.click({ timeout: 5000 })
  const snapshot = label => page.screenshot({ path: `.test-output/${tag}-${label}.jpg`, quality: 90 })
  const dialog = page.locator('dialog[open]')
  const button = value => dialog.locator(`button[value="${value}"]`)
  const close = () => activate(button('close'))
  const hint = () => page.locator('.hint').innerText()
  const city = region => page.locator(`body.city[data-region="${region}"]`)
  const panel = page.locator('.drift-status')
  const sounding = panel.locator('.drift-sounding')
  const steel = () => page.locator('.actions .stock b').innerText().then(Number)
  const levelNow = () => control('equipment').getAttribute('data-level').then(Number)
  const map = root => root.locator('[data-unit]').evaluateAll(rows =>
    Object.fromEntries(rows.map(row => [row.dataset.unit, Number(row.dataset.count)])))
  const stock = () => map(page.locator('[data-ledger=stock]'))
  const cargo = () => map(page.locator('[data-ledger=carried]'))
  const cache = site => control('inspect-cache').and(page.locator(`[data-site="${site}"]`))
  const checkStock = async (s, expected, level) => {
    assert.deepEqual({ steel: await steel(), salvage: await stock(), level: await levelNow() },
      { steel: s, salvage: expected, level })
  }

  async function safeRegion(id) {
    await page.waitForFunction(region => {
      const p = document.querySelector('.drift-status')
      const seconds = Number(p?.querySelector('.drift-course')?.textContent.match(/(\d+)\s*秒后/)?.[1])
      return p?.dataset.region === region && seconds >= 4
    }, id, { timeout: 60_000 })
  }

  async function startDive(region) {
    await safeRegion(region)
    await act('dive')
    await city(region).waitFor({ timeout: 4000 })
    assert.equal(await panel.count(), 0, 'base detector must not act as an underwater map')
  }

  async function swim(keys, predicate, arg, timeout = 14_000) {
    const cdp = touch ? await page.context().newCDPSession(page) : null
    const directions = { a: 'left', d: 'right', s: 'down', w: 'up' }
    if (cdp) {
      const touchPoints = await Promise.all(keys.map(async (key, id) => {
        const b = await page.locator(`[data-dir="${directions[key]}"]`).boundingBox()
        assert(b, `missing touch direction ${directions[key]}`)
        return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
      }))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    } else {
      for (const key of keys) await page.keyboard.down(key)
    }
    try {
      return await page.waitForFunction(predicate, arg, { timeout, polling: 'raf' })
    } finally {
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await cdp.detach()
      } else {
        for (const key of keys) await page.keyboard.up(key)
      }
    }
  }

  async function boundNavigationTimestamps() {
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
      window.__restoreSounderNavigationClock = () => {
        active = false
        window.requestAnimationFrame = native
        delete window.__restoreSounderNavigationClock
        rebase()
      }
      rebase()
    })
  }

  async function approachCache(site) {
    const shallowSite = site === shallow
    // The Lv.1 isolation check can inspect B from the shallower side of
    // the same radius, without unnecessarily entering its fastest O2 band.
    const goal = { x: shallowSite ? -13 : -8, depth: shallowSite ? 10 : 34.2 }
    const readPosition = () => page.evaluate(() => {
      const viewHalf = Math.max(innerWidth / innerHeight * 18, 19)
      return {
        x: (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) * viewHalf,
        depth: Number(document.querySelector('#meters')?.textContent),
        oxygen: document.querySelector('.hud progress')?.value ?? null,
        region: document.body.dataset.region ?? null,
        dialog: document.querySelector('dialog[open] h3')?.textContent ?? null,
      }
    })
    // Approach the real source center axis by axis. A frame with an enabled
    // action is not enough: a busy renderer can advance another metre while
    // CDP is releasing the key. Correct overshoots using ordinary controls
    // and require the action to remain enabled when the keys are all up.
    let at, limited = false
    try {
      for (let attempt = 0; attempt < 12; attempt++) {
        at = await readPosition()
        assert(at.region, `dive ended while approaching ${site}: ${JSON.stringify(at)}`)
        if (Math.abs(at.x - goal.x) <= 1.15 && Math.abs(at.depth - goal.depth) <= 1.15 &&
          await cache(site).isEnabled({ timeout: 1000 })) return
        if (attempt === 4 && touch && !baseline) {
          await boundNavigationTimestamps()
          limited = true
          console.log(`${tag} ${site}: bounded frame delays for fine touch alignment; real clock restored before interaction`)
        }
        const axis = Math.abs(at.x - goal.x) > 1.15 ? 'x' : 'depth'
        const sign = at[axis] < goal[axis] ? 1 : -1
        const threshold = goal[axis] - sign * 0.5
        const key = axis === 'x' ? (sign > 0 ? 'd' : 'a') : (sign > 0 ? 's' : 'w')
        try {
          await swim([key], ({ axis, sign, threshold }) => {
            if (!document.body.dataset.region) return true
            const half = Math.max(innerWidth / innerHeight * 18, 19)
            const current = axis === 'x'
              ? (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) * half
              : Number(document.querySelector('#meters')?.textContent)
            return (current - threshold) * sign >= 0
          }, { axis, sign, threshold }, limited ? 26_000 : 14_000)
        } catch (cause) {
          const stopped = await readPosition()
          throw new Error(`failed swimming ${key} to ${site}, ${axis} target ${threshold}: ${JSON.stringify(at)} → ${JSON.stringify(stopped)}`, { cause })
        }
      }
      assert.fail(`could not reach and stop at ${site}: ${JSON.stringify(at)}`)
    } finally {
      if (limited) await page.evaluate(() => window.__restoreSounderNavigationClock())
    }
  }

  async function shallowPickup({ image, empty = false } = {}) {
    await approachCache(shallow)
    const openedAt = Number(await page.locator('#meters').innerText())
    assert(openedAt >= 8 && openedAt < 15, 'A cache must be reachable below the Lv.1 limit')
    const target = cache(shallow)
    const action = await box(target, 44)
    const projection = await page.evaluate(() => {
      const x = parseFloat(document.body.style.getPropertyValue('--diverX')) * innerWidth / 100
      const y = parseFloat(document.body.style.getPropertyValue('--diverY')) * innerHeight / 100
      const m = innerHeight / 36
      return { x: x - 1.35 * m, y: y - 0.66 * m, width: 2.7 * m, height: 1.12 * m }
    })
    assert(Number.isFinite(projection.x) && Number.isFinite(projection.y), 'missing rendered diver projection')
    disjoint(action, projection, 'shallow cache action covers diver')
    if (image) await snapshot('03a-shallow-cache-and-diver')
    await activate(target)
    await dialog.waitFor()
    if (empty) {
      assert.match(await dialog.innerText(), /已搜空/)
      assert.equal(await button('take').count(), 0)
      await activate(dialog.getByRole('button', { name: '知道了' }))
    } else {
      assert.match(await dialog.innerText(), /电子元件\s*×\s*1/)
      if (image) await snapshot('03-shallow-electronics')
      await activate(button('take'))
    }
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(await cargo(), empty ? inventories.none : inventories.electronics)
    return openedAt
  }

  async function receipt(kind, kept, lost = inventories.none) {
    const result = page.locator(`.return-receipt[data-return="${kind}"]`)
    await result.waitFor({ timeout: 35_000 })
    assert.deepEqual(await map(result.locator('[data-receipt=kept]')), kept)
    assert.deepEqual(await map(result.locator('[data-receipt=lost]')), lost)
    return result
  }

  async function bank(expected) {
    await act('base')
    await receipt('safe', expected)
    await close()
  }

  async function room(id, room) {
    await act(id)
    await page.locator(`[aria-current=location][data-room="${room}"]`).waitFor({ timeout: 6000 })
  }

  const pumpStock = { ...inventories.gear, 'sealed-supplies': 1 }
  async function pumpMaterials(empty = false, includeSupplies = false) {
    try {
      await reachPumpEntrance(page, { touch })
    } catch (error) {
      if (!touch || !error.message.includes('could not stop at pump entrance')) throw error
      // Same recovery as a cache overshoot in software-rendered mobile tests.
      // Restore the real clock before entering, picking up or banking anything.
      await boundNavigationTimestamps()
      try {
        console.log(`${tag} pump entrance: bounded frame delays for fine touch alignment`)
        await reachPumpEntrance(page, { touch })
      } finally {
        await page.evaluate(() => window.__restoreSounderNavigationClock())
      }
    }
    await room('enter', 0)
    await room('door0', 1)
    const collect = async (id, quantity) => {
      if (empty) {
        assert.equal(await control(`loot-${id}`).count(), 0)
        assert.equal(await control('inspect-salvage').count(), 0)
      } else {
        await act(touch ? 'inspect-salvage' : `loot-${id}`)
        assert.match(await dialog.innerText(), new RegExp(`×\\s*${quantity}`))
        await activate(button('take'))
      }
    }
    if (includeSupplies) await collect('sealed-supplies', 1)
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
    assert.deepEqual(await cargo(), empty ? inventories.none : includeSupplies ? pumpStock : inventories.gear)
  }

  async function upgrade(image) {
    await act('equipment')
    await activate(dialog.locator('[data-id=upgrade-equipment]'))
    await dialog.locator('.equipment-card[data-level="2"]').waitFor()
    if (image) await snapshot('09-level-2')
    await close()
  }

  function originalDeckPoint(x, z) {
    const point = baselineTouches[`${width}x${height}`]?.[`${x},${z}`]
    assert(point, `no historical touch coordinate for ${width}x${height} (${x},${z})`)
    return point
  }
  const probe = () => page.evaluate(() => window.__tideBuildProbe())
  const projectedCell = async (x, z) => {
    if (route === 'baseline') return originalDeckPoint(x, z)
    const p = (await probe()).cells.find(p => p.cellX === x && p.cellZ === z)
    assert(p, `Three.js floor camera did not project (${x},${z})`)
    return p
  }
  const pickCell = async (x, z) => {
    const p = await projectedCell(x, z)
    const hitsCanvas = await page.evaluate(({ x, y }) =>
      document.elementFromPoint(x, y)?.tagName === 'CANVAS', p)
    assert(hitsCanvas, `UI overlays deck cell (${x},${z})`)
    if (touch) await page.touchscreen.tap(p.x, p.y)
    else await page.mouse.click(p.x, p.y)
  }
  async function selection(x, z, kind) {
    const selected = (await probe()).selected
    assert(selected, `click at (${x},${z}) did not select any unit`)
    assert.deepEqual([selected.x, selected.z, selected.kind], [x, z, kind], 'raycast chose the wrong cell or kind')
    return selected
  }

  async function verifyDeck(label, log = false) {
    const report = await page.evaluate(() => {
      const { floor, cells, corners } = window.__tideBuildProbe()
      const visible = ({ x, y }) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight
      const control = document.querySelector('[data-id=confirm]')
      const r = control?.getBoundingClientRect()
      // Check the real projected deck polygon, not just viewport-scaled
      // copies of historical click coordinates. SAT certifies that the
      // entire clickable confirmation rect misses the whole deck polygon.
      const center = corners.reduce((p, q) => ({ x: p.x + q.x / corners.length, y: p.y + q.y / corners.length }), { x: 0, y: 0 })
      const deck = [...corners].sort((a, b) => Math.atan2(a.y - center.y, a.x - center.x) -
        Math.atan2(b.y - center.y, b.x - center.x))
      const separated = (a, b) =>
        [...a, ...b].some((p, i) => {
          const q = i < a.length ? a[(i + 1) % a.length] : b[(i + 1 - a.length) % b.length]
          const normal = { x: p.y - q.y, y: q.x - p.x }
          const along = set => set.map(v => v.x * normal.x + v.y * normal.y)
          const [u, v] = [along(a), along(b)]
          return Math.max(...u) <= Math.min(...v) || Math.max(...v) <= Math.min(...u)
        })
      const overlaps = r && !separated(deck, [
        { x: r.left, y: r.top }, { x: r.right, y: r.top },
        { x: r.right, y: r.bottom }, { x: r.left, y: r.bottom },
      ])
      const failures = cells.flatMap(p => {
        const el = document.elementFromPoint(p.x, p.y)
        return visible(p) && el?.tagName === 'CANVAS' ? [] : [{ ...p, intercept: el?.closest('button')?.dataset.id ?? el?.tagName }]
      })
      return { floor, count: cells.length, unique: new Set(cells.map(p => `${p.cellX},${p.cellZ}`)).size,
        corners, cornersVisible: corners.every(visible), failures, overlaps: Boolean(overlaps),
        confirm: r ? { width: r.width, height: r.height } : null }
    })
    assert.equal(report.floor, 'deck')
    assert.deepEqual([report.count, report.unique, report.corners.length, report.cornersVisible], [70, 70, 4, true], label)
    assert.deepEqual(report.failures, [], `${label}: UI intercepts projected deck cells`)
    assert(!report.overlaps, `${label}: confirmation button intersects the projected deck polygon`)
    if (touch && report.confirm) assert(report.confirm.width >= 44 && report.confirm.height >= 44, `${label}: undersized confirm`)
    if (log) console.log(`${tag} ${label}: 70/70 projected deck cells on canvas; 4/4 corners visible, confirm clear`)
  }
  const box = async (node, min = 0) => {
    const r = await node.boundingBox()
    assert(r && r.width >= min && r.height >= min &&
      r.x >= -0.5 && r.y >= -0.5 && r.x + r.width <= width + 0.5 &&
      r.y + r.height <= height + 0.5, `offscreen or undersized ${node}: ${JSON.stringify(r)}`)
    return r
  }
  const disjoint = (a, b, label) => assert(
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 0.5 ||
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 0.5, label)
  async function layout() {
    const drift = await box(panel)
    for (const selector of ['.base-header nav', '.base-header .actions', '.equipment-entry',
      '[data-ledger=stock]', 'footer .hint', 'footer .shelf']) {
      disjoint(drift, await box(page.locator(selector)), `drift covers ${selector}`)
    }
    disjoint(await box(control('equipment')), await box(page.locator('[data-ledger=stock]')),
      'equipment button overlaps inventory')
    const sounder = control('sounder')
    await box(sounder, touch ? 44 : 0)
    await box(sounder.locator('svg').first())
    const cost = sounder.locator('.sounder-cost')
    assert.match(await cost.evaluate(node => [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE)
      .map(child => child.textContent).join('')), /^\s*6\s*$/)
    assert.match(await cost.locator('[aria-label="电子元件 1"]').innerText(), /^\s*1\s*$/)
    assert(await cost.isVisible(), 'small-screen stylesheet must not hide the sounder cost')
  }

  async function unknown() {
    assert.match(await sounding.innerText(), /水深未知/)
    assert.equal(await sounding.getAttribute('data-depth'), null, 'unbuilt or removed has no exact reading')
    assert.doesNotMatch(await panel.innerText(), /海床\s*\d|泵站|配电|物资|宝箱|下.*\b(?:26|46)\s*m/)
  }

  async function measured(region, equipmentDepth) {
    await safeRegion(region)
    const here = region === 'city' ? 26 : 46
    const elsewhere = here === 26 ? 46 : 26
    assert.equal(await sounding.getAttribute('data-depth'), String(here))
    assert.match(await sounding.innerText(), new RegExp(`海床\\s*${here}\\s*m`))
    const equipment = panel.locator('.drift-safe')
    assert.equal(await equipment.getAttribute('data-safe-depth'), String(equipmentDepth))
    assert.match(await equipment.innerText(), new RegExp(`装备安全\\s*${equipmentDepth}\\s*m`))
    assert.doesNotMatch(await panel.innerText(), new RegExp(`泵站|配电|物资|宝箱|\\b${elsewhere}\\s*m`))
  }

  async function build({ image, prelim = false, reserveSupplies = false } = {}) {
    await act('deck')
    await act('sounder')
    if (image) {
      await layout()
      await verifyDeck('menu')
      await snapshot('04-menu')
    }
    if (prelim) {
      await pickCell(4, 3)
      assert.match(await hint(), /占用/)
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.electronics, 1)
      await pickCell(5, 3)
      await selection(5, 3, 'sounder')
      assert.match(await hint(), /可建造/)
      await verifyDeck('central-preview', true)
      await snapshot('05-placement-preview-central')
      await pickCell(9, 4)
      await selection(9, 4, 'sounder')
      await verifyDeck('edge-preview-before-cancel', true)
      await act('cancel')
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.electronics, 1)
      assert(!(await probe()).units.some(u => u.kind === 'sounder'), 'cancel must not occupy either previewed cell')
      await act('sounder')
      await pickCell(9, 4)
      await selection(9, 4, 'sounder')
      await verifyDeck('direct-edge-preview', true)
      await snapshot('05b-edge-preview')
      await act('cancel')
      await act('sounder')
      await pickCell(5, 3)
      await act('section')
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.electronics, 1)
      await act('floor')
      await act('deck')
      await act('sounder')
    }
    await pickCell(5, 3)
    await selection(5, 3, 'sounder')
    await pickCell(9, 4)
    await selection(9, 4, 'sounder')
    assert.match(await hint(), /测深仪\s*1\s*×\s*1.*可建造/)
    await checkStock(80, reserveSupplies ? { ...inventories.electronics, 'sealed-supplies': 1 } : inventories.electronics, await levelNow())
    assert(!(await probe()).units.some(u => u.kind === 'sounder'), 'retargeting is not a construction transaction')
    if (image) {
      await verifyDeck('retargeted-preview', true)
      await snapshot('05c-retargeted-to-edge')
    }
    const confirm = control('confirm')
    if (touch) await box(confirm, 44)
    const first = await confirm.elementHandle()
    await activate(confirm)
    // A detached submit from a stale click must not apply the transaction twice.
    await first.evaluate(node => node.click())
    assert.match(await hint(), /已建造测深仪/)
    assert.equal(await control('confirm').count(), 0)
    const placed = (await probe()).units.filter(u => u.kind === 'sounder')
    assert.deepEqual(placed.map(u => [u.floor, u.x, u.z]), [['deck', 9, 4]], 'sounder must be built only at new edge cell')
    if (image) await snapshot('06-constructed-model')
  }

  async function dismantle() {
    await act('remove')
    await pickCell(9, 4)
    await selection(9, 4, 'sounder')
    assert.match(await hint(), /拆除测深仪/)
    await verifyDeck('edge-remove-preview', true)
    await layout()
    if (touch) await box(control('confirm'), 44)
    await snapshot('07-dismantle-confirmation')
    const confirm = control('confirm')
    const first = await confirm.elementHandle()
    await activate(confirm)
    await first.evaluate(node => node.click())
    assert.match(await hint(), /已拆除测深仪.*6\s*钢材.*1\s*电子元件/)
    await unknown()
    await snapshot('08-refund-depth-unknown')
    await pickCell(9, 4)
    assert.match(await hint(), /没有建筑/)
    assert.equal(await control('confirm').count(), 0)
    assert(!(await probe()).units.some(u => u.kind === 'sounder'), 'dismantling must release the edge cell')
  }

  async function resizedRaycast() {
    await act('deck')
    await act('plant')
    const pointBefore = await projectedCell(9, 4)
    const resizeTo = async (viewport, before) => {
      await page.setViewportSize(viewport)
      await page.waitForFunction(({ viewport, before }) => {
        const probe = window.__tideBuildProbe()
        const point = probe.cells.find(v => v.cellX === 9 && v.cellZ === 4)
        return probe.viewport.width === viewport.width && probe.viewport.height === viewport.height &&
          point && Math.hypot(point.x - before.x, point.y - before.y) > 1
      }, { viewport, before })
    }
    await resizeTo({ width: width + 32, height: height + 16 }, pointBefore)
    await verifyDeck('resized floor', true)
    await pickCell(9, 4)
    await selection(9, 4, 'plant')
    await act('cancel')
    await act('plant')
    const pointResized = await projectedCell(9, 4)
    await resizeTo({ width, height }, pointResized)
    await pickCell(9, 4)
    await selection(9, 4, 'plant')
    await act('cancel')
    await checkStock(80, inventories.none, 1)
    console.log(`${tag} resizing and switching tools preserve the true camera/raycast alignment`)
  }

  async function deepTank(level, image) {
    // The HUD rounds the final fraction to 46.0 before the seabed clamp.
    // Require the real boundary guidance as well, not just the rounded label.
    await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) === 46 &&
      document.querySelector('#guide')?.textContent.includes('已达潜深极限'), null)
    const sample = await page.evaluate(async () => {
      const tank = document.querySelector('.hud progress')
      if (!tank) throw new Error('dive ended before the 46 m measurement')
      const first = tank.value
      const start = performance.now()
      const facts = {
        depth: Number(document.querySelector('#meters')?.textContent),
        max: tank.max, risk: document.body.dataset.risk,
        multiplier: Number(document.querySelector('#risk-multiplier')?.textContent.match(/\d+/)?.[0]),
        safe: Number(document.querySelector('#safe-depth')?.textContent),
      }
      await new Promise(resolve => {
        const onFrame = now => now - start >= 720 ? resolve() : requestAnimationFrame(onFrame)
        requestAnimationFrame(onFrame)
      })
      if (!tank.isConnected) throw new Error('dive ended during the 46 m measurement')
      return { ...facts, rate: (first - tank.value) / ((performance.now() - start) / 1000) }
    })
    const old = level === 2
    const { rate, ...facts } = sample
    assert.deepEqual(facts, { depth: 46, max: old ? 120 : 150,
      risk: old ? 'danger' : 'safe', multiplier: old ? 8 : 1, safe: old ? 30 : 50 })
    assert(rate > (old ? 15 : 1.9) && rate < (old ? 28 : 3.4), `unexpected 46 m drain: ${rate}`)
    if (image) await snapshot(`46m-level-${level}`)
    return rate
  }

  async function gearOffer(level, ready) {
    await act('equipment')
    await dialog.locator(`.equipment-card[data-level="${level}"]`).waitFor()
    const rows = await dialog.locator('[data-material]').evaluateAll(nodes => Object.fromEntries(nodes
      .map(row => [row.dataset.material, [Number(row.dataset.count), Number(row.dataset.required), Number(row.dataset.missing)]])))
    const inventory = await stock()
    const cost = level === 1 ? { 'metal-parts': 2, electronics: 1 } : { electronics: 1, 'sealed-supplies': 1 }
    assert.deepEqual(rows, Object.fromEntries(Object.entries(cost).map(([id, cost]) =>
      [id, [inventory[id] ?? 0, cost, Math.max(0, cost - (inventory[id] ?? 0))]])))
    assert.equal(await dialog.locator('[data-id=upgrade-equipment]').isEnabled(), ready)
    await box(button('close'), 44)
    await box(dialog.locator('[data-id=upgrade-equipment]'), 44)
    assert.equal(await button('close').innerText(), '取消')
    if (level === 2) {
      assert.match(await dialog.innerText(), /Lv\.3.*深潜装备/)
      assert.match(await dialog.innerText(), /安全深度 50 m/)
      assert.match(await dialog.innerText(), /氧气容量 150/)
    }
  }

  async function deepPickup(empty = false) {
    await approachCache(deep)
    await activate(cache(deep))
    if (empty) {
      assert.match(await dialog.innerText(), /已搜空/)
      assert.equal(await button('take').count(), 0)
      await activate(dialog.getByRole('button', { name: '知道了' }))
      return
    }
    assert.match(await dialog.innerText(), /电子元件\s*×\s*1/)
    await activate(button('take'))
    assert.deepEqual(await cargo(), inventories.electronics)
  }

  async function gearRoute() {
    const a = route === 'A', b = route === 'B', d = route === 'D'
    let spentSteel = 80, rate2
    if (a) {
      await startDive('city')
      await shallowPickup()
      await bank(inventories.electronics)
      await build()
      spentSteel = 74
      await measured('city', 15)
    }
    await startDive('city')
    await pumpMaterials(false, true)
    await bank(pumpStock)
    await checkStock(spentSteel, pumpStock, 1)
    await upgrade(false)
    await checkStock(spentSteel, { 'sealed-supplies': 1 }, 2)
    if (b) {
      await startDive('city')
      await shallowPickup()
      await bank(inventories.electronics)
      // Existing sounder build checks require the live stock, including the
      // sealed box reserved for the next equipment tier.
      await build({ reserveSupplies: true })
      spentSteel = 74
    }
    if (spentSteel === 74) {
      await measured('industry', 30)
      assert.equal(await panel.locator('.drift-safe').getAttribute('data-over-depth'), '')
      await snapshot('sounder-risk-level-2')
    } else await unknown()
    await gearOffer(2, false)
    assert.match(await dialog.innerText(), /缺 1/)
    await close()
    await checkStock(spentSteel, { 'sealed-supplies': 1 }, 2)

    await startDive('industry')
    await deepPickup()
    rate2 = await deepTank(2, true)
    if (d) {
      // Fix only the one rescue-loss draw, not loot, movement, depth or oxygen.
      await page.waitForFunction(() => {
        const oxygen = document.querySelector('.hud progress')?.value
        if (!(oxygen > 0 && oxygen <= 12)) return false
        const original = Math.random
        Math.random = () => { Math.random = original; return 0.1 }
        return true
      }, null, { polling: 'raf', timeout: 20_000 })
      const result = await receipt('oxygen', {}, inventories.electronics)
      assert.match(await result.locator('[data-recovery]').innerText(), /航段\s*B.*原拾取点/)
      await snapshot('B-rescue-one-electronic-lost')
      await close()
      await checkStock(80, { 'sealed-supplies': 1 }, 2)
      await startDive('city')
      assert.equal(await cache(deep).count(), 0)
      await shallowPickup()
      await bank(inventories.electronics)
      await build({ reserveSupplies: true })
      spentSteel = 74
      await startDive('industry')
      await deepPickup()
      await snapshot('B-original-cabinet-recovered-one')
    }
    await bank(inventories.electronics)
    const finalPrice = { electronics: 1, 'sealed-supplies': 1 }
    await checkStock(spentSteel, finalPrice, 2)
    await gearOffer(2, true)
    await snapshot('level-3-materials-and-confirm')
    await close()
    await checkStock(spentSteel, finalPrice, 2)
    await gearOffer(2, true)
    const buy = dialog.locator('[data-id=upgrade-equipment]')
    const stale = await buy.elementHandle()
    await activate(buy)
    await stale.evaluate(node => { node.click(); node.click() })
    assert.equal(await buy.count(), 0, 'receipt must never offer another purchase')
    await dialog.locator('.equipment-card[data-level="3"]').waitFor()
    assert.match(await dialog.innerText(), /最高可升级等级/)
    await close()
    await checkStock(spentSteel, {}, 3)
    if (route === 'C') {
      await unknown()
      await startDive('city')
      await shallowPickup()
      await bank(inventories.electronics)
      await build()
      spentSteel = 74
    }
    await measured('industry', 50)
    assert.equal(await panel.locator('.drift-safe').getAttribute('data-over-depth'), null)
    await snapshot('sounder-safe-level-3')
    await startDive('industry')
    const rate3 = await deepTank(3, true)
    assert(rate2 / rate3 > 6, `46 m drain was not substantially lower: ${rate2} / ${rate3}`)
    await deepPickup(true)
    await act('base')
    await checkStock(spentSteel, {}, 3)
    if (a) {
      await act('deck')
      await dismantle()
      await checkStock(80, inventories.electronics, 3)
      await build()
      await checkStock(74, {}, 3)
      await measured('industry', 50)
    }
    await act('equipment')
    assert.equal(await dialog.locator('[data-id=upgrade-equipment]').count(), 0)
    await close()
    await checkStock(74, {}, 3)
    console.log(`${tag} PASS: production 46 m rate ${rate2.toFixed(2)} → ${rate3.toFixed(2)} O2/s, Lv.3 + sounder, steel 74/no remaining salvage; depletion and no duplicate debit confirmed`)
  }

  async function reproduceBaseline() {
    await page.goto(pathToFileURL(baseline).href)
    await startDive('city')
    await shallowPickup()
    await bank(inventories.electronics)
    await checkStock(80, inventories.electronics, 1)
    await act('deck')
    await act('sounder')
    // Replay the historical pixel coordinates solely for this reproduction.
    await pickCell(5, 3)
    assert.match(await hint(), /可建造/)
    await snapshot('before-central-preview')
    const next = originalDeckPoint(9, 4)
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.dataset.id,
      next)
    const confirm = await box(control('confirm'))
    await page.touchscreen.tap(next.x, next.y)
    await checkStock(74, inventories.none, 1)
    assert.equal(hit, 'confirm', 'old geometry needs to demonstrate actual accidental confirmation')
    assert.match(await hint(), /已建造测深仪/)
    await snapshot('after-accidental-construction')
    await act('remove')
    await pickCell(5, 3)
    assert.match(await hint(), /拆除测深仪/, 'old build was placed at the previously selected central cell')
    await act('confirm')
    await checkStock(80, inventories.electronics, 1)
    await act('sounder')
    await pickCell(9, 4)
    assert.match(await hint(), /可建造/)
    const directHit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.dataset.id,
      next)
    assert.equal(directHit, 'confirm', 'confirmation also obstructs a direct edge preview on the baseline')
    await snapshot('direct-edge-preview-obstructed')
    console.log(JSON.stringify({ baseline: '670133b', viewport: [width, height], central: originalDeckPoint(5, 3),
      edge: next, interceptedBy: hit, directPreviewInterceptedBy: directHit, confirmRect: confirm,
      before: [80, 1], after: [74, 0], actualCell: [5, 3] }))
  }

  try {
    if (route === 'baseline') {
      await reproduceBaseline()
      return
    }
    const game = pathToFileURL('index.html')
    game.searchParams.set('tide-build-probe', '1')
    await page.goto(game.href)
    await page.waitForFunction(() => typeof window.__tideBuildProbe === 'function')
    if (recordingDirectory) {
      await mkdir(recordingDirectory, { recursive: true })
      let busy = false, frameNumber = 0
      captureTimer = setInterval(() => {
        if (busy || page.isClosed()) return
        busy = true
        const filename = `${String(frameNumber + 1).padStart(5, '0')}.jpg`
        framePromise = page.screenshot({ path: `${recordingDirectory}/${filename}`, quality: 78, timeout: 3500 })
          .then(() => { frameNumber++ })
          .catch(() => {}) // Optional evidence capture must not fail the browser regression.
          .finally(() => { busy = false })
      }, 500)
    }
    await safeRegion('city')
    await checkStock(80, inventories.none, 1)
    await unknown()
    if (deepGear) {
      console.log(`${tag} starting from a fresh game`)
      await gearRoute()
    } else if (route === 'A-C') {
      await snapshot('01-base-water-depth-unknown')
      await resizedRaycast()
      await act('deck')
      await layout()
      await act('sounder')
      await pickCell(5, 3)
      assert.match(await hint(), /电子元件不足/)
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.none, 1)
      await snapshot('02-insufficient-electronics')
      await act('cancel')
      await startDive('city')
      const shallowDepth = await shallowPickup({ image: true })
      await bank(inventories.electronics)
      await checkStock(80, inventories.electronics, 1)
      await build({ image: true, prelim: true })
      await checkStock(74, inventories.none, 1)
      await measured('city', 15)
      await snapshot('06a-city-26m-level-1')
      await act('sounder')
      await pickCell(6, 3)
      assert.match(await hint(), /最多建造\s*1\s*台测深仪/)
      assert.equal(await control('confirm').count(), 0)
      await checkStock(74, inventories.none, 1)
      await dismantle()
      await checkStock(80, inventories.electronics, 1)
      await build()
      await measured('city', 15)
      await checkStock(74, inventories.none, 1)
      await startDive('city')
      // This actual entrance remains accessible after adding the independent A cache.
      await pumpMaterials()
      await bank(inventories.gear)
      await checkStock(74, inventories.gear, 1)
      await upgrade(true)
      await checkStock(74, inventories.none, 2)
      await measured('industry', 30)
      await layout()
      await snapshot('10-industry-46m-level-2')
      const departure = await panel.locator('.drift-position').innerText()
      await startDive('industry')
      if (!touch) {
        await swim(['w'], () => Number(document.querySelector('#meters')?.textContent) < 0.2)
        await page.waitForTimeout(25_000) // One real 24-second drift leg would have expired.
      }
      assert(await city('industry').isVisible(), 'dive remains locked to B')
      assert.equal(await page.locator('#safe-depth').innerText(), '30')
      assert.equal(await control('enter').count(), 0)
      await act('base')
      const returned = await panel.locator('.drift-position').innerText()
      const coords = t => [...t.matchAll(/-?\d+/g)].map(x => Number(x[0]))
      const [x1, y1] = coords(departure), [x2, y2] = coords(returned)
      assert(Math.hypot(x1 - x2, y1 - y2) < 18, `drift advanced during dive: ${departure} → ${returned}`)
      await measured('city', 30)
      await snapshot('11-return-city-26m')
      await startDive('city')
      await shallowPickup({ empty: true })
      await act('base')
      await checkStock(74, inventories.none, 2)
      if (!touch) {
        await startDive('city')
        await pumpMaterials(true)
        await act('base')
        await checkStock(74, inventories.none, 2)
      }
      console.log(`${tag} passed A: shallow ${shallowDepth}m → stock steel80/electronics1/Lv1 → build steel74/electronics0/Lv1 → pump metal2/electronics1 → Lv2 steel74/empty, and C: dismantle steel80/electronics1/unknown → rebuild steel74/empty; real readings 26→46→26 m`)
    } else if (route === 'B') {
      await startDive('city')
      await pumpMaterials()
      await bank(inventories.gear)
      await checkStock(80, inventories.gear, 1)
      await upgrade(false)
      await checkStock(80, inventories.none, 2)
      await unknown()
      await startDive('city')
      await shallowPickup()
      await bank(inventories.electronics)
      await checkStock(80, inventories.electronics, 2)
      await build()
      await checkStock(74, inventories.none, 2)
      await measured('city', 30)
      await startDive('city')
      await pumpMaterials(true)
      await act('base')
      await startDive('city')
      await shallowPickup({ empty: true })
      await act('base')
      await checkStock(74, inventories.none, 2)
      console.log(`${tag} passed B: pump steel80/metal2/electronics1/Lv1 → Lv2 steel80/empty → shallow electronics1 → sounder steel74/empty/Lv2; both underwater sources depleted`)
    } else {
      await startDive('city')
      await shallowPickup()
      await swim(['s'], () => Number(document.querySelector('#meters')?.textContent) === 26)
      await page.waitForFunction(() => {
        const oxygen = document.querySelector('.hud progress')?.value
        if (!(oxygen > 0 && oxygen <= 12)) return false
        const original = Math.random
        Math.random = () => { Math.random = original; return 0.1 }
        return true
      }, null, { polling: 'raf', timeout: 25_000 })
      const result = await receipt('oxygen', inventories.none, inventories.electronics)
      assert.match(await result.locator('[data-recovery]').innerText(), /航段\s*A.*原拾取点/)
      await snapshot('01-a-cache-rescue-loss')
      await close()
      await checkStock(80, inventories.none, 1)
      await startDive('industry')
      assert.equal(await cache(shallow).count(), 0, 'A lost source must not appear in B')
      await approachCache(deep)
      await activate(cache(deep))
      assert.match(await dialog.innerText(), /电子元件\s*×\s*1/, 'B originals stay one, not augmented by lost A loot')
      await activate(button('cancel'))
      await act('base')
      await checkStock(80, inventories.none, 1)
      await startDive('city')
      await shallowPickup()
      await snapshot('02-a-original-cache-recovered')
      await bank(inventories.electronics)
      await checkStock(80, inventories.electronics, 1)
      await startDive('city')
      await shallowPickup({ empty: true })
      await act('base')
      await checkStock(80, inventories.electronics, 1)
      await unknown()
      console.log(`${tag} passed D: A finite electronics1 → actual O2 rescue loss1 → B original stays 1 without A transfer → A source restores exactly 1 → deposit once (steel80/electronics1/Lv1)`)
    }
    assert.deepEqual(errors, [], 'offline browser errors')
  } catch (cause) {
    await snapshot('failure-state').catch(() => {})
    throw new Error(`${tag}: ${cause.message}`, { cause })
  } finally {
    clearInterval(captureTimer)
    await framePromise
    await browser.close()
  }
}

for (const [width, height] of sizes) {
  if (requestedSizes && !requestedSizes.includes(`${width}x${height}`)) continue
  const routes = baseline ? (height === 280 || height === 320 ? ['baseline'] : []) : deepGear ? ['A', 'B', 'C', 'D'] : ['A-C', 'B', 'D']
  for (const route of routes) {
    const selected = deepGear ? process.env.TIDE_DEEP_GEAR_ROUTE : process.env.TIDE_SOUNDER_ROUTE
    if (selected && selected !== route) continue
    await exercise(width, height, route)
  }
}
