import { stats } from './company.js'
import { distance, points, towns } from './map.js'

// busy records work since daybreak. Only this tick's restrictions prevent
// a move, including the final sorting tick already counted down to zero.
function available(a, waiting) {
  return (
    Object.hasOwn(points, a.pos) &&
    !waiting.has(a.id) &&
    !a.cooldown &&
    !a.recovering &&
    !a.stall &&
    !a.sorting &&
    !a.breakaway &&
    !a.tending &&
    !(a.packing && a.freight)
  )
}

function meeting(lead, ally, target) {
  const here = target.pos
  if (!towns[here] && distance[ally.pos][here] <= 1) return here
  // Close ranks at the exposed party's feet. Once together, don't spend
  // another tick waiting for a company behind the walls to come outside.
  if (lead.pos === ally.pos) return null
  for (const pos of [lead.pos, ally.pos]) if (!towns[pos] && distance[pos][here] <= 1) return pos
  return null
}

export function rally(w, waiting = new Set()) {
  const bands = w.actors.filter(
    (a) =>
      a.kind === 'raider' &&
      a.mode === 'raid' &&
      available(a, waiting) &&
      !Object.values(a.cargo).some(Boolean) &&
      stats(a).ready,
  )
  if (bands.length < 2) return null
  const choices = []
  for (const target of w.actors) {
    if (target.kind !== 'player' && target.kind !== 'guard') continue
    if (!available(target, waiting) || (target.mode === 'rest' && towns[target.pos])) continue
    const { ready, power } = stats(target)
    if (ready < 4) continue
    // Compare visible strength against an ordinary defense, never the
    // target's tactic or planned move. At equality the defender would win.
    const nearby = distance[target.pos]
    for (const lead of bands) {
      if (nearby[lead.pos] > 1 || stats(lead).power > power) continue
      for (const ally of bands) {
        if (ally.id === lead.id || distance[lead.pos][ally.pos] > 1 || stats(ally).power > power)
          continue
        const to = meeting(lead, ally, target)
        if (to) choices.push({ lead, ally, target, to })
      }
    }
  }
  // Prefer a direct interception, then the closest observer. Stable IDs
  // resolve ties without relying on the order of the save's actor array.
  choices.sort(
    (a, b) =>
      Number(b.to === b.target.pos) - Number(a.to === a.target.pos) ||
      distance[a.lead.pos][a.target.pos] - distance[b.lead.pos][b.target.pos] ||
      a.target.id.localeCompare(b.target.id) ||
      a.lead.id.localeCompare(b.lead.id) ||
      a.ally.id.localeCompare(b.ally.id),
  )
  return choices[0] ?? null
}
