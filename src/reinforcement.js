import { fightingLine } from './company.js'

// Movement, contact and cooldowns belong to the world. Each band must first
// muster on its own payroll. The combined line fights under the lead's morale.
export function reinforce(lead, ally) {
  if (lead.kind !== 'raider' || ally.kind !== 'raider' || lead.id === ally.id) return null
  if (lead.supportStart != null || ally.supportStart != null || lead.breakaway || ally.breakaway)
    return null
  if (!fightingLine(lead).length) return null
  const ready = fightingLine(ally)
  if (ready.length < 2) return null

  // Keep roster order within each role. Never take the last fit member.
  const support = ready
    .sort((a, b) => Number(b.role === 'guard') - Number(a.role === 'guard'))
    .slice(0, Math.min(2, ready.length - 1))
  return {
    ...lead,
    units: lead.units.concat(support),
    supportStart: lead.units.length,
    supportId: ally.id,
    supportIndices: support.map((unit) => ally.units.indexOf(unit)),
    startingCash: lead.cash,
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
