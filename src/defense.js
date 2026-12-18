import { previewBattle, stats } from './company.js'
import { loaded } from './spoils.js'
import { fieldPoint } from './terrain.js'

// A road records actual outcomes even if the caravan ended the step in town.
export function recordRoadOutcome(w, pos, cart, enemy, outcome, stolen = 0) {
  w.roadOutcomes ??= []
  w.roadOutcomes.push({
    tick: w.tick,
    pos,
    merchant: cart.id,
    enemy: enemy.id,
    cross: cart.pos !== enemy.pos,
    outcome,
    stolen,
  })
}

export function roadResults(w) {
  const roads = new Map()
  for (const event of w.roadOutcomes ?? []) {
    const { pos, outcome, stolen, cross, tick } = event
    if (!pos || w.tick - tick >= 28) continue
    if (!roads.has(pos)) roads.set(pos, { pos, loss: 0, player: 0, guard: 0, stolen: 0, cross: 0 })
    const row = roads.get(pos)
    row[outcome]++
    row.stolen += stolen
    if (cross) row.cross++
    row.last = event
  }
  return [...roads.values()].sort(
    (a, b) => b.loss - a.loss || b.stolen - a.stolen || b.last.tick - a.last.tick,
  )
}

// Observe the actual contacts before any wounds, loot or cooldowns change.
// A nearby patrol or a road marked guarded is not itself an interception.
export function startDefense(w, enemyPairs, starts) {
  const threats = new Map()
  for (const [cart, enemy] of enemyPairs) {
    if (cart.kind !== 'merchant' || enemy.kind !== 'raider' || !loaded(cart)) continue
    if (cart.cooldown || enemy.cooldown || enemy.recovering) continue
    const cross = cart.pos !== enemy.pos
    if (cross && (starts.get(cart.id) !== enemy.pos || starts.get(enemy.id) !== cart.pos)) continue
    const pos = fieldPoint(cart.pos, enemy.pos)
    if (!pos || previewBattle(cart, enemy, cart.stance, pos).outcome !== 'loss') continue
    if (!threats.has(cart.id)) threats.set(cart.id, { cart, pairs: new Map() })
    threats.get(cart.id).pairs.set(enemy.id, { cross })
  }
  return threats
}

export function recordDefense(d, ally, enemy, result) {
  if (ally.kind === 'merchant') {
    const entry = d.get(ally.id)
    if (entry && result) entry.engaged = true
    return
  }
  if (ally.kind !== 'player' && ally.kind !== 'guard') return
  if (result?.winner !== ally.id) return
  for (const entry of d.values()) {
    const pair = entry.pairs.get(enemy.id)
    if (!pair || entry.stop) continue
    const relief = ally.relief?.merchant === entry.cart.id && ally.relief.enemy === enemy.id
    entry.stop = { ...pair, enemy, ally, relief, pos: fieldPoint(ally.pos, enemy.pos) }
  }
}

// Each exposed pairing counts, but one cart can be saved only once per tick.
// Publish a separate hint so the combat report stays at the top of the log.
export function finishDefense(w, d) {
  if (w.roadOutcomes?.length && w.tick - w.roadOutcomes[0].tick >= 28)
    w.roadOutcomes = w.roadOutcomes.filter((e) => w.tick - e.tick < 28)
  const t = w.totals
  for (const { cart, pairs, engaged, stop } of d.values()) {
    t.threats += pairs.size
    for (const pair of pairs.values()) if (pair.cross) t.crossThreats++
    // A merchant that escaped has no result from encounter, only a cooldown.
    if (!stop || engaged || cart.cooldown || cart.breakaway || !stats(cart).ready) continue
    const { pos, cross, enemy, ally, relief } = stop
    recordRoadOutcome(w, pos, cart, enemy, ally.kind)
    if (cross) t.crossStops++
    if (ally.kind === 'guard') {
      t.guardStops++
      continue
    }
    t.playerStops++
    if (relief) t.reliefStops++
    // One fight can save two carts. Keep the named objective in the hint.
    if (!relief && w.lastDefense?.tick === w.tick && w.lastDefense.relief) continue
    w.lastDefense = {
      tick: w.tick,
      merchant: cart.id,
      enemy: enemy.id,
      pos,
      cross,
      relief,
      text: `本团拦下${enemy.name}，${cart.name}免战。`,
    }
  }
  d.clear()
}
