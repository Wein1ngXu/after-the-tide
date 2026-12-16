import assert from 'node:assert/strict'
import { preview } from './preview.mjs'
const { browser, page, shot, errors } = await preview(844, 390, true)
const tap = (id) => page.locator('[data-id="' + id + '"]').tap({ timeout: 4000 })
try {
  await shot('phone')
  await tap('deck')
  await tap('cargo')
  await page.touchscreen.tap(450, 190)
  await tap('rotate')
  await shot('phone-build')
  await tap('confirm')
  await tap('dive')
  await shot('phone-city')
  const cdp = await page.context().newCDPSession(page)
  const points = await Promise.all(
    ['down', 'right'].map(async (dir, id) => {
      const { x, y, width, height } = await page.locator('[data-dir=' + dir + ']').boundingBox()
      return { x: x + width / 2, y: y + height / 2, id }
    }),
  )
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
  await page.waitForSelector('[data-id=enter]:enabled', { timeout: 12000 })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await tap('enter')
  await tap('door0')
  await shot('phone-room')
  await tap('door0')
  await tap('exit')
  await tap('base')
  assert.equal(await page.locator('.stock b').innerText(), '74')
  assert.deepEqual(errors, [])
  console.log('Landscape touch route passed, placed module retained')
} finally {
  await browser.close()
}
