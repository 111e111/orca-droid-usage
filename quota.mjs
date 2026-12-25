import { accessSync, closeSync, constants, existsSync, mkdirSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, posix, resolve, win32 } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const settings = fileURLToPath(new URL('./droid-settings.json', import.meta.url))
const windowNames = [['fiveHour', '5[- ‑]hour'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]
// Text that shows the /limits dialog has opened, even if its card layout is unfamiliar.
const limitsDialog = /Rate limits|Usage & Limits|Tab switch tab|Esc close/i
export const unreadableScreen = "Droid's /limits screen has changed and can't be read. Update Droid Usage."

export function terminalText(raw) {
  // Discard OSC titles and CSI commands, including ConPTY's cursor positioning.
  return raw.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[^\S\r\n]+/g, ' ')
}

export function readCard(text) {
  // Droid 1.36 renamed the "Usage & Limits" card to "Rate limits".
  const header = Math.max(text.lastIndexOf('Usage & Limits'), text.lastIndexOf('Rate limits'))
  if (header === -1) return null
  const card = text.slice(header)
  const selection = /(?:◉|●)\s*(Standard|Droid Core)\b/i.exec(card)
  if (!selection) return null
  const windows = {}
  for (const [key, label] of windowNames) {
    const re = new RegExp('(?:[│\\r\\n]|^)\\s*' + label + '\\s+(?:(\\d{1,3})\\s*%(?:\\s*(used|left|remaining)\\b)?|(Unlimited|No limit|∞))([^│\\n\\r]*)[│\\r\\n]', 'i')
    const match = re.exec(card)
    if (!match || (match[1] && Number(match[1]) > 100)) return null
    // Newer screens report the share left; the status bar always shows the share used.
    const left = /^(?:left|remaining)$/i.test(match[2] || '')
    windows[key] = {
      percent: match[3] ? null : left ? 100 - Number(match[1]) : Number(match[1]),
      reset: match[4].replace(/^[\s↻⟳]+/u, '').trim()
    }
  }
  return { pool: selection[1], windows }
}

export function hostPaths(platform, home, env, execPath, resourcesPath) {
  if (!['win32', 'darwin'].includes(platform)) throw new Error('Droid Usage supports macOS and Windows.')
  const windows = platform === 'win32'
  const path = windows ? win32 : posix
  const local = windows ? env.LOCALAPPDATA || path.join(home, 'AppData', 'Local') : path.join(home, 'Library', 'Caches')
  const cwd = path.join(local, 'OrcaDroidUsage', 'workspace')
  const roots = [resourcesPath]
  const dirs = [path.join(home, 'bin')]
  if (windows) {
    roots.push(path.join(path.dirname(execPath), 'resources'), path.join(local, 'Programs', 'orca', 'resources'))
  } else {
    // A plugin worker may run in an Electron Helper nested inside the outer Orca.app.
    const bundle = execPath.match(/^(.*?\.app\/Contents)\//i)
    if (bundle) roots.push(path.join(bundle[1], 'Resources'))
    roots.push('/Applications/Orca.app/Contents/Resources', path.join(home, 'Applications/Orca.app/Contents/Resources'))
    dirs.unshift(path.join(home, '.local', 'bin'))
  }
  dirs.push(...(env.PATH || '').split(path.delimiter).filter(dir => path.isAbsolute(dir)))
  if (!windows) dirs.push('/opt/homebrew/bin', '/usr/local/bin')
  const key = cwd.replace(/[:\\/]+/g, '-').replace(/ /g, '-')
  const sessionKeys = windows ? ['-' + key] : [key, '-' + key]
  return {
    cwd,
    ptyPackages: [...new Set(roots.filter(Boolean))].map(root => path.join(root, 'node_modules', 'node-pty')),
    executables: [...new Set(dirs)].map(dir => path.join(dir, windows ? 'droid.exe' : 'droid')),
    sessionDirs: sessionKeys.map(name => path.join(home, '.factory', 'sessions', name))
  }
}

// Orca 1.4.321 runs plugins under Bun, where node-pty loses the terminal as soon as it opens.
export function bunPty(bun) {
  return {
    spawn(executable, args, { cwd, name, cols, rows, env }) {
      const decoder = new TextDecoder()
      let receive = () => {}
      const child = bun.spawn([executable, ...args], {
        cwd,
        // Droid is a Bun program too, so Orca's own BUN_OPTIONS must not reach it.
        env: { ...env, PWD: cwd, BUN_OPTIONS: undefined },
        terminal: { name, cols, rows, data: (_terminal, bytes) => receive(decoder.decode(bytes, { stream: true })) }
      })
      return {
        onData(callback) { receive = callback },
        onExit(callback) {
          // The last output can arrive after the process exits; node-pty allows it 200 ms too.
          const drained = () => setTimeout(callback, 200)
          child.exited.then(drained, drained)
        },
        write(input) { child.terminal.write(input) },
        kill() {
          const close = () => child.terminal.close()
          if (process.platform === 'win32') {
            // Closing a Windows terminal can block while its process is still running.
            child.exited.then(close, close)
            child.kill()
          } else {
            try { child.kill('SIGHUP') } finally { close() }
          }
        }
      }
    }
  }
}

export function loadPty(packages, bun = globalThis.Bun) {
  if (bun?.Terminal) return bunPty(bun)
  const match = packages.find(dir => existsSync(join(dir, 'package.json')))
  if (!match) throw new Error("Could not find the terminal component bundled with Orca.")
  return require(match)
}

function droidBinary(executables) {
  const match = executables.find(file => {
    try {
      accessSync(file, constants.X_OK)
      return statSync(file).isFile()
    } catch { return false }
  })
  if (!match) throw new Error('Could not find an executable Factory Droid CLI on this computer.')
  return match
}

export function privateSession(folder, cwd) {
  // Only consider a session whose first header names this exact private workspace.
  const normalize = value => process.platform === 'win32' ? resolve(value).toLowerCase() : resolve(value)
  if (!existsSync(folder)) return undefined
  for (const file of readdirSync(folder)) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jsonl$/i.test(file)) continue
    const fd = openSync(join(folder, file), 'r')
    try {
      const prefix = Buffer.alloc(4096)
      const count = readSync(fd, prefix, 0, prefix.length, 0)
      const firstLine = prefix.subarray(0, count).toString('utf8').split('\n', 1)[0]
      const header = JSON.parse(firstLine)
      if (header.type === 'session_start' && header.id === file.slice(0, -6) &&
          typeof header.cwd === 'string' && normalize(header.cwd) === normalize(cwd)) {
        return header.id
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    } finally {
      closeSync(fd)
    }
  }
  return undefined
}

export function openLimits(pty, executable, cwd, sessionId, signal, formatGraceMs = 8000) {
  const args = ['--settings', settings]
  if (sessionId) args.push('--resume', sessionId)
  const term = pty.spawn(executable, args, {
    cwd, name: 'xterm-256color', cols: 134, rows: 50,
    env: { ...process.env, TERM: 'xterm-256color', FACTORY_SESSION_KIND: 'local-only', FACTORY_DROID_AUTO_UPDATE_ENABLED: 'false' }
  })
  return new Promise((resolve, reject) => {
    let phase = 'startup'
    let raw = ''
    let typeTimer
    let switchTimer
    let formatTimer
    let finished = false
    const deadline = setTimeout(() => {
      finish(new Error('Quota request timed out. Check /limits in Droid.'))
    }, 25_000)
    const stop = () => finish(new Error('Stopped'))
    function finish(error, card) {
      if (finished) return
      finished = true
      clearTimeout(deadline)
      clearTimeout(typeTimer)
      clearTimeout(switchTimer)
      clearTimeout(formatTimer)
      signal?.removeEventListener('abort', stop)
      // This PTY belongs exclusively to this read. Closing it also ends its subprocesses.
      try { term.kill() } catch {}
      if (error) reject(error)
      else resolve(card)
    }
    function typeCommand() {
      phase = 'command'
      raw = ''
      term.write('/limits')
    }
    function inspect(chunk) {
      if (finished) return
      if (chunk.includes('\x1b[6n')) term.write('\x1b[1;1R')
      raw = (raw + chunk).slice(-96000)
      const text = terminalText(raw)
      if (/Trust this folder\?/i.test(text)) {
        return finish(new Error('Droid needs to trust its private quota workspace: ' + cwd))
      }
      if (sessionId && /no (?:previous |recent |saved )?sessions? (?:found|to resume|in|exist)|could not find a session|session not found/i.test(text)) {
        return finish(Object.assign(new Error('The private quota session no longer exists.'), { code: 'NO_SESSION' }))
      }
      if (/(?:you (?:are not|aren't) logged in|please (?:log|sign) in to (?:Droid|Factory)|not authenticated)/i.test(text)) {
        return finish(new Error('Sign in to Droid.'))
      }
      if (phase === 'startup' && /(?:for help|to cycle modes|for reasoning)/i.test(text)) {
        phase = 'ready'
        typeTimer = setTimeout(typeCommand, 1100)
      } else if (phase === 'command' && /\/limits\s+(?:Manage|View|Show|Check)\b[^│\r\n]{0,95}(?:usage|limits|overage)/i.test(text)) {
        // Only submit a recognized slash command. Never press Enter in the billing dialog.
        phase = 'limits'
        raw = ''
        term.write('\r')
      } else if (phase === 'limits' || phase === 'core') {
        const card = readCard(text)
        if (card) {
          if (phase === 'limits' && card.pool === 'Standard' && /you are (?:currently )?using Droid Core/i.test(text)) {
            phase = 'core'
            raw = ''
            clearTimeout(formatTimer)
            term.write('\t')
            switchTimer = setTimeout(() => finish(new Error('The active Core quota is unavailable.')), 2500)
          } else if (phase === 'limits' || card.pool === 'Droid Core') {
            finish(null, card)
          }
        } else if (/could(?:n't| not) (?:fetch|load) (?:your )?(?:usage|limits)|failed to (?:fetch|load) (?:your )?(?:usage|limits)|no active subscription/i.test(text)) {
          finish(new Error('Factory did not return quota windows for this account.'))
        } else if (phase === 'limits' && !formatTimer && limitsDialog.test(text)) {
          // Allow the dialog to finish repainting before treating it as an unknown layout.
          formatTimer = setTimeout(() => finish(new Error(unreadableScreen)), formatGraceMs)
        }
      }
    }
    term.onData(chunk => {
      try { inspect(chunk) } catch { finish(new Error('Could not read the Droid quota screen.')) }
    })
    term.onExit(() => {
      if (!finished) finish(new Error('Droid closed before returning usage.'))
    })
    signal?.addEventListener('abort', stop, { once: true })
    if (signal?.aborted) stop()
  })
}

export async function readUsage(signal) {
  if (signal?.aborted) throw new Error('Stopped')
  const paths = hostPaths(process.platform, homedir(), process.env, process.execPath, process.resourcesPath)
  const { cwd } = paths
  const pty = loadPty(paths.ptyPackages)
  const executable = droidBinary(paths.executables)
  mkdirSync(cwd, { recursive: true, mode: 0o700 })
  let sessionId
  for (const folder of paths.sessionDirs) {
    sessionId = privateSession(folder, cwd)
    if (sessionId) break
  }
  try {
    return await openLimits(pty, executable, cwd, sessionId, signal)
  } catch (error) {
    if (!sessionId || error.code !== 'NO_SESSION' || signal?.aborted) throw error
    return await openLimits(pty, executable, cwd, undefined, signal)
  }
}
