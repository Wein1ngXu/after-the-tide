import { checkCount, placeNames, probePeekSwitch, walkPumpStation } from './pump-station.mjs'
import { preview } from './preview.mjs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

// An explicit forensic capture command; npm run verify never takes this branch.
if (process.argv[2] === '--capture-repair-evidence') {
  const [tag, htmlPath] = process.argv.slice(3)
  assert(['before', 'after'].includes(tag), 'use before or after as capture tag')
  const { browser, page, shot, errors } = await preview(640, 280, true)
  const tap = (id) => page.locator(`[data-id="${id}"]`).tap({ timeout: 4000 })
  try {
    if (htmlPath) await page.goto(pathToFileURL(htmlPath).href)
    await tap('dive')
    await page.keyboard.down('d')
    await page.keyboard.down('s')
    await page.waitForFunction(
      () => document.querySelector('[data-id=enter]:enabled') &&
        Number(document.querySelector('#meters')?.textContent) >= 13.2,
      null, { timeout: 16000 },
    )
    await page.keyboard.up('s')
    await page.keyboard.up('d')
    await tap('enter')
    const root = '.test-output/'
    const capture = (name) => page.screenshot({
      path: `${root}repair-${tag}-640-${name}.jpg`, quality: 95,
    })
    await capture('lamp')
    const lamp = await page.locator('.room-cutaway[data-room="0"]').evaluate((room) => {
      const direct = room.querySelector('.room-lamp-fixture')
      const definition = document.querySelector('#room-content-0 .room-lamp-fixture')
      const fixture = direct || definition
      const label = document.querySelector('.bay-label[data-room="0"]').getBoundingClientRect()
      const rect = fixture.getBBox()
      // Resolve the old defs instance through the shared SVG's screen transform.
      const matrix = fixture.getScreenCTM()
      const a = new DOMPoint(rect.x, rect.y).matrixTransform(matrix)
      const b = new DOMPoint(rect.x + rect.width, rect.y + rect.height).matrixTransform(matrix)
      const width = Math.max(0, Math.min(b.x, label.right) - Math.max(a.x, label.left))
      const height = Math.max(0, Math.min(b.y, label.bottom) - Math.max(a.y, label.top))
      return { direct: Boolean(direct), intersection: [width, height], lampHeight: b.y - a.y }
    })
    const rays = await probePeekSwitch(page, {
      touch: true,
      duringSwitch: async () => {
        await page.waitForFunction(() =>
          Number(getComputedStyle(document.querySelector('.peek-ray[data-port="1"]')).opacity) > 0.35)
        await capture('switch')
      },
    })
    await tap('door1')
    await capture('stair-controls')
    const hatch = await page.locator('[data-id=door1]').boundingBox()
    const edgeTarget = await page.evaluate(({ x, y }) =>
      document.elementFromPoint(x + 38, y + 7)?.closest('button')?.dataset.id, hatch)
    await page.touchscreen.tap(hatch.x + 38, hatch.y + 7)
    if (!(await page.locator('.elevation[data-moving]').count())) {
      assert.equal(await page.locator('[aria-current=location]').getAttribute('data-room'), '0')
      await tap('door1')
      await tap('stairs')
    }
    await page.locator('.elevation[data-moving]').waitFor({ timeout: 2500 })
    await page.waitForTimeout(250) // Match the same point in the reproduced climb.
    await capture('mid-stair')
    await page.locator('.elevation[data-moving]').waitFor({ state: 'detached', timeout: 3000 })
    assert.equal(await page.locator('[aria-current=location]').getAttribute('data-room'), '6')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({
      tag, edgeTarget, lamp, frameCount: rays.length,
      firstDoubleRayFrame: rays.find(({ rays }) => rays.length > 1) || null,
      maxSimultaneousRays: Math.max(...rays.map(({ rays }) => rays.length)),
    }))
  } finally {
    await browser.close()
  }
  process.exit(0)
}

const { browser, page, errors, shot, click } = await preview()
const hint = () => page.locator('.hint').innerText()
const stock = () => page.locator('.stock b').innerText()
async function tapCargoCell() {
  const { x, y } = await page.evaluate(() =>
    window.__tideBuildProbe().cells.find(c => c.cellX === 5 && c.cellZ === 3))
  await page.mouse.click(x, y)
}
try {
  await page.goto(page.url() + '?tide-build-probe')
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
  await tapCargoCell()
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
    tapAt: (x, y) => page.mouse.click(x, y),
    testCancellation: true,
    compareOptics: true,
  })
  await shot('rooms')
  await click('exit')
  assert(await page.locator('[data-id=enter]').isEnabled())
  assert.equal(await page.locator('#meters').innerText(), depthAtGate)
  assert(Number(await page.locator('#oxygen').innerText()) >= oxygenAtGate - 1)
  for (let cycle = 1; cycle <= 20; cycle++) {
    await click('enter')
    await checkCount(page, placeNames.length)
    await click('exit')
    assert.equal(await page.locator('#meters').innerText(), depthAtGate, `desktop cycle ${cycle}`)
  }
  await click('base')
  assert.equal(await stock(), '74')
  await click('deck')
  await click('remove')
  await tapCargoCell()
  await click('confirm')
  assert.equal(await stock(), '80')
  assert.deepEqual(errors, [])
  console.log('1280×800 offline desktop passed: seven spaces, build/refund, 20 reentries and edge-safe stairs')
} finally {
  await browser.close()
}
