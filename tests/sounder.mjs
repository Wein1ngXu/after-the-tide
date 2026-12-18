import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { OrthographicCamera, Vector3 } from 'three'
import { preview } from './preview.mjs'

const sizes = [[1280, 800], [844, 390], [667, 375], [568, 320], [640, 280]]
const shallow = 'shallow-junction-box'
const deep = 'submerged-switchgear'
const inventories = {
  none: {}, electronics: { electronics: 1 }, gear: { 'metal-parts': 2, electronics: 1 },
}

async function exercise(width, height, route) {
  const touch = width !== 1280
  const tag = `sounder-${width}x${height}-${route}`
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

  async function swim(keys, predicate, arg) {
    for (const key of keys) await page.keyboard.down(key)
    try {
      return await page.waitForFunction(predicate, arg, { timeout: 14_000, polling: 'raf' })
    } finally {
      for (const key of keys) await page.keyboard.up(key)
    }
  }

  async function approachCache(site) {
    const shallowSite = site === shallow
    const goal = { x: shallowSite ? -13 : -8, depth: shallowSite ? 10 : 35 }
    const readPosition = () => page.evaluate(() => {
      const viewHalf = Math.max(innerWidth / innerHeight * 18, 19)
      return {
        x: (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) * viewHalf,
        depth: Number(document.querySelector('#meters')?.textContent),
      }
    })
    // Approach the real source center axis by axis. A frame with an enabled
    // action is not enough: a busy renderer can advance another metre while
    // CDP is releasing the key. Correct overshoots using ordinary controls
    // and require the action to remain enabled when the keys are all up.
    let at
    for (let attempt = 0; attempt < 12; attempt++) {
      at = await readPosition()
      if (Math.abs(at.x - goal.x) <= 1.15 && Math.abs(at.depth - goal.depth) <= 1.15 &&
        await cache(site).isEnabled({ timeout: 1000 })) return
      const axis = Math.abs(at.x - goal.x) > 1.15 ? 'x' : 'depth'
      const sign = at[axis] < goal[axis] ? 1 : -1
      const threshold = goal[axis] - sign * 0.5
      const key = axis === 'x' ? (sign > 0 ? 'd' : 'a') : (sign > 0 ? 's' : 'w')
      await swim([key], ({ axis, sign, threshold }) => {
        const half = Math.max(innerWidth / innerHeight * 18, 19)
        const current = axis === 'x'
          ? (parseFloat(document.body.style.getPropertyValue('--diverX')) / 50 - 1) * half
          : Number(document.querySelector('#meters')?.textContent)
        return (current - threshold) * sign >= 0
      }, { axis, sign, threshold })
    }
    assert.fail(`could not reach and stop at ${site}: ${JSON.stringify(at)}`)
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
      await page.keyboard.press('Escape')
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

  async function pumpMaterials(empty = false) {
    await swim(['d', 's'], () => Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2)
    await room('enter', 0)
    await room('door0', 1)
    await room('door2', 3)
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
    assert.deepEqual(await cargo(), empty ? inventories.none : inventories.gear)
  }

  async function upgrade(image) {
    await act('equipment')
    await activate(dialog.locator('[data-id=upgrade-equipment]'))
    await dialog.locator('.equipment-card[data-level="2"]').waitFor()
    if (image) await snapshot('09-level-2')
    await close()
  }

  function deckPoint(x, z) {
    // Visible pointer hit at the center of a specified deck cell. No state
    // mutation or test-only in-game API: use ordinary mouse/touch on the canvas.
    const ratio = width / height
    const widthInWorld = Math.max(36, 31 * ratio * (height < 540 ? 1.13 : 1))
    const camera = new OrthographicCamera(-widthInWorld / 2, widthInWorld / 2,
      widthInWorld / ratio / 2, -widthInWorld / ratio / 2, 0.1, 250)
    const focus = new Vector3(0.4, -0.45, -0.3)
    camera.position.copy(focus).add(new Vector3(24, 59, 36))
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    const point = new Vector3(2 * x - 9, 0, 2 * z - 6).project(camera)
    return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 }
  }
  const pickCell = async (x, z) => {
    const p = deckPoint(x, z)
    const hitsCanvas = await page.evaluate(({ x, y }) =>
      document.elementFromPoint(x, y)?.tagName === 'CANVAS', p)
    assert(hitsCanvas, `UI overlays deck cell (${x},${z})`)
    if (touch) await page.touchscreen.tap(p.x, p.y)
    else await page.mouse.click(p.x, p.y)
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

  async function build({ image, prelim = false } = {}) {
    await act('deck')
    await act('sounder')
    if (image) {
      await layout()
      await snapshot('04-menu')
    }
    if (prelim) {
      await pickCell(4, 3)
      assert.match(await hint(), /占用/)
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.electronics, 1)
      await pickCell(5, 3)
      assert.match(await hint(), /可建造/)
      await act('cancel')
      assert.equal(await control('confirm').count(), 0)
      await checkStock(80, inventories.electronics, 1)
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
    assert.match(await hint(), /测深仪\s*1\s*×\s*1.*可建造/)
    if (image) await snapshot('05-placement-preview')
    const confirm = control('confirm')
    if (touch) await box(confirm, 44)
    const first = await confirm.elementHandle()
    await activate(confirm)
    // A detached submit from a stale click must not apply the transaction twice.
    await first.evaluate(node => node.click())
    assert.match(await hint(), /已建造测深仪/)
    assert.equal(await control('confirm').count(), 0)
    if (image) await snapshot('06-constructed-model')
  }

  async function dismantle() {
    await act('remove')
    await pickCell(5, 3)
    assert.match(await hint(), /拆除测深仪/)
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
    await pickCell(5, 3)
    assert.match(await hint(), /没有建筑/)
    assert.equal(await control('confirm').count(), 0)
  }

  try {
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
    if (route === 'A-C') {
      await snapshot('01-base-water-depth-unknown')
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
    throw new Error(`${tag}: ${cause.message}`, { cause })
  } finally {
    clearInterval(captureTimer)
    await framePromise
    await browser.close()
  }
}

for (const [width, height] of sizes) {
  if (process.env.TIDE_SOUNDER_VIEWPORT && process.env.TIDE_SOUNDER_VIEWPORT !== `${width}x${height}`) continue
  for (const route of width === 1280 ? ['A-C', 'B', 'D'] : ['A-C']) {
    if (process.env.TIDE_SOUNDER_ROUTE && process.env.TIDE_SOUNDER_ROUTE !== route) continue
    await exercise(width, height, route)
  }
}
