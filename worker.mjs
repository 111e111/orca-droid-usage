import { readUsage } from './quota.mjs'

const intervalMs = 2 * 60 * 1000
const windows = [['fiveHour', '5h', '5 hours'], ['weekly', 'W', 'Weekly'], ['monthly', 'M', 'Monthly']]
let pollTimer
let controller

export function displayUsage(card, time) {
  const label = card.pool === 'Droid Core' ? 'Droid Core' : 'Droid'
  const fields = windows.map(([key, short, full]) => {
    const { percent, reset } = card.windows[key]
    const value = percent === null ? '∞' : String(percent) + '%'
    return { percent, compact: short + ' ' + value, detail: full + '   ' + (percent === null ? 'Unlimited' : value + ' used') + (reset ? '  ·  ' + reset : '') }
  })
  const peak = Math.max(0, ...fields.map(field => field.percent || 0))
  const updated = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return {
    text: label + ' ' + fields.map(field => field.compact).join(' · '),
    tooltip: ['Factory Droid · ' + card.pool, ...fields.map(field => field.detail), 'Updated ' + updated + ' · Refreshes every 2 min', 'Click to refresh'].join('\n'),
    tone: peak >= 100 ? 'danger' : peak >= 80 ? 'warning' : 'neutral'
  }
}

export default function activate(orca) {
  controller = new AbortController()
  const signal = controller.signal
  let pending
  let last
  const update = fields => orca.host.call('statusBar.update', { id: 'usage', ...fields })
  async function sample() {
    let fields
    try {
      const card = await readUsage(signal)
      last = displayUsage(card, new Date())
      fields = last
    } catch (error) {
      if (signal.aborted) return
      fields = {
        text: last ? 'Droid · stale' : 'Droid · unavailable',
        tooltip: last ? error.message + '\nLast successful reading\n' + last.tooltip : error.message + '\nClick to retry',
        tone: 'warning'
      }
    }
    if (!signal.aborted) await update(fields)
  }
  function refresh() {
    if (!pending) pending = sample().catch(() => console.warn('Orca could not update the Droid status item.')).finally(() => { pending = undefined })
    return pending
  }
  orca.commands.register('refresh', () => { void refresh() })
  void refresh()
  pollTimer = setInterval(refresh, intervalMs)
}

export function deactivate() {
  clearInterval(pollTimer)
  controller?.abort()
}
