import { coordinatedPlan, jointPlan } from './joint.js'
import { fieldOrder, formations } from './formations.js'
import { sidestep } from './sidestep.js'
import { advance, points } from './map.js'
import { scoutsSee } from './routing.js'
import { startDefense } from './defense.js'
import { decideCover } from './cover.js'
// Keep the familiar single-order shortcuts. Offer at most one additional
// no-wound interception when it earns a different result.
function turns(a, joint, pick, counter) {
  const choices = []
  if (pick.plan.outcome === 'win' && !pick.plan.injury && !pick.plan.opening?.injury) return choices
  for (const id of [...Object.keys(formations), 'attack']) {
    if (id === fieldOrder(a, pick.field) || id === a.stance) continue
    const change = id === 'attack' ? { stance: id } : { formation: id }
    const { plan, chosen } = jointPlan({ ...a, ...change }, joint.lead, joint.ally, pick.field, counter)
    if (plan.outcome !== 'win') continue
    const hurt = (plan.injury ?? 0) + (plan.opening?.injury ?? 0)
    if (
      pick.plan.outcome === 'win' &&
      hurt >= (pick.plan.injury ?? 0) + (pick.plan.opening?.injury ?? 0)
    )
      continue
    choices.push({ id, change, plan, hurt, role: chosen?.role, label: formations[id] ?? '强攻' })
  }
  const best = coordinatedPlan(a, joint.lead, joint.ally, pick.field, counter)
  if (best && !choices.some((o) => !o.hurt && Number(!!o.plan.tactic) <= Number(!!best.plan.tactic))) {
    best.coordination.auto = false
    choices.push({
      ...best,
      id: best.change.formation + '-' + best.change.response,
      label: best.coordination.label,
      hurt: 0,
    })
  }
  return choices.sort((a, b) => a.hurt - b.hurt)
}

function patrolChoice(w, a, joint, goals, starts) {
  if (!a || joint?.target !== a) return null
  const { lead, ally } = joint
  const visible = scoutsSee(w, a)
  if (!visible.includes(lead) || !visible.includes(ally)) return null
  const pick = sidestep(a, joint, goals[a.id], w.counter)
  if (!pick) return null

  // A rescue order takes priority over automatic withdrawal. Reuse the
  // actual merchant contacts rather than treating a nearby wagon as exposed.
  const actors = w.actors
    .filter((u) => u.kind === 'merchant' || u === lead || u === ally)
    .map((u) => ({ ...u }))
  const byId = new Map(actors.map((u) => [u.id, u]))
  const pairs = advance(actors, goals).map((ids) =>
    ids
      .map((id) => byId.get(id))
      .sort((x, y) => Number(x.kind === 'raider') - Number(y.kind === 'raider')),
  )
  const threats = startDefense(w, pairs, starts)
  const cover = decideCover(w, threats, a, lead, null, false, pick.field, ally)
  const wagons = [...threats.values()].map(({ cart }) => cart.name)
  const grant =
    a.stepOnce?.tick === w.tick && a.stepOnce.lead === lead.id && a.stepOnce.ally === ally.id
      ? a.stepOnce.to
      : null
  const alternatives = turns(a, joint, pick, w.counter)
  const change = alternatives.find((o) => o.id === grant)
  const manual = !!change || grant === 'stand' || pick.options.includes(grant)
  const remaining = Math.max(0, (a.lastStep ?? -3) + 3 - w.tick)
  const reason =
    a.coverOnce || a.relief || cover?.commit
      ? '优先救车'
      : pick.plan.outcome !== 'loss'
        ? '按原令不会败'
        : !pick.options.length
          ? '无路可退'
          : remaining
            ? `还需巡路 ${remaining} 刻`
            : null
  const to = manual
    ? grant === 'stand' || change
      ? null
      : grant
    : a.sidestep && !reason
      ? pick.options[0]
      : null
  return {
    ...pick,
    alternatives,
    change,
    rally: joint.to,
    tick: w.tick,
    lead: lead.id,
    ally: ally.id,
    wagons,
    reason,
    manual,
    to,
    cover: cover?.commit ? cover.name : null,
  }
}

function redirectPatrol(w, a, pick, goals, note) {
  if (!a) return
  if (a.stepOnce && !pick?.manual) w.missedStep = w.tick
  delete a.stepOnce
  if (!pick?.to) return
  const { to, plan, field, manual, lead, ally } = pick
  const r = w.automation.current
  if (r.lastStep) {
    r.earlierSteps ??= []
    r.earlierSteps.push(r.lastStep)
    if (r.earlierSteps.length > 4) r.earlierSteps.splice(1, 1)
  }
  r.sidesteps = (r.sidesteps ?? 0) + 1
  r.lastStep = {
    tick: w.tick,
    from: a.pos,
    direct: pick.direct,
    rally: pick.rally,
    cash: a.cash,
    bands: [lead, ally].map((id) => {
      const u = w.actors.find((x) => x.id === id)
      return { name: u.name, from: u.pos }
    }),
    to,
    lead,
    ally,
    field,
    manual,
    strength: plan.strength,
    enemy: plan.enemy,
    outcome: plan.outcome,
  }
  w.totals.sidesteps = (w.totals.sidesteps ?? 0) + 1
  goals[a.id] = a.goal = to
  a.busy = true
  a.lastStep = w.tick
  delete a.quarry
  if (a.relief) {
    delete a.relief
    w.totals.reliefTicks--
  }
  note(
    w,
    `${manual ? '奉令' : '自动'}侧撤至${points[to].name}，让出${points[field].name}，下刻继续巡路。`,
    a,
  )
}

// Record what happened, including the first subsequent engagement. Do
// not award a win, saved cargo or experience for a contact that never arose.
function followPatrol(w, a, patrolling) {
  const s = w.automation?.current?.lastStep
  if (!s || s.follow) return
  if (s.tick === w.tick) {
    s.lost = (w.roadOutcomes ?? [])
      .filter((e) => e.tick === w.tick && e.outcome === 'loss' && [s.lead, s.ally].includes(e.enemy))
      .reduce((n, e) => n + e.stolen, 0)
  }
  if (w.tick > s.tick && patrolling && !s.resumed) s.resumed = w.tick
  const r = w.battles?.[0]
  if (r?.tick === w.tick)
    s.follow = {
      cash: a.cash,
      tick: w.tick,
      name: r.them.name,
      joint: !!r.support,
      outcome: r.plan.outcome,
    }
}
// Only apply the override at confirmed double contact, then restore both
// standing orders before another actor can make a decision.
function withOrders(pick, a, b, ally, fight) {
  if (!pick?.change || a.id !== 'us' || b.id !== pick.lead || ally?.id !== pick.ally) return fight()
  const { change, coordination, label } = pick.change
  const restore = Object.keys(change).map((key) => [key, Object.hasOwn(a, key), a[key]])
  Object.assign(a, change)
  try {
    return fight(label, coordination)
  } finally {
    for (const [key, had, value] of restore) {
      if (had) a[key] = value
      else delete a[key]
    }
  }
}
export { patrolChoice, redirectPatrol, followPatrol, withOrders }
