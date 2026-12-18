import { battle, fightingLine } from './company.js'

export function flankForce(a, role = 'guard') {
  // Establish eligibility before removing anyone. Otherwise an unpaid
  // reserve could slide into the vacant place and fight for free.
  const line = fightingLine(a)
  if (line.length < 3) return null
  let flank = null
  for (const unit of line) {
    if (unit.role === role && (!flank || unit.xp <= flank.xp)) flank = unit
  }
  if (!flank) return null
  // The wounded stay behind but still need care during an assault.
  const rearWounded = a.units.filter((unit) => unit.wounded > 0).length
  return { ...a, rearWounded, units: line.filter((unit) => unit !== flank) }
}

export function flankBattle(a, b, stance = 'guard', pos = null, day) {
  const front = flankForce(a)
  if (!front) return null
  const result = battle(front, b, stance, pos, day)
  // Wounds and experience are already on the original unit objects.
  a.cash = front.cash
  if (result.tactic) a.kit = front.kit
  return result
}
