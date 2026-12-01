import { readUsage } from './quota.mjs'

const refreshMinutes = 2
const windows = [['fiveHour', '5h', '5 hours'], ['weekly', 'W', 'Weekly'], ['monthly', 'M', 'Monthly']]
// Orca renders the tooltip as plain HTML text and collapses ordinary whitespace.
const sectionGap = '\u2003│\u2003'
const fieldGap = '\u2002'
let pollTimer
let controller

export function displayUsage(card, time) {
  const label = card.pool === 'Droid Core' ? 'Droid Core' : 'Droid'
  const fields = windows.map(([key, short, full]) => {
    const { percent, reset } = card.windows[key]
    const value = percent === null ? '∞' : String(percent) + '%'
    const details = [full, percent === null ? 'Unlimited' : value + ' used']
    if (reset) details.push(reset === 'Use Droid to start' ? 'Starts on first use' : '↻ ' + reset)
    return { percent, compact: short + ' ' + value, detail: details.join(fieldGap) }
  })
  const peak = Math.max(0, ...fields.map(field => field.percent || 0))
  const updated = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const footer = 'Updated ' + updated + ' · Every ' + refreshMinutes + ' min · Click to refresh'
  return {
    text: label + ' ' + fields.map(field => field.compact).join(' · '),
    tooltip: [...fields.map(field => field.detail), footer].join(sectionGap),
    tone: peak >= 100 ? 'danger' : peak >= 80 ? 'warning' : 'neutral'
  }
}

export default async function activate(orca) {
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
        tooltip: [error.message, last ? 'Last reading' + fieldGap + last.tooltip : 'Click to retry'].join(sectionGap),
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
  // The existing marketplace item can show the loading hint before the first quota read.
  try {
    await update({ tooltip: 'Reading usage…' })
  } catch {
    // The first quota reading will try the host again.
  }
  if (signal.aborted) return
  void refresh()
  pollTimer = setInterval(refresh, refreshMinutes * 60_000)
}

export function deactivate() {
  clearInterval(pollTimer)
  controller?.abort()
}
