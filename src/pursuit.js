import { previewBattle } from './company.js'
import { flankForce } from './flank.js'
import { withdrawal } from './withdraw.js'
import { points, towns } from './map.js'
const policies = { off: '不包抄', safe: '无伤才截', always: '强行包抄' }
function flankPlan(a, b) {
  const force = flankForce(a)
  if (!force) return null
  const plan = previewBattle(force, b, a.stance, b.pos)
  const safe = plan.outcome === 'win' && plan.injury === 0 && !plan.opening?.injury
  return { force, plan, commit: a.flank === 'always' || (a.flank === 'safe' && safe) }
}

// Observe the road before the first transaction. Hiring, recalling or
// standing down a unit in town cannot change what a raider already saw.
function observe(w) {
  if (w.withdrawal === false) return null
  const actors = w.actors
    // A company resting inside the walls has no presence on the road.
    .filter((a) => (a.kind === 'player' || a.kind === 'guard') && !(a.mode === 'rest' && towns[a.pos]))
    .map((a) => ({ ...a, units: [...a.units] }))
  return { tick: w.tick, actors }
}

function resolveWithdrawals(w, view, goals, waiting, note, joint) {
  if (!view) return null
  const p = w.actors.find((a) => a.kind === 'player')
  let pinned = null
  for (const r of w.actors) {
    if (r === joint?.lead || r === joint?.ally || r.mode !== 'raid' || waiting.has(r.id)) continue
    const move = withdrawal(view, r, goals[r.id], waiting)
    if (!move) continue
    const driven = p && move.threats.includes(p.id)
    const chasing =
      driven &&
      !pinned &&
      !towns[r.pos] &&
      goals[p.id] === r.pos &&
      !p.errand &&
      !p.recovering &&
      !p.tending &&
      !p.haul &&
      (p.mode === 'patrol' || (p.mode === 'hunt' && p.job.id === r.id))
    if (chasing && flankPlan(p, r)?.commit) {
      // The pursuer still has to advance onto the road. The guard only
      // closes that exit. Other escorts and duty holders keep precedence.
      pinned = r
      goals[r.id] = r.pos
      r.busy = true
      r.goal = r.pos
      continue
    }
    r.retreat = { ...move, from: r.pos, tick: w.tick }
    r.withdrawUntil = w.tick + 2
    r.goal = goals[r.id] = move.to
    r.busy = true
    w.totals.withdrawals++
    if (driven) w.totals.driven++
    const names = view.actors
      .filter((a) => move.threats.includes(a.id))
      .map((a) => a.name)
      .join('、')
    const action = r.pos === move.to ? '留在' + points[r.pos].name : '撤往' + points[move.to].name
    note(w, `${r.name}避开${names}，${action}，接下来两刻无法再撤。`, driven ? p : r)
  }
  return pinned
}
export { policies as flankPolicies, observe, resolveWithdrawals, flankPlan }
