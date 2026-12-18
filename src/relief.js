import { convoyPlan } from './convoy.js'
import { coverRisk } from './exposure.js'
import { previewBattle, stats } from './company.js'
import { points, route, towns } from './map.js'
import { readyToReturn } from './muster.js'

// End-of-tick counters. Delays overlap, then packing takes a separate tick.
// Cooldown prevents contact but does not prevent travel.
function delay(a) {
  return Math.max(a.stall ?? 0, a.breakaway ?? 0, a.sorting ?? 0) + (a.packing && a.freight ? 1 : 0)
}

function covered(w, a, b, pos, eta) {
  return w.actors.some(
    (g) =>
      g !== a &&
      g.shift?.pos === pos &&
      g.pos === pos &&
      !g.recovering &&
      g.shift.through >= w.tick + eta &&
      g.shift.served + eta <= 4 &&
      !(g.cooldown > eta) &&
      delay(g) < eta &&
      previewBattle(g, b, g.stance, pos).outcome === 'win',
  )
}

function assess(w, a, m, b, from, to, eta, crossing) {
  // On a swap the raider ends at the wagon's origin. If that is a town,
  // the only possible interception is to leave it on the very same edge.
  const exit = crossing && !!towns[from]
  const pos = crossing && !exit ? from : to
  const path = route(a.pos, pos)
  const steps = path.length
  let reason = ''
  if (a.shift) reason = '本团正在值守'
  else if (!stats(a).ready) reason = '本团无人可战'
  else if (a.recovering || a.errand || a.haul || a.pending || delay(a)) reason = '本团暂不能出发'
  else if (steps > eta || (!steps && a.pos !== pos)) reason = '赶不到拦截点'
  else if (exit && (steps !== eta || (path.at(-2) ?? a.pos) !== from)) reason = '须与商车同步出镇'
  else if (a.cooldown > eta) reason = '接敌时仍在休战'
  else if (
    previewBattle(a, b, a.stance, pos).outcome !== 'win' &&
    ((!a.coverOnce && !['all', 'valuable'].includes(a.convoy)) ||
      !convoyPlan(a, b, pos, coverRisk(w, a, m, b, w.tick + eta)).commit)
  )
    reason = '预计无法取胜'
  else if (!exit && covered(w, a, b, pos, eta)) reason = '已有守军可拦截'
  return { merchant: m.id, enemy: b.id, pos, from, to, eta, steps, crossing, reason }
}

// One possible first encounter per pair. Close toward the wagon's current
// position each step, never inspecting the raider's destination or orders.
function meeting(w, a, m, b, path) {
  let from = m.pos
  let enemy = b.pos
  const hold = delay(m)
  const stop = delay(b)
  for (let eta = 1; eta <= 3; eta++) {
    const to = eta <= hold ? from : path[eta - hold - 1]
    if (!to) break
    // A shared origin alone is not contact. The same exit is a risk only
    // if both sides can actually move there on this step.
    const next = eta <= stop ? enemy : (route(enemy, from)[0] ?? to)
    const crossing = from !== to && from === next && to === enemy
    if (
      (crossing || next === to) &&
      (!towns[next] || !towns[to]) &&
      !(b.cooldown > eta || m.cooldown > eta)
    ) {
      const field = towns[to] ? next : to
      if (previewBattle(m, b, m.stance ?? 'avoid', field).outcome !== 'loss') return null
      return assess(w, a, m, b, from, to, eta, crossing)
    }
    from = to
    enemy = next
  }
  return null
}

// eta counts ticks from the supplied snapshot. steps counts only our walk.
export function rankRelief(w, a) {
  const rows = []
  const enemies = w.actors.filter(
    (b) =>
      b.kind === 'raider' &&
      points[b.pos] &&
      (!b.recovering || (towns[b.pos] && readyToReturn(b))) &&
      stats(b).ready,
  )
  for (const m of w.actors) {
    if (m.kind !== 'merchant' || !towns[m.freight?.to] || !(m.cargo[m.freight.good] > 0)) continue
    const path = route(m.pos, m.freight.to)
    if (!path.length) continue
    for (const b of enemies) {
      const row = meeting(w, a, m, b, path)
      if (row) rows.push(row)
    }
  }
  return rows.sort(
    (x, y) =>
      Number(!!x.reason) - Number(!!y.reason) ||
      x.eta - y.eta ||
      x.steps - y.steps ||
      x.merchant.localeCompare(y.merchant) ||
      x.enemy.localeCompare(y.enemy),
  )
}
