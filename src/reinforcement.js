import { fightingLine } from './company.js'
import { terrainAt } from './terrain.js'

// Record only a resolved interception. Previewing or changing orders does not
// reveal anything to the other band.
export function rememberCut(ally, pos, playerId = 'us') {
  const terrain = terrainAt(pos)
  if (!terrain || ally.kind !== 'raider') return false
  ally.lastCut = { terrain, id: playerId }
  return true
}

function guideFor(ready, memory, pos, playerId) {
  if (!pos || !memory || memory.id !== playerId || terrainAt(pos) !== memory.terrain) return null
  let guide = null
  for (const unit of ready) {
    if (unit.role === 'scout' && unit.xp >= 3 && (!guide || unit.xp > guide.xp)) guide = unit
  }
  return guide
}

// Movement, contact and cooldowns belong to the world. Each band must first
// muster on its own payroll. The combined line fights under the lead's morale.
export function reinforce(lead, ally, pos = null, playerId = 'us') {
  if (lead.kind !== 'raider' || ally.kind !== 'raider' || lead.id === ally.id) return null
  if (lead.supportStart != null || ally.supportStart != null || lead.breakaway || ally.breakaway)
    return null
  if (!fightingLine(lead).length) return null
  const ready = fightingLine(ally)
  if (ready.length < 2) return null

  // Keep roster order within each role. Never take the last fit member.
  const guide = guideFor(ready, ally.lastCut, pos, playerId)
  const priority = (u) => (u === guide ? 2 : Number(u.role === 'guard'))
  const support = ready.sort((a, b) => priority(b) - priority(a)).slice(0, Math.min(2, ready.length - 1))
  return {
    ...lead,
    units: lead.units.concat(support),
    supportStart: lead.units.length,
    supportId: ally.id,
    supportIndices: support.map((unit) => ally.units.indexOf(unit)),
    ...(guide ? { guided: true } : {}),
    startingCash: lead.cash,
  }
}

// A partial interception catches the rear of the column. Preserve the full
// preview for comparison and keep the original fighters in the surviving line.
export function breakThrough(lead, force, blocked) {
  if (!force?.supportIndices?.length) return lead
  if (!Number.isInteger(blocked) || blocked <= 0) return force
  if (blocked >= force.supportIndices.length) return lead
  return {
    ...force,
    units: force.units.slice(0, -blocked),
    supportIndices: force.supportIndices.slice(0, -blocked),
  }
}

// The units are the real people: wounds, recognition and participation
// already belong to them, even after an opening duel followed by an escape.
// Only transfer the battle delta. The support band's purse never enters play.
export function settleSupport(lead, ally, force) {
  if (force?.id !== lead.id || force.supportId !== ally.id || force.startingCash == null) return
  lead.cash += force.cash - force.startingCash
  delete force.startingCash
}
