import { base } from './market.js'
import { plunderPlan } from './plunder.js'

// Snapshot the goods at stake if this cart loses to this particular band.
// No cash, reservation, or eventual resale price enters the valuation.
export function exposure(w, cart, enemy) {
  const items = w.plunder === false ? [] : plunderPlan(cart, enemy)
  const value = items.reduce((sum, good) => sum + base[good], 0)
  return { id: cart.id, name: cart.name, items, value }
}

export function compareExposure(x, y) {
  return y.value - x.value || y.items.length - x.items.length || x.id.localeCompare(y.id)
}

export function coverRisk(w, a, cart, enemy, tick) {
  const risk = exposure(w, cart, enemy)
  const grant = a.coverOnce
  if (grant && grant.tick === tick && grant.id === cart.id && grant.enemy === enemy.id) risk.once = true
  return risk
}
