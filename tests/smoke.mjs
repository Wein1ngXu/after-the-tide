import { checkCount, placeNames, walkPumpStation } from './pump-station.mjs'
import { preview } from './preview.mjs'
import assert from 'node:assert/strict'
const { browser, page, errors, shot, click } = await preview()
const hint = () => page.locator('.hint').innerText()
const stock = () => page.locator('.stock b').innerText()
try {
  await shot('base')
  await click('help')
  await page.locator('dialog button').click()
  await click('section')
  await shot('side')
  await click('floor')
  for (const floor of ['upper', 'lower', 'deck']) {
    await click(floor)
    await shot(floor)
  }
  await click('cargo')
  await page.mouse.click(707, 387)
  await page.keyboard.press('r')
  console.log(await hint())
  await shot('selected')
  await click('confirm')
  assert.equal(await stock(), '74')
  await click('iso')
  await click('dive')
  await shot('city')
  await page.keyboard.down('d')
  await page.keyboard.down('s')
  await page.waitForFunction(
    () => Boolean(document.querySelector('[data-id=enter]:enabled')) &&
      Number(document.querySelector('#meters')?.textContent) >= 13.2,
    null,
    { polling: 'raf', timeout: 16000 },
  )
  await page.keyboard.up('s')
  await page.keyboard.up('d')
  await shot('gate')
  const depthAtGate = await page.locator('#meters').innerText()
  const oxygenAtGate = Number(await page.locator('#oxygen').innerText())
  await page.keyboard.press('e')
  await shot('inside')
  await walkPumpStation(page, click, {
    shot: async (phase) => {
      if (phase === '03-dark-rooms') {
        await page.locator('.room-cutaway[data-room="1"]').screenshot({
          path: '.test-output/03-dark-rooms.jpg', quality: 92,
        })
      } else if (phase === '04-at-peek-port') {
        await page.screenshot({ path: '.test-output/04-at-peek-port.jpg', quality: 92 })
      } else await shot(phase)
    },
    midStairs: () => page.screenshot({ path: '.test-output/10-stair-in-motion.jpg', quality: 92 }),
    testCancellation: true,
    compareOptics: true,
  })
  await shot('rooms')
  await click('exit')
  assert(await page.locator('[data-id=enter]').isEnabled())
  assert.equal(await page.locator('#meters').innerText(), depthAtGate)
  assert(Number(await page.locator('#oxygen').innerText()) >= oxygenAtGate - 1)
  await click('enter')
  await checkCount(page, placeNames.length)
  await click('exit')
  await click('base')
  assert.equal(await stock(), '74')
  await click('deck')
  await click('remove')
  await page.mouse.click(707, 387)
  await click('confirm')
  assert.equal(await stock(), '80')
  assert.deepEqual(errors, [])
  console.log('Desktop offline base, city, and two-floor route passed')
} finally {
  await browser.close()
}
