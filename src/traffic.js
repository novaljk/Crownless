import { towns } from './map.js'
import { distance } from './freight.js'
import { stats } from './company.js'

export function onDuty(a) {
  return (
    !a.recovering &&
    !a.tending &&
    !a.errand &&
    !a.haul &&
    !a.stall &&
    !a.breakaway &&
    !a.cooldown &&
    stats(a).ready > 0 &&
    (a.mode === 'patrol' ||
      (a.mode === 'watch' && a.pos === a.job.to) ||
      (a.mode === 'contract' && (a.shift?.pos ?? a.bid?.pos) === a.pos))
  )
}

// Count arrivals only. A stalled wagon should not create demand for an ambush.
export function recordTraffic(w, starts, escorts) {
  w.traffic = (w.traffic ?? []).filter((event) => w.tick - event.tick < 28)
  const patrols = w.actors.filter(onDuty)
  for (const a of w.actors) {
    if (
      !['merchant', 'player'].includes(a.kind) ||
      towns[a.pos] ||
      a.pos === starts.get(a.id) ||
      !Object.values(a.cargo).some(Boolean)
    )
      continue
    const guarded = patrols.some((b) => b !== a && b.pos === a.pos) || !!escorts.get(a.id)?.eligible
    const trip =
      a.kind === 'merchant' && Number.isInteger(a.freight?.loadedAt)
        ? a.id + '/' + a.freight.loadedAt
        : null
    w.traffic.push({ tick: w.tick, pos: a.pos, guarded, trip })
  }
}

export function trafficAt(w, pos) {
  const events = (w.traffic ?? []).filter((e) => e.pos === pos)
  return { loads: events.length, guarded: events.filter((e) => e.guarded).length }
}

// Prefer exposed traffic, discounted by travel. A visible patrol on the point
// displaces an ambush immediately. Other evidence expires after seven days.
export function ambushPoint(w, a) {
  const traffic = new Map()
  for (const e of w.traffic ?? []) {
    traffic.set(e.pos, (traffic.get(e.pos) ?? 0) + (e.guarded ? -1 : 1))
  }
  let best = null,
    top = 0
  for (const [pos, count] of traffic) {
    const steps = distance[a.pos][pos]
    const score = 2 * count - steps
    if (score <= top || steps > 3 + stats(a).scouts) continue
    if (w.actors.some((b) => b.pos === pos && onDuty(b))) continue
    best = pos
    top = score
  }
  return best
}
