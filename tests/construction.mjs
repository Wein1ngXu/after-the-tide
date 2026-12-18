import assert from 'node:assert/strict'
import { preview } from './preview.mjs'

const viewports = [[1280, 800], [844, 390], [667, 375], [568, 320], [640, 280]]
const plans = [
  ['deck', 'cargo', 5, 3, 6, true],
  ['deck', 'solar', 5, 3, 8, false],
  ['deck', 'home', 5, 3, 12, false],
  ['deck', 'plant', 9, 6, 5, false],
  ['upper', 'plant', 0, 2, 5, false],
  ['lower', 'float', 0, 0, 10, false],
]
for (const [w, h] of viewports) {
  const touch = w !== 1280
  const { browser, page, errors } = await preview(w, h, touch)
  const btn = id => page.locator(`[data-id="${id}"]`)
  const click = id => touch ? btn(id).tap({ timeout: 5000 }) : btn(id).click({ timeout: 5000 })
  const read = () => page.evaluate(() => window.__tideBuildProbe())
  async function pick(cellX, cellZ) {
    const p = (await read()).cells.find(c => c.cellX === cellX && c.cellZ === cellZ)
    assert(p, `invalid test tile ${cellX},${cellZ}`)
    assert(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', p),
      `${w}×${h}: HUD covers tile ${cellX},${cellZ}`)
    if (touch) await page.touchscreen.tap(p.x, p.y)
    else await page.mouse.click(p.x, p.y)
  }
  const stock = () => page.locator('.stock b').textContent().then(Number)
  try {
    await page.goto(page.url() + '?tide-build-probe')
    for (const [floor, kind, x, z, cost, rotate] of plans) {
      await click(floor)
      await click(kind)
      if (rotate) {
        await pick(9, 2)
        assert.match(await page.locator('.hint').innerText(), /超出网格/)
        assert.equal(await btn('confirm').count(), 0)
        assert.equal(await stock(), 80)
        await click('rotate')
      }
      await pick(x, z)
      const expected = { floor, kind, x, z, turn: rotate ? 1 : 0 }
      assert.deepEqual((await read()).selected, expected)
      assert.equal(await stock(), 80)
      await click('confirm')
      assert.equal(await stock(), 80 - cost)
      assert((await read()).units.some(u => Object.entries(expected).every(([k,v]) => u[k] === v)))
      await click('remove')
      await pick(x, z)
      assert.deepEqual((await read()).selected, expected)
      await click('confirm')
      assert.equal(await stock(), 80)
      assert(!(await read()).units.some(u => Object.entries(expected).every(([k,v]) => u[k] === v)))
    }
    assert.deepEqual(errors, [])
    console.log(`${w}x${h} ${touch ? 'touch' : 'mouse'}: cargo rotation/bounds, solar, home, plant, upper deck and floats; six exact placements and refunds`)
  } finally {
    await browser.close()
  }
}
