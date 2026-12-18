import { maxUnits, roles } from './company.js'

const returnFee = 6

function usesReserves(a) {
  return a.kind === 'raider' || a.kind === 'guard'
}

// Keep one healthy guard and scout if possible. Extra hands of the same
// role can stand down first, starting with the least experienced.
function standDownIndex(a) {
  const healthy = a.units.filter((u) => !u.wounded)
  if (healthy.length <= 1) return -1
  const loaded = Object.values(a.cargo).some((amount) => amount > 0)
  const keepGuard = healthy.filter((u) => u.role === 'guard').length === 1
  const keepScout = healthy.filter((u) => u.role === 'scout').length === 1
  let choice = -1
  let priority = Infinity
  for (let i = 0; i < a.units.length; i++) {
    const u = a.units[i]
    if (u.wounded || (u.role === 'porter' && loaded)) continue
    let rank = 0
    if (u.role === 'leader') rank = 1
    if (u.role === 'scout' && keepScout) rank = 2
    if (u.role === 'guard' && keepGuard) rank = 3
    if (rank < priority || (rank === priority && u.xp <= a.units[choice].xp)) {
      choice = i
      priority = rank
    }
  }
  return choice
}

// Called after upkeep. The departing unit has already counted towards
// tonight's wage. Repeated shortfalls cost at most one member per two nights.
export function payrollResponse(a, paid) {
  if (!usesReserves(a)) return null
  a.reserves ??= []
  a.shortNights = paid < a.units.length ? Math.min(2, (a.shortNights ?? 0) + 1) : 0
  if (a.shortNights < 2) return null
  const i = standDownIndex(a)
  if (i < 0) return null
  const [unit] = a.units.splice(i, 1)
  a.reserves.push(unit)
  a.capacity -= roles[unit.role]?.capacity ?? 0
  a.shortNights = 0
  return unit
}

// The world checks location and recovery orders. Reverse the order of
// departure so the patrol regains its last scout before its second guard.
export function muster(a) {
  if (!usesReserves(a) || !a.reserves?.length || a.units.length >= maxUnits) return null
  if (a.cash < returnFee + 3 * (a.units.length + 1)) return null
  const unit = a.reserves.pop()
  a.cash -= returnFee
  a.capacity += roles[unit.role]?.capacity ?? 0
  a.units.push(unit)
  return unit
}

export function readyToReturn(a) {
  return usesReserves(a) && !a.reserves?.length && a.units.length > 0 && a.cash >= 5 * a.units.length
}
