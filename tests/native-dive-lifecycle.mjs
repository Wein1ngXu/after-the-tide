import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { launchNativeChrome } from './native-chrome.mjs'

const { send, on, close, version, headless, executable } = await launchNativeChrome()
const notes = { product: version.product, headless, cases: [] }
const consoleErrors = []
const failures = []
let tab
try {
  console.log(`Raw native CDP: ${version.product}; ${headless ? 'headless=new' : 'headed'}; ${executable}`)
  const initial = (await send('Target.getTargets')).targetInfos.find(target => target.type === 'page')
  const companion = initial?.targetId ?? (await send('Target.createTarget', { url: 'about:blank' })).targetId
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const companionSession = (await send('Target.attachToTarget', { targetId: companion, flatten: true })).sessionId
  tab = (method, params, timeoutMs) => send(method, params, sessionId, timeoutMs)
  const activate = targetId => send('Target.activateTarget', { targetId })
  const showGame = async () => {
    await activate(targetId)
    await tab('Page.bringToFront')
  }
  await tab('Page.enable')
  await tab('Runtime.enable')
  await tab('Emulation.setFocusEmulationEnabled', { enabled: false })
  await send('Emulation.setFocusEmulationEnabled', { enabled: false }, companionSession)
  on('Runtime.exceptionThrown', (event, session) => {
    if (session === sessionId) consoleErrors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text)
  })
  on('Runtime.consoleAPICalled', (event, session) => {
    if (session === sessionId && event.type === 'error') consoleErrors.push(event.args.map(arg => arg.value ?? arg.description).join(' '))
  })
  await showGame()
  const nav = await tab('Page.navigate', { url: pathToFileURL('index.html').href })
  assert.equal(nav.errorText, undefined, nav.errorText)

  async function evaluate(fn, argument, timeoutMs = 5000) {
    const reply = await tab('Runtime.evaluate', {
      expression: `(${fn.toString()})(${JSON.stringify(argument)})`,
      returnByValue: true, awaitPromise: true,
    }, timeoutMs)
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text)
    return reply.result.value
  }
  async function until(fn, argument, description, timeout = 12_000) {
    const deadline = performance.now() + timeout
    let last
    do {
      try {
        last = await evaluate(fn, argument)
        if (last) return last
      } catch (error) {
        if (!/Cannot find context|Execution context was destroyed/.test(error.message)) throw error
      }
      await delay(22)
    } while (performance.now() < deadline)
    throw new Error(`timed out waiting for ${description}`)
  }
  const control = id => `[data-id="${id}"]`
  const dialog = 'dialog[open]'
  const shown = selector => until(sel => {
    const element = document.querySelector(sel)
    return !!element && element.getClientRects().length > 0
  }, selector, selector)
  const text = selector => evaluate(sel => document.querySelector(sel)?.textContent, selector)
  async function mouse(x, y) {
    await tab('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await tab('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  }
  async function click(selector) {
    const hit = await until(sel => {
      const element = document.querySelector(sel)
      if (!element || element.matches(':disabled')) return false
      const { x, y, width, height } = element.getBoundingClientRect()
      const p = { x: x + width / 2, y: y + height / 2 }
      return width && height && element.contains(document.elementFromPoint(p.x, p.y)) && p
    }, selector, `clickable ${selector}`)
    await mouse(hit.x, hit.y)
  }
  const act = id => click(control(id))
  const closeDialog = () => click(`${dialog} button[value=close]`)
  const key = (name, down) => tab('Input.dispatchKeyEvent', {
    type: down ? 'keyDown' : 'keyUp', key: name, code: `Key${name.toUpperCase()}`,
    windowsVirtualKeyCode: name.toUpperCase().charCodeAt(0),
  })
  async function swim(keys, fn, argument, description) {
    for (const k of keys) await key(k, true)
    try { return await until(fn, argument, description) }
    finally { for (const k of [...keys].reverse()) await key(k, false) }
  }
  await shown(control('dive'))
  await evaluate(() => {
    const read = () => {
      const tank = document.querySelector('.hud progress')
      const halfView = Math.max(innerWidth / innerHeight * 18, 19)
      const percent = parseFloat(document.body.style.getPropertyValue('--diverX'))
      const rows = [...document.querySelectorAll('[data-ledger=carried] [data-unit]')]
      return {
        region: document.body.dataset.region, scene: document.body.className,
        visibility: document.visibilityState, at: performance.now(),
        x: (percent / 50 - 1) * halfView,
        depth: Number(document.querySelector('#meters')?.textContent),
        oxygen: tank?.value, tank: tank?.max,
        safeDepth: Number(document.querySelector('#safe-depth')?.textContent),
        carry: Object.fromEntries(rows.map(row => [row.dataset.unit, +row.dataset.count])),
      }
    }
    const probe = { read, events: [], frames: [], armed: false }
    window.tideNativeProbe = probe
    const capture = (event, type) => {
      if (!probe.armed) return
      probe.events.push({ type, isTrusted: event.isTrusted, ...read() })
      if (type === 'visible') {
        const sample = () => {
          if (!probe.armed) return
          probe.frames.push(read())
          if (probe.frames.length < 8) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }
    }
    document.addEventListener('visibilitychange', e => capture(e, document.visibilityState))
    document.addEventListener('freeze', e => capture(e, 'freeze'))
    document.addEventListener('resume', e => capture(e, 'resume'))
  })
  const read = () => evaluate(() => window.tideNativeProbe.read())

  async function go(axis, target, tolerance = 1.15) {
    for (let trial = 0; trial < 14; trial++) {
      const state = await read()
      assert.equal(state.scene, 'city', 'diver should still be in the water')
      const current = state[axis]
      if (Math.abs(current - target) <= tolerance) return
      const sign = target > current ? 1 : -1
      const goal = target - sign * tolerance * 0.78
      const direction = axis === 'x' ? sign === 1 ? 'd' : 'a' : sign === 1 ? 's' : 'w'
      await swim([direction], ({ axis, goal, sign }) => {
        const state = window.tideNativeProbe.read()
        return (state[axis] - goal) * sign >= 0
      }, { axis, goal, sign }, `${axis}→${target}`)
    }
    assert.fail(`could not stop at ${axis}=${target}: ${JSON.stringify(await read())}`)
  }
  const depthLimit = target => swim(['s'], depth =>
    window.tideNativeProbe.read().depth === depth, target, `${target} m depth limit`)
  async function room(id, number) {
    await act(id)
    await shown(`[aria-current=location][data-room="${number}"]`)
  }
  async function startDive(region) {
    await until(id => {
      const meter = document.querySelector('.drift-status')
      return meter?.dataset.region === id &&
        Number(meter.querySelector('.drift-course')?.textContent.match(/(\d+)\s*秒后/)?.[1]) >= 5
    }, region, `safe ${region} diving window`, 55_000)
    const base = await baseState()
    await act('dive')
    await shown(`body.city[data-region="${region}"]`)
    return base
  }
  async function station() {
    const spawn = await read()
    if (spawn.depth < 5 && spawn.x < -7) {
      await swim(['d', 's'], () => Number(document.querySelector('#meters')?.textContent) >= 13.2 &&
        !!document.querySelector('[data-id=enter]:enabled'), null, 'normal diagonal pump approach')
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      if (await evaluate(() => !!document.querySelector('[data-id=enter]:enabled'))) {
        await room('enter', 0)
        return
      }
      await go('depth', 14)
      await go('x', 4)
    }
    assert.fail('could not reach the pump entrance')
  }
  async function take(id) {
    await act(id)
    await click(`${dialog} button[value=take]`)
    await until(() => !document.querySelector('dialog[open]'), null, 'pickup dialog closed')
  }
  function stock() {
    return evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-ledger=stock] [data-unit]')]
      .map(node => [node.dataset.unit, +node.dataset.count])))
  }
  function baseState() {
    return evaluate(() => {
      const panel = document.querySelector('.drift-status')
      const position = panel?.querySelector('.drift-position')?.textContent.match(/(-?\d+) E · (-?\d+) N/)
      return {
        region: panel?.dataset.region, position: position ? position.slice(1).map(Number) : [],
        sounding: panel?.querySelector('.drift-sounding')?.dataset.depth ?? null,
        gear: +document.querySelector('[data-id=equipment]')?.dataset.level,
        steel: +document.querySelector('.actions .stock b')?.textContent,
      }
    })
  }
  async function bank(expected) {
    await act('base')
    if (Object.keys(expected).length) {
      await shown(`${dialog} [data-return=safe]`)
      const actual = await evaluate(() => Object.fromEntries([...document.querySelectorAll('dialog[open] [data-receipt=kept] [data-unit]')]
        .map(node => [node.dataset.unit, +node.dataset.count])))
      assert.deepEqual(actual, expected)
      await closeDialog()
    } else {
      assert.equal(await evaluate(() => document.querySelector('dialog').open), false)
    }
  }

  function unchanged(first, second) {
    for (const key of ['region', 'scene', 'x', 'depth', 'oxygen', 'tank', 'safeDepth', 'carry']) {
      assert.deepEqual(second[key], first[key], `paused state changed: ${key}`)
    }
  }
  async function freezeCase(label, held, expectedRegion, expectedCargo) {
    const record = { label, before: await read() }
    notes.cases.push(record)
    const { before } = record
    assert.equal(before.region, expectedRegion)
    assert.equal(before.visibility, 'visible')
    assert(before.oxygen > 25, `insufficient reserve at ${before.depth} m`)
    assert.deepEqual(before.carry, expectedCargo)
    await evaluate(() => Object.assign(window.tideNativeProbe, { events: [], frames: [], armed: true }) && true)
    let markedFrozen = false
    try {
      if (held) await key(held, true)
      if (held) record.moving = await until(({ x }) => {
        const position = window.tideNativeProbe.read()
        return position.x > x + 0.45 && position
      }, before, 'real rightward movement before freezing')

      await activate(companion)
      await send('Page.bringToFront', {}, companionSession)
      await tab('Page.setWebLifecycleState', { state: 'frozen' })
      markedFrozen = true
      const sentAt = performance.now()
      // A few builds acknowledge CDP without changing lifecycle. Probe only
      // briefly: if observation itself is blocked, keep waiting for thaw.
      await delay(350)
      const suspended = await evaluate(() => window.tideNativeProbe.events.map(event => [event.type, event.isTrusted]),
        null, 450).catch(() => null)
      if (Array.isArray(suspended) && !suspended.length) {
        throw new Error('CDP acknowledged freeze but no native lifecycle events were delivered')
      }
      // Leave margin for delivery of the browser's own freeze event. Both
      // durations are logged; the browser interval remains authoritative.
      await delay(Math.max(0, 10750 - (performance.now() - sentAt)))
      record.hostFrozenMs = performance.now() - sentAt
      await tab('Page.setWebLifecycleState', { state: 'active' })
      markedFrozen = false
      await showGame()
      const events = await until(() => {
        const events = window.tideNativeProbe.events
        return events.some(event => event.type === 'visible') && events
      }, null, 'trusted visible event after thaw', 3500)
      record.events = events
      const names = ['hidden', 'freeze', 'resume', 'visible']
      assert.deepEqual(events.map(event => event.type), names, 'strict native lifecycle order')
      assert(events.every(event => event.isTrusted), 'all four events must be native and trusted')
      const [hidden, freeze, resume, visible] = events
      assert.equal(hidden.visibility, 'hidden')
      assert.equal(freeze.visibility, 'hidden')
      assert.equal(visible.visibility, 'visible')
      assert(resume.at - freeze.at >= 10000, 'the browser must prove at least ten seconds frozen')
      assert(events.every((event, i) => !i || event.at >= events[i - 1].at))
      for (const point of [freeze, resume, visible]) unchanged(hidden, point)
      assert(Number.isFinite(freeze.x))
      assert.equal(freeze.depth, before.depth)
      const maxRate = before.depth > 40 ? 21.1 : before.depth > 25 ? 14.2 : 3.2
      // Confirm a real game update, not a fixed number of monitor frames.
      const resumed = await until(({ oxygen }) => {
        const state = window.tideNativeProbe.read()
        return state.oxygen < oxygen - 0.20 && state
      }, visible, 'the first real post-resume oxygen step', 3500)
      const activeFrames = await evaluate(() => window.tideNativeProbe.frames)
      for (const sample of [...activeFrames, resumed]) {
        unchanged({ ...visible, oxygen: sample.oxygen }, sample)
        assert(visible.oxygen - sample.oxygen <= maxRate * (sample.at - visible.at) / 1000 + 0.25,
          'the simulation charged hidden time when resuming')
      }
      record.resumed = resumed
      console.log(`${label}: trusted ${names.join(' → ')}; ${Math.round(resume.at - freeze.at)} ms; x=${freeze.x.toFixed(3)}, depth=${freeze.depth}, oxygen=${freeze.oxygen.toFixed(4)}, region=${freeze.region}, cargo=${JSON.stringify(freeze.carry)}`)
    } catch (error) {
      record.error = error.message
      failures.push(new Error(`${label}: ${error.message}`, { cause: error }))
      console.error(`${label}: FAILED: ${error.message}`)
    } finally {
      if (markedFrozen) await tab('Page.setWebLifecycleState', { state: 'active' })
      await showGame()
      if (held) await key(held, false)
      record.traces = await evaluate(() => {
        const { events, frames } = window.tideNativeProbe
        window.tideNativeProbe.armed = false
        return { events, frames, visibility: document.visibilityState }
      })
    }
    if (record.traces.visibility !== 'visible') {
      throw new AggregateError(failures,
        `${label}: Chrome remained hidden after reactivation; no remaining scenarios were attempted in this paused tab`)
    }
    return record
  }

  await startDive('city')
  await station()
  await room('door0', 1)
  await take('loot-sealed-supplies')
  await room('door0', 0)
  const priorExploration = await text('.inside .stock')
  assert.match(priorExploration, /2\s*\/\s*7/)
  await act('exit')
  await depthLimit(26)
  await freezeCase('A · 26 m with supplies', null, 'city', { 'sealed-supplies': 1 })
  await bank({ 'sealed-supplies': 1 })
  assert.deepEqual(await stock(), { 'sealed-supplies': 1 })

  await startDive('city')
  await go('depth', 15.9)
  await freezeCase('B · moving in A waters', 'd', 'city', {})
  const atRest = await read()
  await swim(['a'], from => window.tideNativeProbe.read().x <= from - 0.5, atRest.x, 'fresh movement')
  await station()
  assert.equal(await text('.inside .stock'), priorExploration)
  await room('door0', 1)
  assert.equal(await evaluate(() => !!document.querySelector('[data-id=loot-sealed-supplies]')), false)
  await room('door2', 3)
  await take('loot-metal-parts')
  await room('door2', 1)
  await room('door0', 0)
  await room('door1', 5)
  await room('stairs', 6)
  await room('door3', 2)
  await take('loot-electronics')
  await room('door3', 6)
  await room('stairs', 5)
  await room('door1', 0)
  await act('exit')
  await go('x', -13)
  await go('depth', 10)
  await shown('[data-id=inspect-cache][data-site=shallow-junction-box]:enabled')
  await take('inspect-cache')
  await bank({ 'metal-parts': 2, electronics: 2 })
  assert.deepEqual(await stock(), { 'metal-parts': 2, 'sealed-supplies': 1, electronics: 2 })
  await act('equipment')
  await act('upgrade-equipment')
  await shown(`${dialog} .equipment-card[data-level="2"]`)
  await closeDialog()

  await act('deck')
  await act('sounder')
  // For this lifecycle case any legal deck tile is enough. Use real mouse hits
  // and confirm only when the game has validated the preview; the separate
  // construction suite verifies the exact camera-to-cell projection.
  for (const [u, v] of [[.55, .47], [.50, .50], [.53, .42], [.57, .52], [.44, .48], [.49, .43]]) {
    const point = await evaluate(([u, v]) => {
      const x = innerWidth * u, y = innerHeight * v
      return document.elementFromPoint(x, y)?.tagName === 'CANVAS' && { x, y }
    }, [u, v])
    if (!point) continue
    await mouse(point.x, point.y)
    if (await evaluate(() => !!document.querySelector('[data-id=confirm]:enabled'))) break
  }
  await act('confirm')
  await shown('.drift-sounding[data-depth]')
  assert.deepEqual(await stock(), { 'sealed-supplies': 1 })
  const embarked = await startDive('industry')
  assert.equal(embarked.sounding, '46')
  assert.equal(embarked.gear, 2)
  assert.equal(embarked.steel, 74)
  await go('depth', 35)
  await shown('[data-id=inspect-cache][data-site=submerged-switchgear]:enabled')
  await take('inspect-cache')
  await depthLimit(46)
  assert.equal((await read()).safeDepth, 30)
  const c = await freezeCase('C · B waters at 46 m, Lv.2 and sounder', null, 'industry', { electronics: 1 })
  await bank({ electronics: 1 })
  const returned = await baseState()
  c.surface = { embarked, returned }
  assert.equal(returned.region, 'industry')
  assert.equal(returned.sounding, '46')
  assert.equal(returned.gear, 2)
  assert.equal(returned.steel, 74)
  assert(embarked.position.length === 2 && returned.position.length === 2)
  assert(Math.hypot(...embarked.position.map((value, i) => value - returned.position[i])) <= 9,
    'surface position unexpectedly jumped across the locked dive')
  await until(prior => document.querySelector('.drift-position')?.textContent !== prior,
    await text('.drift-position'), 'surface drift resumes')
  assert.deepEqual(await stock(), { 'sealed-supplies': 1, electronics: 1 })
  await startDive('industry')
  await bank({})
  assert.deepEqual(await stock(), { 'sealed-supplies': 1, electronics: 1 }, 'empty return must not repeat settlement')
  assert.deepEqual(consoleErrors, [], 'game console errors')
  if (failures.length) throw new AggregateError(failures, `Native freezes failed in ${failures.length}/3 cases`)
  console.log('Native lifecycle 3/3 passed; equipment, sounder, exploration and inventory preserved')
} finally {
  try {
    await mkdir('.test-output', { recursive: true })
    await writeFile('.test-output/native-lifecycle-trace.json', JSON.stringify(notes, null, 2) + '\n')
  } finally {
    await close()
  }
}
