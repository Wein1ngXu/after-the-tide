import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
export async function preview(width = 1280, height = 800, hasTouch = false, { headless = true, nativeLifecycle = false } = {}) {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    headless,
    ...(nativeLifecycle && { ignoreDefaultArgs: [
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ] }),
    args: ['--enable-unsafe-swiftshader'],
  })
  const contextOptions = { viewport: { width, height }, hasTouch }
  const page = nativeLifecycle ? await (await browser.newContext(contextOptions)).newPage()
    : await browser.newPage(contextOptions)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  page.on('requestfailed', (request) => errors.push(`${request.url()}: ${request.failure()?.errorText}`))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  await mkdir('.test-output', { recursive: true })
  await page.goto(pathToFileURL('index.html').href)
  async function shot(name) {
    await page.waitForTimeout(300)
    await page.screenshot({ path: '.test-output/' + name + '.jpg', quality: 89 })
  }
  const click = (id) => page.locator('[data-id="' + id + '"]').click({ timeout: 4000 })
  return { browser, page, errors, shot, click }
}
if (process.argv[1]?.endsWith('preview.mjs')) {
  const { browser, shot, click } = await preview()
  try {
    await shot('base')
    await click('section')
    await shot('side')
    await click('floor')
    await shot('deck')
  } finally {
    await browser.close()
  }
}
