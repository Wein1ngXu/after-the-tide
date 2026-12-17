import assert from 'node:assert/strict'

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

export async function walkPumpStation(page, activate, atControlRoom, atFirstDiscovery = async () => {}) {
  const current = page.locator('[aria-current=location]')
  const art = page.locator('.elevation-art')
  const stock = page.locator('.inside .stock')
  const foot = page.locator('.inside footer')
  const exit = page.locator('[data-id=exit]')
  const cutaways = page.locator('.room-cutaway')
  async function checkRoom(room, count, neighbors) {
    assert.equal(await current.innerText(), room)
    assert.match(await stock.innerText(), new RegExp(`${count} / 5`))
    assert.deepEqual(
      await page.locator('.hatch:enabled').evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
      neighbors,
    )
    assert.equal(await exit.isVisible(), room === '入口大厅')
    assert.equal(await cutaways.count(), 5)
    assert.equal(await page.locator('.room-cutaway[data-light=active]').count(), 1)
    assert.equal(await page.locator('.room-cutaway[data-light=standby]').count(), count - 1)
    assert.equal(await page.locator('.room-cutaway[data-light=off]').count(), 5 - count)
    const lamps = await cutaways.evaluateAll((nodes) =>
      nodes.map((node) => ({
        state: node.dataset.light,
        opacity: Number(getComputedStyle(node.querySelector('.room-lamp-beam')).opacity),
      })),
    )
    for (const { state, opacity } of lamps) {
      assert.equal(opacity, { active: 1, standby: 0.65, off: 0 }[state])
    }
  }
  await checkRoom('入口大厅', 1, ['door0', 'door1'])
  assert.equal(await page.locator('.bay-label').count(), 5)
  assert.equal(await page.locator('.bay-label').filter({ hasText: '未探索' }).count(), 4)
  const [drawing, footer] = await Promise.all([art.boundingBox(), foot.boundingBox()])
  assert(
    drawing && footer && drawing.width > drawing.height && drawing.y + drawing.height < footer.y,
  )
  const hatches = await page.locator('.hatch').all()
  const frames = await page.locator('.hatch-frame').all()
  assert.equal(hatches.length, 4)
  assert.equal(frames.length, 4)
  for (const [index, hatch] of hatches.entries()) {
    const [hit, frame] = await Promise.all([hatch.boundingBox(), frames[index].boundingBox()])
    assert(hit && hit.width >= 44 && hit.height >= 44)
    assert(frame && Math.abs(hit.x + hit.width / 2 - (frame.x + frame.width / 2)) < 1)
    assert(hit.y + hit.height / 2 > frame.y && hit.y + hit.height / 2 < frame.y + frame.height)
  }
  for (const [door, room, count, neighbors] of route) {
    await activate(door)
    await checkRoom(room, count, neighbors)
    if (count === 2) await atFirstDiscovery()
    if (room === '控制室') await atControlRoom()
  }
  assert.deepEqual(await page.locator('.bay-label').allTextContents(), [
    '检修间',
    '值班室',
    '入口大厅',
    '设备间',
    '控制室',
  ])
}
