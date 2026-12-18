import { points, route, towns, isWild } from './map.js'
import { stats } from './company.js'
import { fieldPoint } from './terrain.js'

// All possible road contacts in one step, including a stationary ambush.
// Towns are safe destinations, but an enemy can leave one to intercept.
const field = Object.keys(points).filter((id) => !towns[id])
const reach = new Map(
  Object.keys(points).map((pos) => [
    pos,
    Object.freeze(field.filter((id) => id === pos || route(pos, id).length === 1)),
  ]),
)

export function contactPoints(enemy) {
  return (
    reach.get(enemy.pos) ??
    (isWild(enemy.pos) ? [enemy.pos, ...field.filter((id) => route(enemy.pos, id).length === 1)] : [])
  )
}

// Pick the first plausible terrain along the displayed leg, not a prediction
// of the enemy's next order. An incoming party can meet a departing one.
export function forecastPoint(a, b, path = []) {
  if (!path.length) return fieldPoint(a.pos, b.pos)
  const possible = contactPoints(b)
  if (towns[path[0]] && path[0] === b.pos && possible.includes(a.pos)) return a.pos
  return path.find((id) => possible.includes(id)) ?? null
}

export function scoutsSee(w, actor) {
  const { scouts, ready } = stats(actor)
  if (!ready || actor.cooldown || actor.kind === 'raider' || !Object.hasOwn(points, actor.pos)) return []
  const sight = Math.min(3, 1 + scouts)
  return w.actors.filter((enemy) => {
    if (
      enemy.kind !== 'raider' ||
      enemy.cooldown ||
      enemy.recovering ||
      !Object.hasOwn(points, enemy.pos)
    )
      return false
    const distance = route(actor.pos, enemy.pos).length
    return (distance > 0 || actor.pos === enemy.pos) && distance <= sight && stats(enemy).ready > 0
  })
}

export function hazardsFor(w, actor) {
  const danger = new Set()
  for (const enemy of scoutsSee(w, actor)) {
    for (const id of contactPoints(enemy)) danger.add(id)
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
