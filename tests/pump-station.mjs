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

export async function walkPumpStation(page, activate, atControlRoom) {
  const current = page.locator('[aria-current=location]')
  const art = page.locator('.elevation-art')
  const stock = page.locator('.inside .stock')
  const foot = page.locator('.inside footer')
  const exit = page.locator('[data-id=exit]')
  async function checkRoom(room, count, neighbors) {
    assert.equal(await current.innerText(), room)
    assert.match(await stock.innerText(), new RegExp(`${count} / 5`))
    assert.deepEqual(
      await page.locator('.hatch:enabled').evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
      neighbors,
    )
    assert.equal(await exit.isVisible(), room === '入口大厅')
  }
  await checkRoom('入口大厅', 1, ['door0', 'door1'])
  assert.equal(await page.locator('.bay-label').count(), 5)
  assert.equal(await page.locator('.bay-label').filter({ hasText: '未探索' }).count(), 4)
  const [drawing, footer] = await Promise.all([art.boundingBox(), foot.boundingBox()])
  assert(
    drawing && footer && drawing.width > drawing.height && drawing.y + drawing.height < footer.y,
  )
  for (const hatch of await page.locator('.hatch').all()) {
    const size = await hatch.boundingBox()
    assert(size && size.width >= 44 && size.height >= 44)
  }
  for (const [door, room, count, neighbors] of route) {
    await activate(door)
    await checkRoom(room, count, neighbors)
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
