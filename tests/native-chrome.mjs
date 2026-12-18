import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

async function chromeBinary() {
  const override = process.env.TIDE_NATIVE_CHROME || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  const local = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  const choices = override ? [resolve(override)] : process.platform === 'win32'
    ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], local].filter(Boolean)
      .map(root => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')]
      : ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium']
  for (const path of choices) {
    if (await access(path, constants.X_OK).then(() => true, () => false)) return path
  }
  throw new Error('Full Chrome not found. Set TIDE_NATIVE_CHROME to a Chrome (not headless-shell) executable.')
}

export async function launchNativeChrome() {
  const executable = await chromeBinary()
  const profile = await mkdtemp(join(tmpdir(), 'tide-native-chrome-'))
  const environmentHasDisplay = ['win32', 'darwin'].includes(process.platform) ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
  const headless = process.env.TIDE_NATIVE_HEADLESS === '1' ||
    (!environmentHasDisplay && process.env.TIDE_NATIVE_HEADLESS !== '0')
  const proc = spawn(executable, [
    '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--window-size=1280,900',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-extensions', '--enable-unsafe-swiftshader',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    ...(headless ? ['--headless=new'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true })
  const [input, output] = proc.stdio.slice(3)
  const pending = new Map()
  const handlers = new Map()
  let id = 0, buffered = '', stderr = '', running = true
  proc.stderr?.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-6000) })
  function stop(error) {
    running = false
    for (const command of pending.values()) {
      clearTimeout(command.timeout)
      command.reject(error)
    }
    pending.clear()
  }
  proc.on('error', stop)
  proc.on('exit', (code, signal) => stop(new Error(`Chrome exited ${code ?? signal}: ${stderr.trim()}`)))
  input?.on('error', stop)
  output?.on('error', stop)
  output?.setEncoding('utf8').on('data', chunk => {
    buffered += chunk
    for (let separator; (separator = buffered.indexOf('\0')) !== -1;) {
      const frame = buffered.slice(0, separator)
      buffered = buffered.slice(separator + 1)
      if (!frame) continue
      const message = JSON.parse(frame)
      if (message.id) {
        const command = pending.get(message.id)
        if (!command) continue
        pending.delete(message.id)
        clearTimeout(command.timeout)
        if (message.error) command.reject(new Error(`${command.method}: ${message.error.message}`))
        else command.resolve(message.result)
      } else {
        for (const handler of handlers.get(message.method) ?? []) handler(message.params ?? {}, message.sessionId)
      }
    }
  })
  function send(method, params = {}, sessionId, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      if (!running) return reject(new Error(`Chrome unavailable: ${stderr.trim()}`))
      const request = ++id
      const timeout = setTimeout(() => {
        pending.delete(request)
        reject(new Error(`CDP timeout: ${method}`))
      }, timeoutMs)
      pending.set(request, { method, resolve, reject, timeout })
      input.write(JSON.stringify({ id: request, method, params, sessionId }) + '\0')
    })
  }
  function on(method, handler) {
    if (!handlers.has(method)) handlers.set(method, [])
    handlers.get(method).push(handler)
  }
  async function close() {
    if (running) await send('Browser.close', {}, undefined, 2000).catch(() => {})
    if (proc.exitCode === null) {
      await Promise.race([new Promise(done => proc.once('exit', done)), delay(1500)])
      if (proc.exitCode === null) proc.kill()
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
  try {
    const version = await send('Browser.getVersion')
    return { send, on, close, version, headless, executable }
  } catch (error) {
    await close()
    throw new Error(
      `Chrome startup failed (${executable}, ${headless ? 'headless=new' : 'headed'}): ${error.message}${stderr.trim() ? '\n' + stderr.trim() : ''}`,
      { cause: error },
    )
  }
}
