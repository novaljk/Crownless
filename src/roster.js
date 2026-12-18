import { maxUnits, roles } from './company.js'

const fee = 6
const minActive = 3

// The world checks the settlement and the time of the order. An explicit
// manual action never changes the player's ongoing reserve policy.
function allowed(a, manual) {
  return a.kind === 'player' && (manual === true || a.reserveDuty === true)
}

export function recallCost(a, { manual = false } = {}) {
  return fee + (manual === true ? 0 : 5 * (a.units.length + 1))
}

export function autoRecallCost(a) {
  return recallCost(a) + 5 * (a.units.length + 1)
}

function chooseMember(a, index) {
  const ready = a.units.filter((u) => !u.wounded)
  if (ready.length <= 1) return null
  const spare = a.capacity - Object.values(a.cargo).reduce((sum, n) => sum + n, 0)
  const eligible = ready.filter((u) => Object.hasOwn(roles, u.role) && roles[u.role].capacity <= spare)
  if (index !== undefined) {
    if (!Number.isInteger(index)) return null
    return eligible.includes(a.units[index]) ? a.units[index] : null
  }

  // Preserve a working front line and route scout before comparing experience.
  const guards = ready.filter((u) => u.role === 'guard').length
  const scouts = ready.filter((u) => u.role === 'scout').length
  function priority(u) {
    if (u.role === 'guard' && guards === 1) return 2
    if (u.role === 'scout' && scouts === 1) return 1
    return 0
  }
  return eligible.reverse().sort((x, y) => priority(x) - priority(y) || x.xp - y.xp)[0] ?? null
}

export function standDown(a, { manual = false, index } = {}) {
  if (!allowed(a, manual) || a.units.length <= minActive) return null
  const unit = chooseMember(a, index)
  if (!unit) return null
  a.reserves ??= []
  a.units.splice(a.units.indexOf(unit), 1)
  a.capacity -= roles[unit.role].capacity
  a.reserves.push(unit)
  return unit
}

export function recall(a, { manual = false, index = (a.reserves?.length ?? 0) - 1 } = {}) {
  if (!allowed(a, manual) || a.units.length >= maxUnits || !Number.isInteger(index)) return null
  const unit = a.reserves?.[index]
  if (!unit || unit.wounded || !Object.hasOwn(roles, unit.role)) return null
  if (a.cash < recallCost(a, { manual })) return null
  a.reserves.splice(index, 1)
  a.units.push(unit)
  a.capacity += roles[unit.role].capacity
  a.cash -= fee
  return unit
}
