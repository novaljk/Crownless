import { points, route, towns } from './map.js'
import { previewBattle, stats } from './company.js'
import { plunderPlan } from './plunder.js'

// A visible patrol or armed company beside a caravan may intervene. This is
// an estimate from the road, not knowledge of an escort order or destination.
function opposition(w, target, actor) {
  let defender = target
  let power = stats(target).power
  for (const ally of w.actors) {
    if (ally.pos !== target.pos || ally.cooldown || ally.recovering) continue
    if (ally.kind !== 'guard' && !(target.kind === 'merchant' && ally.kind === 'player')) continue
    const strength = stats(ally).power
    if (strength > power) {
      defender = ally
      power = strength
    }
  }
  // A guard and a caravan are not two simultaneous combatants. Estimate one
  // contact against the stronger party, assuming ordinary defensive tactics.
  return previewBattle(defender, actor, 'guard')
}

export function raidTarget(w, actor) {
  if (actor.kind !== 'raider' || actor.cooldown || actor.recovering || !points[actor.pos]) return null
  const { ready, scouts } = stats(actor)
  if (!ready) return null
  let best = null
  for (const target of w.actors) {
    if (target.kind !== 'merchant' && target.kind !== 'player') continue
    if (target.cooldown || towns[target.pos] || !points[target.pos]) continue
    const distance = route(actor.pos, target.pos).length
    if (distance > 3 + scouts || (!distance && actor.pos !== target.pos)) continue
    if (!stats(target).ready) continue

    const fight = opposition(w, target, actor)
    if (fight.outcome !== 'loss') continue
    const loot = Math.min(target.cash, -fight.loot)
    const haul = w.plunder === false ? 0 : plunderPlan(target, actor).length
    const margin = fight.enemy - fight.strength
    // One more step costs one point of interest. A narrow lead costs one
    // more. These estimates never debit cash or resolve the encounter.
    const score = loot + haul * 3 - distance - (margin === 1 ? 1 : 0)
    if (score <= 0) continue
    if (
      !best ||
      score > best.score ||
      (score === best.score && distance < best.distance) ||
      (score === best.score && distance === best.distance && target.id < best.id)
    ) {
      const reason = `相距 ${distance} 格，预计可抢 ${loot} G${haul ? ' 和 ' + haul + ' 件货' : ''}，战力 ${fight.enemy} 对 ${fight.strength}。`
      best = { id: target.id, pos: target.pos, reason, score, distance }
    }
  }
  if (!best) return null
  const { id, pos, reason } = best
  return { id, pos, reason }
}
