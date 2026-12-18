import { points, route, towns } from './map.js'
import { stats } from './company.js'

// All possible road contacts in one step, including a stationary ambush.
// Towns are safe destinations, but an enemy can leave one to intercept.
const field = Object.keys(points).filter((id) => !towns[id])
const reach = new Map(
  Object.keys(points).map((pos) => [
    pos,
    field.filter((id) => id === pos || route(pos, id).length === 1),
  ]),
)

export function scoutsSee(w, actor) {
  const { scouts, ready } = stats(actor)
  if (!ready || actor.cooldown || actor.kind === 'raider' || !reach.has(actor.pos)) return []
  const sight = Math.min(3, 1 + scouts)
  return w.actors.filter((enemy) => {
    if (enemy.kind !== 'raider' || enemy.cooldown || enemy.recovering || !reach.has(enemy.pos))
      return false
    const distance = route(actor.pos, enemy.pos).length
    return (distance > 0 || actor.pos === enemy.pos) && distance <= sight && stats(enemy).ready > 0
  })
}

export function hazardsFor(w, actor) {
  const danger = new Set()
  for (const enemy of scoutsSee(w, actor)) {
    for (const id of reach.get(enemy.pos)) danger.add(id)
  }
  return [...danger]
}

export function chooseRoute(from, to, hazards = [], policy = 'fast') {
  const direct = route(from, to)
  const threats = direct.filter((id) => hazards.includes(id))
  if (threats.length && (policy === 'detour' || policy === 'cautious')) {
    const path = route(from, to, hazards)
    const extra = path.length - direct.length
    if (path.length && extra <= 2) return { path, direct, threats, action: 'detour', extra }
    if (policy === 'cautious' && towns[from] && direct.indexOf(threats[0]) < 2) {
      return { path: [], direct, threats, action: 'wait', extra: 1 }
    }
  }
  return { path: direct, direct, threats, action: 'direct', extra: 0 }
}
