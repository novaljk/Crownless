const MAX_GAP = 72 * 60 * 60 * 1000
const MIN_MS = 1000

export function createClock(now) {
  return { at: now, running: false, ms: 5000, remainder: 0 }
}

// Use the same wall-clock timestamps before and after a save. Keep the high
// water mark on rollback so previously simulated time cannot be spent twice.
export function sync(clock, now, tick) {
  // A stale saved interval must not turn catch-up into an unbounded loop.
  if (!Number.isFinite(clock.ms) || clock.ms < MIN_MS) clock.ms = MIN_MS
  if (!Number.isFinite(clock.remainder) || clock.remainder < 0 || clock.remainder >= clock.ms) {
    clock.remainder = 0
  }
  if (!Number.isFinite(now) || now <= clock.at) return 0
  const elapsed = Math.min(now - clock.at, MAX_GAP)
  clock.at = now
  if (!clock.running) return 0

  const total = clock.remainder + elapsed
  const count = Math.floor(total / clock.ms)
  clock.remainder = total % clock.ms
  for (let i = 0; i < count; i++) tick()
  return count
}

export function configure(clock, now, tick, { running, ms }) {
  const count = sync(clock, now, tick)
  if (Number.isFinite(ms)) {
    const next = Math.max(MIN_MS, Math.round(ms))
    if (next !== clock.ms) {
      // Preserve partial progress, including fractional milliseconds.
      clock.remainder *= next / clock.ms
      clock.ms = next
    }
  }
  if (typeof running === 'boolean') clock.running = running
  return count
}
