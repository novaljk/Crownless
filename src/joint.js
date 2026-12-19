import { fieldOrder, formations } from './formations.js'
import { terrainAt } from './terrain.js'
import { rally } from './rally.js'
import { reinforce, breakThrough, settleSupport, rememberCut } from './reinforcement.js'
import { containment } from './contain.js'
import { previewBattle, fightingLine } from './company.js'
const responses = {
  hold: '全队迎战',
  safe: '择机截援',
  turn: '同伤转胜',
  coordinate: '协同迎战',
  split: '派斥候截援',
  guard: '派卫士截援',
}
function safeWin(plan) {
  return plan.outcome === 'win' && !plan.injury && !plan.opening?.injury
}

// Decide who can actually hold the rear of the column. A tie leaves the
// more experienced soldier in the main line. Don't move unpaid reserves up.
function detachment(a, lead, combined, pos, role) {
  const line = fightingLine(a)
  if (line.length < 3) return null
  const support = combined.units.slice(combined.supportStart)
  let best
  for (const u of line) {
    if (u.role !== role) continue
    const test = containment(u, support, pos)
    if (
      !best ||
      test.blocked > best.test.blocked ||
      (test.blocked === best.test.blocked && u.xp <= best.u.xp)
    )
      best = { test, u }
  }
  if (!best) return null
  const { u, test } = best
  const front = {
    ...a,
    units: line.filter((unit) => unit !== u),
    rearWounded: a.units.filter((unit) => unit.wounded).length,
  }
  const enemy = breakThrough(lead, combined, test.blocked)
  const plan = previewBattle(front, enemy, a.stance, pos)
  return { role, index: a.units.indexOf(u), test, plan, front, enemy }
}
function fixedPlan(a, lead, ally, pos, counter = true) {
  const combined = reinforce(lead, ally, counter ? pos : null, a.id)
  if (!combined) return null
  const hold = previewBattle(a, combined, a.stance, pos)
  const options = ['scout', 'guard']
    .map((role) => detachment(a, lead, combined, pos, role))
    .filter(Boolean)
  const order = a.response ?? 'hold'
  let chosen = options.find(
    (o) => (order === 'split' && o.role === 'scout') || (order === 'guard' && o.role === 'guard'),
  )
  if ((order === 'safe' || order === 'turn') && !safeWin(hold)) {
    const injuries = (p) => [p.injury, p.opening?.injury ?? 0].filter(Boolean).sort((a, b) => b - a)
    const limit = injuries(hold)
    function allowed({ plan, test }) {
      if (!test.blocked || plan.outcome !== 'win') return false
      if (safeWin(plan)) return true
      return (
        order === 'turn' &&
        hold.outcome === 'loss' &&
        injuries(plan).every((days, i) => days <= (limit[i] ?? 0))
      )
    }
    chosen = options
      .filter(allowed)
      .sort(
        (x, y) =>
          Number(safeWin(y.plan)) - Number(safeWin(x.plan)) ||
          Number(!!x.plan.tactic) - Number(!!y.plan.tactic) ||
          y.test.blocked - x.test.blocked,
      )[0]
  }
  const front = chosen?.front ?? a,
    enemy = chosen?.enemy ?? combined
  const untrained = front.mastery?.drill
    ? projection(
        previewBattle({ ...front, mastery: { ...front.mastery, drill: 0 } }, enemy, a.stance, pos),
      )
    : null
  return {
    hold,
    options,
    chosen,
    combined,
    cut: !!chosen,
    front,
    enemy,
    untrained,
    plan: chosen?.plan ?? hold,
  }
}
// Compare complete formations against the same two companies. Do not add a
// second vanguard to a depleted line or count the interceptor in its power.
function coordinatedPlan(
  a,
  lead,
  ally,
  pos,
  counter = true,
  base = fixedPlan(a, lead, ally, pos, counter),
) {
  if (base?.plan.outcome !== 'loss') return null
  const current = fieldOrder(a, pos)
  const choices = []
  for (const formation of Object.keys(formations)) {
    const match =
      formation === current
        ? base
        : fixedPlan({ ...a, formation, response: 'hold' }, lead, ally, pos, counter)
    for (const slot of [null, ...match.options]) {
      const plan = slot?.plan ?? match.hold
      if (!safeWin(plan) || (slot && !slot.test.blocked)) continue
      // No false "combo" when the one scout was sent away before the duel.
      if (formation !== 'line' && !plan.opening?.result) continue
      const response = slot?.role === 'scout' ? 'split' : slot ? 'guard' : 'hold'
      const changed = current !== formation
      const changes = Number(changed) + Number((slot?.role ?? null) !== (base.chosen?.role ?? null))
      choices.push({ match, formation, response, changed, slot, changes, plan })
    }
  }
  choices.sort(
    (x, y) =>
      Number(!!x.plan.tactic) - Number(!!y.plan.tactic) ||
      Number(!!x.slot) - Number(!!y.slot) ||
      x.changes - y.changes ||
      Number(x.changed) - Number(y.changed) ||
      (y.slot?.test.blocked ?? 0) - (x.slot?.test.blocked ?? 0),
  )
  if (!choices.length) return null
  const { formation, response, changed, match, slot, plan } = choices[0]
  const change = { formation, response }
  const effort = slot ? base.options.find((o) => o.role === slot.role).plan : base.hold
  const prior = base.plan
  const front = slot?.front ?? a
  const index = plan.opening?.result ? a.units.indexOf(front.units[plan.opening.lead]) : null
  const label = [
    changed ? formations[formation] : '',
    slot ? (slot.role === 'guard' ? '卫士' : '斥候') + '截援' : base.cut ? '全队迎战' : '',
  ]
    .filter(Boolean)
    .join('＋')
  const coordination = {
    auto: a.response === 'coordinate' && !!a.fieldWins?.[terrainAt(pos)],
    label,
    changed,
    cut: !!slot,
    formation,
    from: current,
    both: !!(
      slot &&
      changed &&
      match.hold.outcome !== 'win' &&
      effort.outcome !== 'win' &&
      plan.opening?.bonus > 0
    ),
    prior: projection(prior),
    onlyFormation: projection(match.hold),
    onlyCut: projection(effort),
    lead: index,
    interceptor: slot?.index ?? null,
    blocked: slot?.test.blocked ?? 0,
  }
  return { change, coordination, plan }
}

function jointPlan(a, lead, ally, pos, counter = true) {
  const base = fixedPlan(a, lead, ally, pos, counter)
  if (a.response !== 'coordinate' || !a.fieldWins?.[terrainAt(pos)]) return base
  const pick = coordinatedPlan(a, lead, ally, pos, counter, base)
  if (!pick) return base
  const solved = fixedPlan({ ...a, ...pick.change }, lead, ally, pos, counter)
  return { ...solved, coordination: pick.coordination }
}
function projection({ strength, enemy, outcome, injury, opening, stance, skill, tactic }) {
  return {
    strength,
    enemy,
    outcome,
    injury,
    stance,
    skill: skill ?? null,
    tactic: tactic ?? null,
    opening: { injury: opening?.injury ?? 0 },
  }
}
// Only retain serializable facts. Later changes to a member's experience,
// equipment or the enemy's memory cannot rewrite this battle's comparison.
function settleJoint(w, a, b, ally, joint, pos, trace, winner, lonePower) {
  const { combined, front, enemy, chosen, options, hold } = joint
  const count = combined.supportIndices.length
  const blocked = chosen?.test.blocked ?? 0
  const guided = !!combined.guided
  const h = {
    id: ally.id,
    name: ally.name,
    count,
    cut: !!chosen,
    blocked,
    guided,
    order: a.response ?? 'hold',
    alone: lonePower,
  }
  let report = guided ? `${ally.name}记得上次受阻，改派斥候带路。` : ''
  if (chosen || joint.coordination) {
    a.cash = front.cash
    if (joint.plan.tactic) a.kit = front.kit
  }
  if (chosen) {
    const u = a.units[chosen.index]
    h.role = chosen.role
    h.index = chosen.index
    if (blocked) {
      rememberCut(ally, pos, a.id)
      u.blocked = (u.blocked ?? 0) + blocked
    }
    report += `第 ${chosen.index + 1} 位${u.name}截援，挡住${ally.name} ${blocked}/${count} 人。`
  }
  if (enemy !== b) {
    settleSupport(b, ally, enemy)
    report += `${ally.name}有 ${count - blocked} 人加入${b.name}主阵。`
  }
  w.totals.jointFights++
  if (trace) {
    const t = w.totals
    t.playerJoint = (t.playerJoint ?? 0) + 1
    if (chosen) t.playerCuts = (t.playerCuts ?? 0) + 1
    if (blocked) t.playerBlocked = (t.playerBlocked ?? 0) + blocked
    if (guided) t.guided = (t.guided ?? 0) + 1
    h.hold = projection(hold)
    h.assembly = b.pos
    h.untrained = joint.untrained
    h.options = options.map(({ role, index, plan, test }) => ({
      role,
      index,
      plan: projection(plan),
      test,
    }))
    h.column = combined.supportIndices.map((i) => ally.units[i].role)
    trace.record.support = h
    if (chosen) trace.record.us.ranks[chosen.index].cut = true
    if (enemy !== b)
      for (const u of trace.record.them.ranks.slice(enemy.supportStart)) u.support = ally.name
  }
  // With no fighters through, only the diversion delays the other band.
  ally.busy = true
  ally.cooldown = blocked === count ? 2 : winner === a.id ? 8 : 3
  return report
}
function meetingPlan(w, waiting) {
  if (w.rally === false) return null
  const joint = rally(w, waiting)
  return joint && reinforce(joint.lead, joint.ally) ? joint : null
}
function contactAlly(joint, pairs) {
  if (!joint) return null
  const { lead, ally, to, target } = joint
  if (lead.pos !== to || ally.pos !== to) return null
  // Both must actually touch the same target. Crossing just one of their
  // approaches or slipping out of the meeting point splits the attackers.
  if (![lead, ally].every((b) => pairs.some(([a, r]) => a === target && r === b))) return null
  return (a, b) => (a === target && b === lead && !ally.cooldown && !ally.breakaway ? ally : null)
}
export { coordinatedPlan, settleJoint, responses, jointPlan, meetingPlan, contactAlly }
