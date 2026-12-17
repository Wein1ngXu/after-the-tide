import assert from 'node:assert/strict'
import { preview } from './preview.mjs'

const { browser, page, errors } = await preview()
const { keyboard } = page
const focusedId = () => page.evaluate(() => document.activeElement?.getAttribute('data-id'))
const room = () => page.locator('[aria-current=location]').innerText()
const label = (id) => page.locator(`[data-id=${id}]`).getAttribute('aria-label')

async function tabTo(id) {
  for (let i = 0; i < 32; i++) {
    if ((await focusedId()) === id) return
    await keyboard.press('Tab')
  }
  assert.fail(`Could not reach ${id} with Tab`)
}

async function cross(id, key, destination) {
  assert.equal(await focusedId(), id)
  await keyboard.press(key)
  await page.waitForFunction(
    (expected) => document.querySelector('[aria-current=location]')?.textContent === expected,
    destination,
    { timeout: 3000 },
  )
  assert.equal(await room(), destination)
  assert.equal(await focusedId(), id, 'Crossing should keep focus on the same physical door')
}

try {
  await tabTo('dive')
  await keyboard.press('Enter')
  await keyboard.down('d')
  await keyboard.down('s')
  await page.waitForFunction(() => Boolean(document.querySelector('[data-id=enter]:enabled')), {
    polling: 'raf',
    timeout: 16000,
  })
  await keyboard.press('e')
  await keyboard.up('s')
  await keyboard.up('d')
  assert.equal(await page.locator('body').getAttribute('class'), 'inside', 'E must enter while near the gate')
  assert.equal(await room(), '入口大厅')
  assert.equal(await focusedId(), 'door0')

  for (const [id, direction, hiddenRoom] of [
    ['door0', /左/, '值班室'],
    ['door1', /右/, '一楼楼梯间'],
  ]) {
    const name = await label(id)
    assert.match(name, direction)
    assert.match(name, /^探索[左右]侧房间$/)
    assert(!name.includes(hiddenRoom), 'The accessible name must not reveal an unexplored room')
  }
  await keyboard.down('q')
  try {
    assert.equal(await page.locator('.elevation').getAttribute('data-peek'), '0')
    assert.equal(await room(), '入口大厅')
    assert.match(await page.locator('.inside .stock').innerText(), /1 \/ 7/)
  } finally {
    await keyboard.up('q')
  }
  assert.equal(await page.locator('.elevation').getAttribute('data-peek'), null)
  await keyboard.down('Enter')
  try {
    for (let i = 0; i < 5; i++) await keyboard.down('Enter')
    assert.equal(await room(), '值班室', 'Repeated Enter must not cross back through the hatch')
  } finally {
    await keyboard.up('Enter')
  }
  assert.match(await label('door0'), /入口大厅/)
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  assert.equal(await focusedId(), 'door0', 'An indoor resize should keep the focused door')

  await tabTo('door2')
  await cross('door2', 'Space', '检修间')
  await cross('door2', 'Enter', '值班室')
  await tabTo('door0')
  await cross('door0', 'Space', '入口大厅')
  assert.match(await label('door0'), /值班室/)
  await keyboard.press('Tab')
  await cross('door1', 'Enter', '一楼楼梯间')
  await tabTo('stairs')
  await keyboard.down('Enter')
  try {
    await page.locator('.elevation[data-moving]').waitFor()
    for (let i = 0; i < 5; i++) await keyboard.down('Enter')
    await page.locator('.elevation:not([data-moving])').waitFor()
    assert.equal(await room(), '二楼楼梯间')
    assert.equal(await focusedId(), 'stairs')
    // Repeat after the next landing has regained focus must not begin the reverse trip.
    await keyboard.down('Enter')
    assert.equal(await room(), '二楼楼梯间')
    assert.equal(await page.locator('.elevation[data-moving]').count(), 0)
  } finally {
    await keyboard.up('Enter')
  }
  await tabTo('door3')
  await cross('door3', 'Space', '设备间')
  await tabTo('door4')
  await cross('door4', 'Enter', '控制室')
  await cross('door4', 'Enter', '设备间')
  await tabTo('door3')
  await cross('door3', 'Enter', '二楼楼梯间')
  await tabTo('stairs')
  await cross('stairs', 'Space', '一楼楼梯间')
  await tabTo('door1')
  await cross('door1', 'Space', '入口大厅')
  assert.match(await page.locator('.inside .stock').innerText(), /7 \/ 7/)
  await tabTo('exit')
  await keyboard.down('Enter')
  try {
    for (let i = 0; i < 5; i++) await keyboard.down('Enter')
  } finally {
    await keyboard.up('Enter')
  }
  assert.equal(await page.locator('body').getAttribute('class'), 'city', 'Repeating Enter must not reenter the station')
  assert.equal(await focusedId(), 'enter')

  await keyboard.press('Space')
  assert.equal(await room(), '入口大厅')
  assert.equal(await focusedId(), 'door0')
  assert.match(await page.locator('.inside .stock').innerText(), /7 \/ 7/)
  assert.deepEqual(errors, [])
  console.log('Keyboard traversal and focus across all seven pump station spaces passed')
} finally {
  await browser.close()
}
