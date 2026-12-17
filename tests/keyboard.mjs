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
    ['door1', /右/, '设备间'],
  ]) {
    const name = await label(id)
    assert.match(name, direction)
    assert.match(name, /^探索[左右]侧房间$/)
    assert(!name.includes(hiddenRoom), 'The accessible name must not reveal an unexplored room')
  }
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

  await keyboard.press('Shift+Tab')
  await cross('door2', 'Space', '检修间')
  await cross('door2', 'Enter', '值班室')
  await keyboard.press('Tab')
  await cross('door0', 'Space', '入口大厅')
  assert.match(await label('door0'), /值班室/)
  await keyboard.press('Tab')
  await cross('door1', 'Enter', '设备间')
  await keyboard.press('Tab')
  await cross('door3', 'Space', '控制室')
  await cross('door3', 'Enter', '设备间')
  await keyboard.press('Shift+Tab')
  await cross('door1', 'Space', '入口大厅')
  assert.match(await page.locator('.inside .stock').innerText(), /5 \/ 5/)

  await keyboard.press('Tab')
  assert.equal(await focusedId(), 'exit')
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
  assert.match(await page.locator('.inside .stock').innerText(), /5 \/ 5/)
  assert.deepEqual(errors, [])
  console.log('Keyboard traversal and focus across all five pump station rooms passed')
} finally {
  await browser.close()
}
