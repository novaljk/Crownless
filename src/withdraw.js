import { stats } from './company.js'
import { distance } from './freight.js'
import { route, towns } from './map.js'
import { loaded } from './spoils.js'

// The last tick spent sorting or recovering may already have reduced its
// counter to zero. The world still marks the party as waiting for that tick.
function unavailable(a, waiting) {
  return (
    waiting?.has(a.id) ||
    a.recovering ||
    a.cooldown ||
    a.stall ||
    a.sorting ||
    a.breakaway ||
    (a.packing && a.freight)
  )
}

// Inspect only visible companies, never their goals, orders or intended steps.
// The caller records withdrawUntil = w.tick + 2 after accepting a withdrawal.
export function withdrawal(w, r, goal, waiting) {
  if (
    r.kind !== 'raider' ||
    r.mode !== 'raid' ||
    w.tick <= (r.withdrawUntil ?? -1) ||
    unavailable(r, waiting) ||
    loaded(r)
  )
    return null
  const { ready, power } = stats(r)
  if (!ready) return null
  const target = goal ?? r.pos
  const step = route(r.pos, target)[0] ?? r.pos
  if (towns[r.pos] && step === r.pos) return null

  const adjacent = distance[r.pos]
  const nearby = w.actors.filter(
    (a) =>
      (a.kind === 'player' || a.kind === 'guard') &&
      adjacent[a.pos] === 1 &&
      !unavailable(a, waiting) &&
      stats(a).power >= power,
  )
  if (!nearby.length || (step !== r.pos && !nearby.some((a) => a.pos === step))) return null

  const threats = nearby.map((a) => a.id).sort()
  if (towns[r.pos]) return { to: r.pos, threats }

  // Only one normal edge. Equal distances use the map's stable point order.
  let to = null
  let best = Infinity
  for (const pos of Object.keys(adjacent)) {
    if (adjacent[pos] !== 1 || nearby.some((a) => distance[pos][a.pos] <= 1)) continue
    const remaining = distance[pos][target]
    if (remaining < best) {
      to = pos
      best = remaining
    }
  }
  return to ? { to, threats } : null
}
