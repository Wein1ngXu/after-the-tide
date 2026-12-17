import assert from 'node:assert/strict'

const roomsInOrder = ['检修间', '值班室', '入口大厅', '设备间', '控制室']
const route = [
  ['door0', '值班室', 2, ['door2', 'door0']],
  ['door2', '检修间', 3, ['door2']],
  ['door2', '值班室', 3, ['door2', 'door0']],
  ['door0', '入口大厅', 3, ['door0', 'door1']],
  ['door1', '设备间', 4, ['door1', 'door3']],
  ['door3', '控制室', 5, ['door3']],
  ['door3', '设备间', 5, ['door1', 'door3']],
  ['door1', '入口大厅', 5, ['door0', 'door1']],
]

async function checkLayout(page, current, context) {
  const layout = await page.locator('.elevation').evaluate((section) => {
    const first = (selector) => document.querySelector(selector)
    const all = (selector) => [...section.querySelectorAll(selector)]
    function box(node) {
      if (!node) return null
      const { x, y, width, height, right, bottom } = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return {
        x,
        y,
        width,
        height,
        right,
        bottom,
        visible: width > 0 && height > 0 && style.visibility === 'visible' && +style.opacity > 0,
      }
    }
    const viewport = {
      x: 0,
      y: 0,
      right: innerWidth,
      bottom: innerHeight,
    }
    const diver = first('.room-diver')
    return {
      viewport,
      hasOverflow: document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight,
      drawing: box(first('.elevation-art')),
      header: box(first('.inside header')),
      footer: box(first('.inside footer')),
      exit: box(first('[data-id=exit]')),
      stockFont: parseFloat(getComputedStyle(first('.inside .stock')).fontSize),
      diver: box(diver),
      diverRoom: diver?.dataset.room,
      diverCount: all('.room-diver').length,
      frames: all('.hatch-frame').map(box),
      hatches: all('.hatch').map((button) => {
        const hit = box(button)
        // The actual hit area must remain clickable independently of the smaller visible face.
        const points = [
          [hit.x + hit.width / 2, hit.y + hit.height / 2],
          [hit.x + hit.width / 2, hit.y + 3],
          [hit.x + hit.width / 2, hit.bottom - 3],
        ]
        return {
          id: button.dataset.id,
          hit,
          face: box(button.querySelector('.hatch-face')),
          correctlyTargeted: button.disabled || points.every(([x, y]) =>
            document.elementFromPoint(x, y)?.closest('.hatch') === button),
        }
      }),
      bays: all('.room-cutaway').map((room) => ({
        id: room.dataset.room,
        bounds: box(room),
        fixture: box(room.querySelector('.room-lamp-fixture')),
        label: box(section.querySelector(`.bay-label[data-room="${room.dataset.room}"]`)),
      })),
    }
  })

  const { viewport, drawing, header, footer, exit, diver, frames, hatches, bays } = layout
  const check = (condition, reason) => assert(condition, `${context}: ${reason}`)
  // Leave a subpixel tolerance for browser rounding, not for visible intersections.
  const contains = (outer, inner) =>
    outer && inner && inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
    inner.right <= outer.right + 0.5 && inner.bottom <= outer.bottom + 0.5
  const intersects = (a, b) =>
    Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.25 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.25

  check(!layout.hasOverflow, 'page overflows the viewport')
  check(drawing?.visible && drawing.width > drawing.height && contains(viewport, drawing),
    'sideview SVG is clipped or hidden')
  for (const [label, box] of [['header', header], ['footer', footer], ...(exit ? [['exit', exit]] : [])]) {
    check(box?.visible && contains(viewport, box) && !intersects(box, drawing),
      `${label} is clipped or overlaps the building`)
  }
  check(layout.stockFont >= 12, 'exploration count is too small or hidden')

  const currentRoomId = await current.getAttribute('data-room')
  const activeBay = bays.find(({ id }) => id === currentRoomId)
  check(layout.diverCount === 1 && currentRoomId !== null && layout.diverRoom === currentRoomId,
    'one diver must belong to the current room')
  check(diver?.visible && diver.width >= 8 && diver.height >= 12 && contains(drawing, diver),
    'diver is hidden, clipped, or too small to distinguish')
  check(activeBay?.bounds && diver.x > activeBay.bounds.x && diver.right < activeBay.bounds.right &&
    Math.abs(diver.bottom - activeBay.bounds.bottom) <= 4,
  'diver does not stand on the current room floor')

  check(hatches.length === 4 && frames.length === 4, 'expected four hatch controls and frames')
  for (const [index, { id, hit, face, correctlyTargeted }] of hatches.entries()) {
    const frame = frames[index]
    const cx = hit.x + hit.width / 2
    const cy = hit.y + hit.height / 2
    check(hit.visible && hit.width >= 44 && hit.height >= 44 && contains(drawing, hit),
      `${id} hit area is smaller than 44x44 or clipped`)
    check(face?.visible && contains(hit, face) && !intersects(face, diver),
      `${id} visible face is clipped or overlaps the diver`)
    check(frame?.visible && Math.abs(cx - (frame.x + frame.width / 2)) < 1 &&
      cy > frame.y && cy < frame.bottom,
    `${id} is misaligned with its frame`)
    check(correctlyTargeted, `${id} hit area is intercepted by another element`)
  }

  check(bays.length === 5, 'expected five complete rooms')
  for (const { id, bounds, label, fixture } of bays) {
    const coveredHeight = label && fixture
      ? Math.max(0, Math.min(label.bottom, fixture.bottom) - Math.max(label.y, fixture.y))
      : Infinity
    check(bounds?.visible && contains(drawing, bounds), `room ${id} is clipped`)
    check(label?.visible && contains(drawing, label), `room ${id} label is clipped or hidden`)
    check(fixture?.visible && contains(drawing, fixture) &&
      (!intersects(fixture, label) || fixture.height - coveredHeight >= 1),
    `room ${id} label covers its lamp fixture`)
  }
}

export async function walkPumpStation(page, activate, atControlRoom, atFirstDiscovery = async () => {}, priorRoom) {
  const current = page.locator('[aria-current=location]')
  const stock = page.locator('.inside .stock')
  const exit = page.locator('[data-id=exit]')
  const cutaways = page.locator('.room-cutaway')
  const labels = page.locator('.bay-label')
  const viewport = page.viewportSize()
  const known = new Set(['入口大厅', ...(priorRoom ? [priorRoom] : [])])
  async function checkRoom(room, count, neighbors) {
    const context = `${viewport.width}×${viewport.height} ${room} (${count}/5)`
    assert.equal(await current.innerText(), room, context)
    assert(await current.evaluate((label) => label.classList.contains('here')), context)
    assert.match(await stock.innerText(), new RegExp(`${count} / 5`), context)
    assert.deepEqual(await labels.allTextContents(),
      roomsInOrder.map((name) => known.has(name) ? name : '未探索'), context)
    assert.deepEqual(
      await page.locator('.hatch:enabled').evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
      neighbors,
      context,
    )
    assert.equal(await exit.isVisible(), room === '入口大厅', context)
    const currentId = await current.getAttribute('data-room')
    const lamps = await cutaways.evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: node.dataset.room,
        state: node.dataset.light,
        opacity: Number(getComputedStyle(node.querySelector('.room-lamp-beam')).opacity),
      })),
    )
    assert.equal(lamps.length, 5, context)
    for (const [index, { id, state, opacity }] of lamps.entries()) {
      const expected = id === currentId ? 'active' : known.has(roomsInOrder[index]) ? 'standby' : 'off'
      assert.equal(state, expected, `${context}: ${roomsInOrder[index]} lamp state`)
      assert.equal(opacity, { active: 1, standby: 0.65, off: 0 }[state], context)
    }
    await checkLayout(page, current, context)
  }
  await checkRoom('入口大厅', known.size, ['door0', 'door1'])
  for (const [door, room, count, neighbors] of route) {
    known.add(room)
    assert(known.size >= count)
    await activate(door)
    await checkRoom(room, known.size, neighbors)
    if (known.size === 2) await atFirstDiscovery()
    if (room === '控制室') await atControlRoom()
  }
  assert.deepEqual(await labels.allTextContents(), roomsInOrder)
}
