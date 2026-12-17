import assert from 'node:assert/strict'

export const placeNames = [
  '入口大厅',
  '值班室',
  '设备间',
  '检修间',
  '控制室',
  '一楼楼梯间',
  '二楼楼梯间',
]
const links = [
  ['door0', 0, 1],
  ['door1', 0, 5],
  ['door2', 1, 3],
  ['door3', 6, 2],
  ['door4', 2, 4],
  ['stairs', 5, 6],
]
const route = [
  ['door0', 1, '07-first-reveal'],
  ['door2', 3, '08-explored-vs-dark'],
  ['door2', 1],
  ['door0', 0],
  ['door1', 5, '09-stair-bottom'],
  ['stairs', 6, '11-upper-landing'],
  ['door3', 2],
  ['door4', 4, '12-all-rooms'],
  ['door4', 2],
  ['door3', 6],
  ['stairs', 5],
  ['door1', 0],
]

const countText = (count) => new RegExp(`${count}\\s*/\\s*${placeNames.length}`)
export const checkCount = async (page, count) =>
  assert.match(await page.locator('.inside .stock').innerText(), countText(count))

async function checkLayout(page, room, context) {
  const layout = await page.locator('.elevation').evaluate((section) => {
    const first = (selector) => document.querySelector(selector)
    const all = (selector) => [...section.querySelectorAll(selector)]
    function box(node) {
      if (!node) return null
      const { x, y, width, height, right, bottom } = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return {
        x, y, width, height, right, bottom,
        visible: width > 0 && height > 0 && style.visibility === 'visible' && +style.opacity > 0,
      }
    }
    function buttonInfo(button) {
      const hit = box(button)
      const target = document.elementFromPoint(hit.x + hit.width / 2, hit.y + hit.height / 2)
      return { hit, correctlyTargeted: button.disabled || button.contains(target) }
    }
    const diver = first('.room-diver')
    return {
      viewport: { x: 0, y: 0, right: innerWidth, bottom: innerHeight },
      hasOverflow: document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight,
      drawing: box(first('.elevation-art')),
      header: box(first('.inside header')),
      footer: box(first('.inside footer')),
      stockFont: parseFloat(getComputedStyle(first('.inside .stock')).fontSize),
      diver: box(diver),
      diverRoom: diver?.dataset.room,
      diverCount: all('.room-diver').length,
      frames: all('.hatch-frame').map((frame) => ({ id: `door${frame.dataset.door}`, box: box(frame) })),
      hatches: all('.hatch').map((button) => ({
        ...buttonInfo(button),
        id: button.dataset.id,
        face: box(button.querySelector('.hatch-face')),
      })),
      otherControls: [...document.querySelectorAll('.stair-control:enabled, button[data-peek], [data-id=exit]')]
        .map((button) => ({ ...buttonInfo(button), id: button.dataset.id || `peek${button.dataset.peek}` })),
      bays: all('.room-cutaway').map((bay) => ({
        id: bay.dataset.room,
        bounds: box(bay),
        fixture: box(bay.querySelector('.room-lamp-fixture')),
        label: box(section.querySelector(`.bay-label[data-room="${bay.dataset.room}"]`)),
      })),
    }
  })

  const { viewport, drawing, header, footer, diver, frames, hatches, bays, otherControls } = layout
  const check = (condition, reason) => assert(condition, `${context}: ${reason}`)
  const contains = (outer, inner) =>
    outer && inner && inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
    inner.right <= outer.right + 0.5 && inner.bottom <= outer.bottom + 0.5
  const intersects = (a, b) => a && b &&
    Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.25 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.25

  check(!layout.hasOverflow, 'page overflows the viewport')
  check(drawing?.visible && drawing.width > drawing.height && contains(viewport, drawing),
    'sideview SVG is clipped or hidden')
  for (const [name, box] of [['header', header], ['footer', footer]]) {
    check(box?.visible && contains(viewport, box), `${name} is clipped`)
    check(bays.every(({ bounds }) => !intersects(box, bounds)),
      `${name} overlaps the building rooms`)
  }
  check(layout.stockFont >= 12, 'exploration count is too small or hidden')

  const activeBay = bays.find(({ id }) => id === String(room))
  check(layout.diverCount === 1 && layout.diverRoom === String(room),
    'one diver must belong to the current room')
  check(diver?.visible && diver.width >= 8 && diver.height >= 12 && contains(drawing, diver),
    'diver is hidden, clipped, or too small to distinguish')
  check(activeBay?.bounds && diver.x >= activeBay.bounds.x - 1 && diver.right <= activeBay.bounds.right + 1 &&
    Math.abs(diver.bottom - activeBay.bounds.bottom) <= 5,
  'diver does not stand on the current room floor or stair landing')

  check(hatches.length === 5 && frames.length === 5, 'expected five hatch controls and frames')
  for (const { id, hit, face, correctlyTargeted } of hatches) {
    const frame = frames.find((candidate) => candidate.id === id)?.box
    const cx = hit.x + hit.width / 2
    const cy = hit.y + hit.height / 2
    check(hit.visible && hit.width >= 44 && hit.height >= 44 && contains(drawing, hit),
      `${id} hit area is smaller than 44x44 or clipped`)
    check(face?.visible && contains(hit, face) && !intersects(face, diver),
      `${id} visible face is clipped or overlaps the diver`)
    check(frame?.visible && Math.abs(cx - (frame.x + frame.width / 2)) < 1.5 &&
      cy > frame.y && cy < frame.bottom, `${id} is misaligned with its frame`)
    check(correctlyTargeted, `${id} hit area is intercepted by another element`)
  }
  for (const { id, hit, correctlyTargeted } of otherControls) {
    check(hit.visible && hit.width >= 44 && hit.height >= 44 && contains(viewport, hit),
      `${id} is smaller than 44x44 or clipped`)
    check(correctlyTargeted, `${id} hit area is intercepted by another element`)
    if (id === 'stairs') check(!intersects(hit, diver), 'stairs control overlaps the diver')
  }

  check(bays.length === placeNames.length, 'expected seven complete spaces')
  for (const { id, bounds, label, fixture } of bays) {
    check(bounds?.visible && contains(drawing, bounds), `room ${id} is clipped`)
    if (label) {
      check(label.visible && contains(drawing, label), `room ${id} label is clipped or hidden`)
      if (fixture && intersects(fixture, label)) {
        const covered = Math.min(label.bottom, fixture.bottom) - Math.max(label.y, fixture.y)
        check(fixture.height - covered >= 1, `room ${id} label covers its lamp fixture`)
      }
    }
  }
}

export function desktopPeek(page) {
  return async (button, during, cancel = false) => {
    await button.hover()
    await page.mouse.down()
    try {
      await during()
      if (cancel) await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    } finally {
      await page.mouse.up()
    }
  }
}

export function touchscreenPeek(page) {
  return async (button, during, cancel = false) => {
    const cdp = await page.context().newCDPSession(page)
    const { x, y, width, height } = await button.boundingBox()
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
    })
    try {
      await during()
    } finally {
      await cdp.send('Input.dispatchTouchEvent', {
        type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [],
      })
      await cdp.detach()
    }
  }
}

async function comparePixels(page, before, after) {
  return page.evaluate(async ([before, after]) => {
    async function pixels(bytes) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + bytes
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, image.width, image.height).data
    }
    const [original, sample] = await Promise.all([pixels(before), pixels(after)])
    if (original.length !== sample.length) throw new Error('Peek snapshot dimensions changed')
    let changed = 0
    for (let i = 0; i < original.length; i += 4) {
      if (Math.max(
        Math.abs(original[i] - sample[i]),
        Math.abs(original[i + 1] - sample[i + 1]),
        Math.abs(original[i + 2] - sample[i + 2]),
      ) > 12) changed++
    }
    return 4 * changed / original.length
  }, [before.toString('base64'), after.toString('base64')])
}

async function checkPeek(page, hold, { room, door, target, count, direction = 'left' }, shot, testCancellation, compareOptics = false) {
  const stage = page.locator('.elevation')
  const button = page.locator(`button[data-peek="${door}"]`)
  const targetRoom = page.locator(`.room-cutaway[data-room="${target}"]`)
  const targetLabel = page.locator(`.bay-label[data-room="${target}"]`)
  const beam = page.locator(`.peek-ray[data-room="${target}"]`)
  const hatch = page.locator(`[data-id="door${door}"]`)
  const context = `peeking from ${placeNames[room]} through door${door}`
  assert(await button.isVisible(), context)
  const hatchClass = await hatch.getAttribute('class')

  async function unchanged() {
    await checkCount(page, count)
    assert.equal(await page.locator('[aria-current=location]').getAttribute('data-room'), String(room), context)
    assert.equal(await hatch.getAttribute('class'), hatchClass, `${context}: hatch was opened`)
    assert.equal(await targetRoom.getAttribute('data-light'), 'off', context)
    assert.equal(await targetRoom.locator('.room-furnishings').count(), 0, `${context}: unrestricted furniture`)
    assert(!(await targetLabel.allTextContents()).includes(placeNames[target]), `${context}: hidden name`)
  }

  await unchanged()
  const unrelatedRoom = page.locator('.room-cutaway[data-room="5"]')
  const darkPixels = compareOptics ? await targetRoom.screenshot() : undefined
  const otherPixels = compareOptics ? await unrelatedRoom.screenshot() : undefined
  const opacityReady = (minimum) => page.waitForFunction(({ target, minimum }) => {
    const beam = document.querySelector(`.peek-ray[data-room="${target}"]`)
    const opacity = beam ? Number(getComputedStyle(beam).opacity) : 0
    return minimum > 0 ? opacity >= minimum : opacity === 0
  }, { target, minimum }, { timeout: 2500 })
  await hold(button, async () => {
    await page.locator(`.elevation[data-peek="${door}"]`).waitFor({ timeout: 2500 })
    await shot('04-at-peek-port')
    await opacityReady(0.9)
    assert(await beam.isVisible(), context)
    assert.equal(await beam.getAttribute('data-direction'), direction, `${context}: beam direction`)
    assert.deepEqual(await page.locator('.peek-ray').evaluateAll((rays) =>
      rays.filter((ray) => Number(getComputedStyle(ray).opacity) > 0.05)
        .map((ray) => +ray.dataset.room)), [target], `${context}: multiple beams`)
    const clippedProp = await beam.evaluate((ray) => {
      const use = ray.querySelector('use')
      const expected = `#room-content-${ray.dataset.room}`
      return use?.getAttribute('href') === expected &&
        !!document.querySelector(`${expected} .room-furnishings`) &&
        !!ray.getAttribute('clip-path') && !!use.closest('[mask]')
    })
    assert(clippedProp, `${context}: no real furniture referenced under an optical clip`)
    await unchanged()
    if (darkPixels && otherPixels) {
      const illuminated = await comparePixels(page, darkPixels, await targetRoom.screenshot())
      assert(illuminated > 0.025 && illuminated < 0.5,
        `${context}: beam should reveal a visible, strictly local portion, got ${illuminated}`)
      assert(await comparePixels(page, otherPixels, await unrelatedRoom.screenshot()) < 0.003,
        `${context}: beam visibly changed a different room`)
    }
    await shot('05-hold-peek')
  })
  await page.locator('.elevation[data-peek]').waitFor({ state: 'detached', timeout: 2500 })
  await opacityReady(0)
  await unchanged()
  if (darkPixels) {
    assert(await comparePixels(page, darkPixels, await targetRoom.screenshot()) < 0.003,
      `${context}: released beam did not restore darkness`)
  }
  await shot('06-release-dark')

  if (testCancellation) {
    await hold(button, async () => {
      await page.locator(`.elevation[data-peek="${door}"]`).waitFor({ timeout: 2500 })
    }, true)
    await page.locator('.elevation[data-peek]').waitFor({ state: 'detached', timeout: 2500 })
    await opacityReady(0)
    await unchanged()
  }
  assert.equal(await stage.getAttribute('data-peek'), null, context)
}

export async function walkPumpStation(page, activate, {
  shot = async () => {},
  midStairs = async () => {},
  holdPeek = desktopPeek(page),
  priorRoom,
  testCancellation = false,
  compareOptics = false,
} = {}) {
  const current = page.locator('[aria-current=location]')
  const cutaways = page.locator('.room-cutaway')
  const viewport = page.viewportSize()
  const known = new Set([0, ...(priorRoom === undefined ? [] : [priorRoom])])

  async function checkRoom(room) {
    const context = `${viewport.width}×${viewport.height} ${placeNames[room]} (${known.size}/${placeNames.length})`
    assert.equal(await current.getAttribute('data-room'), String(room), context)
    assert.equal(await current.innerText(), placeNames[room], context)
    assert(await current.evaluate((label) => label.classList.contains('here')), context)
    await checkCount(page, known.size)
    assert.equal(await page.locator('[data-id=exit]').isVisible(), room === 0, context)

    const enabled = await page.locator('.hatch:enabled, .stair-control:enabled').evaluateAll(
      (nodes) => nodes.map((node) => node.dataset.id).sort(),
    )
    const expected = links.filter(([, a, b]) => a === room || b === room).map(([id]) => id).sort()
    assert.deepEqual(enabled, expected, `${context}: cannot skip rooms or floors`)
    const peeks = await page.locator('button[data-peek]:visible').evaluateAll(
      (nodes) => nodes.map((node) => node.dataset.peek).sort(),
    )
    assert.deepEqual(peeks, links.flatMap(([id, a, b]) => {
      const to = a === room ? b : b === room ? a : undefined
      return ['door0', 'door1', 'door3'].includes(id) && to !== undefined && !known.has(to)
        ? [id.slice(-1)] : []
    }), `${context}: ordinary doors must not peek`)

    const visibility = await cutaways.evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: +node.dataset.room,
        state: node.dataset.light,
        furniture: !!node.querySelector('.room-reveal use'),
        name: document.querySelector(`.bay-label[data-room="${node.dataset.room}"]`)?.textContent,
      })),
    )
    assert.deepEqual(visibility.map(({ id }) => id).sort((a,b) => a-b), [0, 1, 2, 3, 4, 5, 6], context)
    for (const { id, state, furniture, name } of visibility) {
      const expectedLight = id === room ? 'active' : known.has(id) ? 'standby' : 'off'
      assert.equal(state, expectedLight, `${context}: room ${id} light`)
      if (!known.has(id)) {
        assert.equal(furniture, false, `${context}: unrevealed furniture`)
        assert.notEqual(name, placeNames[id], `${context}: unrevealed name`)
        const hatchLabels = await page.locator('button[aria-label]').evaluateAll(
          (nodes) => nodes.map((node) => node.getAttribute('aria-label')),
        )
        assert(!hatchLabels.some((label) => label.includes(placeNames[id])), `${context}: unrevealed a11y name`)
      } else {
        assert(furniture, `${context}: room ${id} is missing revealed furniture`)
        assert.equal(name, placeNames[id], `${context}: discovered name`)
      }
    }
    await checkLayout(page, room, context)
  }

  async function traverseStairs(room) {
    const from = await page.locator('.room-diver').boundingBox()
    const moving = page.locator('.elevation[data-moving]')
    await activate('stairs')
    await moving.waitFor({ timeout: 2500 })
    assert.equal(await page.locator('.hatch:enabled, .stair-control:enabled').count(), 0)
    if (room === 6) {
      await page.waitForFunction(({ start, delta }) =>
        (document.querySelector('.room-diver')?.getBoundingClientRect().top ?? start) < start - delta,
      { start: from.y, delta: viewport.height >= 600 ? 38 : 8 }, { timeout: 2500 })
      await midStairs()
    }
    await moving.waitFor({ state: 'detached', timeout: 3000 })
    const to = await page.locator('.room-diver').boundingBox()
    assert(room === 6 ? to.y < from.y : to.y > from.y, 'diver did not change floor coordinates')
  }

  await checkRoom(0)
  await shot('01-full-2f')
  await shot('02-entry-only')
  await shot('03-dark-rooms')
  if (!known.has(5)) {
    await checkPeek(page, holdPeek, { room: 0, door: 1, target: 5, count: known.size, direction: 'right' },
      async () => {}, false)
  }
  for (const [id, room, evidence] of route) {
    if (id === 'door0' && !known.has(1) && room === 1)
      await checkPeek(page, holdPeek, { room: 0, door: 0, target: 1, count: known.size },
        shot, testCancellation, compareOptics)
    if (id === 'door3' && !known.has(2) && room === 2)
      await checkPeek(page, holdPeek, { room: 6, door: 3, target: 2, count: known.size },
        (name) => name === '05-hold-peek' ? shot('upper-hold-peek') : Promise.resolve(), false)

    if (id === 'stairs') await traverseStairs(room)
    else await activate(id)
    known.add(room)
    await checkRoom(room)
    if (evidence === '07-first-reveal') {
      await page.waitForFunction((id) => {
        const reveal = document.querySelector(`.room-cutaway[data-room="${id}"] .room-reveal`)
        return reveal && Number(getComputedStyle(reveal).opacity) >= 0.98
      }, room, { timeout: 2500 })
    }
    if (evidence) await shot(evidence)
  }
  assert.equal(known.size, placeNames.length)
}
