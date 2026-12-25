import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hostPaths, loadPty, openLimits, privateSession, readCard, terminalText, unreadableScreen } from './quota.mjs'
import activate, { deactivate, displayUsage } from './worker.mjs'

const standard = [
  '│ Usage & Limits │', '│ ◉ Standard | ○ Droid Core | ○ Extra Usage │',
  '│ 5-hour   0%   Use Droid to start │',
  '│ Weekly   \x1b[33m42%\x1b[96X\x1b[96C↻ 2 days │',
  '│ Monthly  17%    ↻ 13 days │'
].join('\n')

test('activation sends the short loading hint to the existing status item', async () => {
  const calls = []
  const startup = activate({
    host: { async call(method, fields) { calls.push([method, fields]) } },
    commands: { register() {} }
  })
  deactivate()
  await startup
  assert.deepEqual(calls, [['statusBar.update', { id: 'usage', tooltip: 'Reading usage…' }]])
})

test('the status bar uses all three reported percentages, including a genuine zero', () => {
  const card = readCard(terminalText(standard))
  assert.equal(card.pool, 'Standard')
  assert.deepEqual(card.windows.weekly, { percent: 42, reset: '2 days' })
  const time = new Date(2026, 0, 1, 9, 41, 27)
  const status = displayUsage(card, time)
  assert.equal(status.text, 'Droid 5h 0% · W 42% · M 17%')
  const updated = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  assert.deepEqual(status.tooltip.split('\u2003│\u2003'), [
    '5 hours\u20020% used\u2002Starts on first use',
    'Weekly\u200242% used\u2002↻ 2 days',
    'Monthly\u200217% used\u2002↻ 13 days',
    'Updated ' + updated + ' · Every 2 min · Click to refresh'
  ])
  assert.equal(status.tone, 'neutral')
})

test('an unlimited window is distinct from zero, and Core is labeled', () => {
  const core = standard.replace('◉ Standard | ○ Droid Core', '○ Standard | ◉ Droid Core')
    .replace('0%   Use Droid to start', 'Unlimited').replace('42%', '100%')
  const card = readCard(terminalText(core))
  assert.equal(card.windows.fiveHour.percent, null)
  const status = displayUsage(card, new Date())
  assert.match(status.text, /^Droid Core 5h ∞ · W 100%/)
  assert.equal(status.tooltip.split('│')[0].trimEnd(), '5 hours\u2002Unlimited')
  assert.doesNotMatch(status.tooltip, /Factory Droid|Standard|Droid Core/)
  assert.equal(status.tone, 'danger')
})

test('a partial repaint, missing window or invalid percentage is not usage', () => {
  assert.equal(readCard('/limits Manage credit usage limits'), null)
  assert.equal(readCard(standard + '\nUsage & Limits\n◉ Standard\n5-hour 0%'), null)
  assert.equal(readCard(standard.replace('17%', '210%')), null)
})

test('macOS resolves a Finder-launched app, Factory CLI and private workspace', () => {
  const paths = hostPaths('darwin', '/Users/Test User', { PATH: '/usr/bin:/bin' },
    '/Volumes/Apps/Orca.app/Contents/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper')
  assert.equal(paths.cwd, '/Users/Test User/Library/Caches/OrcaDroidUsage/workspace')
  assert.equal(paths.ptyPackages[0], '/Volumes/Apps/Orca.app/Contents/Resources/node_modules/node-pty')
  assert.equal(paths.executables[0], '/Users/Test User/.local/bin/droid')
  assert.ok(paths.executables.includes('/usr/local/bin/droid'))
  assert.ok(paths.executables.includes('/opt/homebrew/bin/droid'))
  assert.ok(paths.sessionDirs.includes('/Users/Test User/.factory/sessions/-Users-Test-User-Library-Caches-OrcaDroidUsage-workspace'))
})

test('Windows reuses the original quota workspace and the per-user Orca installation', () => {
  const paths = hostPaths('win32', 'C:\\Users\\test', { LOCALAPPDATA: 'D:\\Local', PATH: 'D:\\Tools;.' },
    'C:\\Program Files\\nodejs\\node.exe')
  assert.equal(paths.cwd, 'D:\\Local\\OrcaDroidUsage\\workspace')
  assert.ok(paths.ptyPackages.includes('D:\\Local\\Programs\\orca\\resources\\node_modules\\node-pty'))
  assert.deepEqual(paths.executables, ['C:\\Users\\test\\bin\\droid.exe', 'D:\\Tools\\droid.exe'])
  assert.deepEqual(paths.sessionDirs, ['C:\\Users\\test\\.factory\\sessions\\-D-Local-OrcaDroidUsage-workspace'])
})

test('only a matching session header can be resumed', t => {
  const dir = mkdtempSync(join(tmpdir(), 'orca-quota-'))
  const id = '12345678-abcd-4123-8abc-123456789abc'
  const file = join(dir, id + '.jsonl')
  t.after(() => { unlinkSync(file); rmdirSync(dir) })
  const write = header => writeFileSync(file, JSON.stringify(header) + '\n', 'utf8')
  write({ type: 'session_start', id, cwd: join(dir, 'elsewhere') })
  assert.equal(privateSession(dir, dir), undefined)
  write({ type: 'session_start', id: 'different', cwd: dir })
  assert.equal(privateSession(dir, dir), undefined)
  write({ type: 'session_start', id, cwd: dir })
  assert.equal(privateSession(dir, dir), id)
})

test('Unix terminal redraws with OSC titles and CRLF still show all three windows', () => {
  const raw = '\x1b]0;Droid\x07\x1b[2J\x1b[H' + standard.replaceAll('\n', '\r\n')
  assert.deepEqual(readCard(terminalText(raw)), readCard(terminalText(standard)))
})

test('a private PTY reads the active Core tab and closes after the result', async () => {
  const writes = []
  let receive
  let killed = false
  const core = standard.replace('◉ Standard | ○ Droid Core', '○ Standard | ◉ Droid Core')
    .replace('42%', '81%')
  const output = new Map([
    ['/limits', '/limits  Manage credit usage limits'], ['\r', standard + '\r\nYou are currently using Droid Core'],
    ['\t', core]
  ])
  const pty = { spawn(executable, args, options) {
    assert.equal(executable, '/test/droid')
    assert.deepEqual(args.slice(-2), ['--resume', 'private-session'])
    assert.equal(options.env.FACTORY_SESSION_KIND, 'local-only')
    assert.equal(options.cwd, '/test/private')
    return {
      onData(callback) { receive = callback; queueMicrotask(() => receive('? for help')) },
      onExit() {},
      write(input) { writes.push(input); queueMicrotask(() => receive(output.get(input))) },
      kill() { killed = true }
    }
  } }
  const card = await openLimits(pty, '/test/droid', '/test/private', 'private-session')
  assert.equal(card.pool, 'Droid Core')
  assert.equal(card.windows.weekly.percent, 81)
  assert.deepEqual(writes, ['/limits', '\r', '\t'])
  assert.equal(killed, true)
})

// Screen text captured from Droid CLI 1.36.1, which reports the share left.
const rateLimits = [
  '│ ⓘ How Factory\'s usage works │',
  '│ ● You are using Standard Usage. │',
  '╰──────╯', '╭──────╮',
  '│ Rate limits │', '│ │',
  '│ ◉ Standard | ○ Droid Core | ○ Extra Usage │', '│ │',
  '│ 5-hour 89% left ↻ 4h 30min │', '│ ██████░░░░ │', '│ │',
  '│ Weekly 78% left ↻ 5 days │', '│ ██████░░░░ │', '│ │',
  '│ Monthly 36% left ↻ 7 days │', '│ ██████░░░░ │', '│ │',
  '│ When limit is reached │', '│ > Switch to Droid Core │',
  '╰──────╯', ' ↑↓ navigate Enter select Tab switch tab Esc close'
].join('\r\n')

test('the Rate limits card converts the share left into the share used', () => {
  const card = readCard(terminalText(rateLimits))
  assert.deepEqual(card, { pool: 'Standard', windows: {
    fiveHour: { percent: 11, reset: '4h 30min' },
    weekly: { percent: 22, reset: '5 days' },
    monthly: { percent: 64, reset: '7 days' }
  } })
  assert.equal(displayUsage(card, new Date()).text, 'Droid 5h 11% · W 22% · M 64%')
  assert.equal(readCard(terminalText(rateLimits.replace('36% left', '0% left'))).windows.monthly.percent, 100)
  assert.equal(readCard(terminalText(rateLimits.replace('78% left', '78% used'))).windows.weekly.percent, 78)
})

test('a private PTY reads the Rate limits card without switching tabs on Standard', async () => {
  const writes = []
  let receive
  const output = new Map([['/limits', '/limits Manage credit usage limits and overage preferences'], ['\r', rateLimits]])
  const pty = { spawn() {
    return {
      onData(callback) { receive = callback; queueMicrotask(() => receive('? for help')) },
      onExit() {},
      write(input) { writes.push(input); queueMicrotask(() => receive(output.get(input))) },
      kill() {}
    }
  } }
  const card = await openLimits(pty, '/test/droid', '/test/private')
  assert.equal(card.windows.fiveHour.percent, 11)
  assert.deepEqual(writes, ['/limits', '\r'])
})

test('an unfamiliar limits dialog fails quickly with a clear message instead of timing out', async () => {
  let receive
  let killed = false
  const changed = rateLimits.replaceAll('% left', ' percent remaining')
  const output = new Map([['/limits', '/limits Manage credit usage limits and overage preferences'], ['\r', changed]])
  const pty = { spawn() {
    return {
      onData(callback) { receive = callback; queueMicrotask(() => receive('? for help')) },
      onExit() {},
      write(input) { queueMicrotask(() => receive(output.get(input))) },
      kill() { killed = true }
    }
  } }
  const started = Date.now()
  await assert.rejects(openLimits(pty, '/test/droid', '/test/private', undefined, undefined, 50), { message: unreadableScreen })
  assert.ok(Date.now() - started < 3000)
  assert.equal(killed, true)
})

test('a dialog that finishes repainting within the grace period is still read', async () => {
  let receive
  const [head, tail] = [rateLimits.slice(0, rateLimits.indexOf('│ 5-hour')), rateLimits.slice(rateLimits.indexOf('│ 5-hour'))]
  const pty = { spawn() {
    return {
      onData(callback) { receive = callback; queueMicrotask(() => receive('? for help')) },
      onExit() {},
      write(input) {
        if (input === '/limits') queueMicrotask(() => receive('/limits Manage credit usage limits'))
        else { queueMicrotask(() => receive(head)); setTimeout(() => receive(tail), 100) }
      },
      kill() {}
    }
  } }
  const card = await openLimits(pty, '/test/droid', '/test/private', undefined, undefined, 1000)
  assert.equal(card.windows.monthly.percent, 64)
})

test('a Monthly row split across PTY chunks waits for the reset text before finishing', async () => {
  const splitAt = rateLimits.indexOf(' ↻ 7 days')
  const [head, tail] = [rateLimits.slice(0, splitAt), rateLimits.slice(splitAt)]
  assert.equal(readCard(terminalText(head)), null)
  // Without "left", 36% would be read as the share used instead of 64%.
  assert.equal(readCard(terminalText(rateLimits.slice(0, rateLimits.lastIndexOf(' left')))), null)
  let receive
  const pty = { spawn() {
    return {
      onData(callback) { receive = callback; queueMicrotask(() => receive('? for help')) },
      onExit() {},
      write(input) {
        if (input === '/limits') queueMicrotask(() => receive('/limits Manage credit usage limits'))
        else { queueMicrotask(() => receive(head)); setTimeout(() => receive(tail), 50) }
      },
      kill() {}
    }
  } }
  const card = await openLimits(pty, '/test/droid', '/test/private', undefined, undefined, 1000)
  assert.deepEqual(card.windows.monthly, { percent: 64, reset: '7 days' })
})

test('under Bun, usage is read through its own terminal instead of node-pty', async t => {
  const previous = process.env.BUN_OPTIONS
  process.env.BUN_OPTIONS = '--smol'
  t.after(() => { if (previous === undefined) delete process.env.BUN_OPTIONS; else process.env.BUN_OPTIONS = previous })
  const writes = []
  const calls = []
  let command
  let options
  let exit
  const child = {
    exited: new Promise(resolve => { exit = resolve }),
    kill(signal) { calls.push(['kill', signal]); exit(0) },
    terminal: {
      write(input) { writes.push(input); queueMicrotask(() => send(output.get(input))) },
      close() { calls.push(['close']) }
    }
  }
  // One byte at a time splits every multi-byte border character across chunks.
  const send = text => { for (const byte of Buffer.from(text)) options.terminal.data(child.terminal, Uint8Array.of(byte)) }
  const output = new Map([['/limits', '/limits Manage credit usage limits and overage preferences'], ['\r', rateLimits]])
  const pty = loadPty([], { Terminal: class {}, spawn(...args) {
    [command, options] = args
    queueMicrotask(() => send('? for help'))
    return child
  } })
  const card = await openLimits(pty, '/test/droid', '/test/private', 'private-session')
  assert.deepEqual(card.windows.monthly, { percent: 64, reset: '7 days' })
  assert.deepEqual(writes, ['/limits', '\r'])
  assert.equal(command[0], '/test/droid')
  assert.deepEqual(command.slice(-2), ['--resume', 'private-session'])
  assert.equal(options.cwd, '/test/private')
  assert.equal(options.env.PWD, '/test/private')
  assert.equal(options.env.FACTORY_SESSION_KIND, 'local-only')
  assert.equal(options.env.BUN_OPTIONS, undefined)
  assert.deepEqual([options.terminal.cols, options.terminal.rows], [134, 50])
  await child.exited
  assert.deepEqual(calls, [['kill', process.platform === 'win32' ? undefined : 'SIGHUP'], ['close']])
})

test('under Bun, Droid closing early is reported instead of timing out', async () => {
  let closed = false
  const pty = loadPty([], { Terminal: class {}, spawn() {
    return { exited: Promise.resolve(1), kill() {}, terminal: { write() {}, close() { closed = true } } }
  } })
  await assert.rejects(openLimits(pty, '/test/droid', '/test/private'), { message: 'Droid closed before returning usage.' })
  assert.equal(closed, true)
})

test('under Bun, output that arrives just after Droid exits is still used', async () => {
  const pty = loadPty([], { Terminal: class {}, spawn(_command, { terminal }) {
    setTimeout(() => terminal.data(undefined, Buffer.from('Session not found')), 20)
    return { exited: Promise.resolve(1), kill() {}, terminal: { write() {}, close() {} } }
  } })
  await assert.rejects(openLimits(pty, '/test/droid', '/test/private', 'private-session'), { code: 'NO_SESSION' })
})

test('without Bun, a missing node-pty is still reported', () => {
  assert.throws(() => loadPty([], null), /terminal component bundled with Orca/)
})
