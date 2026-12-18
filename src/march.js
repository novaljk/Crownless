import { meetingPlan, jointPlan } from './joint.js'
import { towns, points } from './map.js'
import { chooseRoute, contactPoints, scoutsSee } from './routing.js'
import { previewBattle } from './company.js'
import { readyToReturn } from './muster.js'
const policies = { fast: '直行', detour: '绕路', cautious: '谨慎' }
const waitLimit = 2

// Match the start of the next tick, before anyone moves, earns pay or musters.
// In-tick callers already have this state and must not advance it again.
function lookout(w, a, project = true) {
  function next(v) {
    if (!project) return v
    const actor = v.cooldown > 0 ? { ...v, cooldown: v.cooldown - 1 } : v
    if (actor.recovering && towns[actor.pos] && readyToReturn(actor))
      return { ...actor, recovering: false, jobTown: null }
    return actor
  }
  const world = { actors: w.actors.map(next) }
  const observer = next(a)
  const enemies = scoutsSee(world, observer)
  const onlyCostly = a.lossOnly && a.routing && a.routing !== 'fast'
  const hazards = new Set()
  const losses = new Set()
  const risks = []
  for (const b of enemies) {
    // A banner observed in town can threaten several roads at once. Check
    // each road separately; a safe interception on one cannot clear another.
    const ordinary =
      a.kit > 0 || (a.formation && a.formation !== 'line') ? null : previewBattle(observer, b, a.stance)
    let risk = false
    for (const pos of contactPoints(b)) {
      const outcome = ordinary ?? previewBattle(observer, b, a.stance, pos)
      if (outcome.outcome === 'loss') losses.add(pos)
      if (!onlyCostly || outcome.outcome === 'loss' || outcome.injury > 0 || outcome.opening?.injury) {
        hazards.add(pos)
        risk = true
      }
    }
    if (risk) risks.push(b)
  }
  let joint = null
  if (observer.kind === 'player' && enemies.length >= 2 && w.rally !== false) {
    // In town show the risk of leaving the walls, not of resting inside.
    const target =
      project && observer.mode === 'rest' && towns[observer.pos]
        ? { ...observer, mode: 'move' }
        : observer
    const forecast = meetingPlan({ actors: world.actors.map((u) => (u.id === target.id ? target : u)) })
    if (
      forecast?.target === target &&
      enemies.includes(forecast.lead) &&
      enemies.includes(forecast.ally)
    ) {
      const { lead, ally, to } = forecast
      const plan = jointPlan(target, lead, ally, to, w.counter)
      joint = { ...forecast, ...plan }
      const choice = plan.plan
      if (choice.outcome === 'loss') losses.add(to)
      if (!onlyCostly || choice.outcome === 'loss' || choice.injury || choice.opening?.injury) {
        hazards.add(to)
        for (const b of [lead, ally]) if (!risks.includes(b)) risks.push(b)
      }
    }
  }
  return { hazards: [...hazards], lossHazards: [...losses], enemies, risks, ...(joint ? { joint } : {}) }
}

function planLeg(a, to, hazards, policy = a.routing ?? 'fast') {
  const current = a.leg?.to === to && policy === (a.routing ?? 'fast') ? a.leg : null
  // A changing offer cannot reset the wait limit while still in the same town.
  const held = current?.held ?? (a.leg?.waitingAt === a.pos ? a.leg.held : 0)
  const choice = chooseRoute(a.pos, to, hazards, policy)
  if (current?.trail?.length) {
    // Finish the chosen bypass instead of turning back on a new sighting.
    return {
      ...choice,
      action: 'detour',
      path: [...current.trail],
      extra: current.trail.length - choice.direct.length,
      held,
      locked: true,
    }
  }
  if (choice.action === 'wait' && held >= waitLimit)
    return { ...choice, action: 'direct', path: choice.direct, extra: 0, held, forced: true }
  return { ...choice, held }
}

function travelStep(w, a, to, note) {
  if (!to || a.pos === to || !a.routing || a.routing === 'fast') {
    a.leg = null
    return to
  }
  const choice = planLeg(a, to, lookout(w, a, false).hazards)
  if (choice.action === 'wait') {
    a.leg = { to, held: choice.held + 1, waitingAt: a.pos }
    if (a.id === 'us') w.totals.waits++
    note(w, `${a.name}在${towns[a.pos].name}等一刻，前方可能遇袭（${a.leg.held}/${waitLimit}）。`, a)
    return null
  }
  if (choice.action === 'detour') {
    if (!choice.locked) {
      if (a.id === 'us') w.totals.detours++
      const via = choice.path.find((id) => id !== to && towns[id])
      note(
        w,
        `${a.name}${via ? '取道' + towns[via].name : '避开险段'}，前往${points[to].name}，多走 ${choice.extra} 刻。`,
        a,
      )
    }
    a.leg = { to, held: choice.held, trail: choice.path.slice(1) }
  } else if (choice.forced) {
    a.leg = { to, held: choice.held }
    note(w, `${a.name}等满两刻，按约定沿短路出发。`, a)
  } else if (a.leg?.to !== to) a.leg = null
  return choice.path[0] ?? null
}

function hasRouteChoice(a) {
  if (a.tending) return false
  return !!(a.errand || a.mode === 'move' || a.mode === 'supply' || a.mode === 'trade')
}
export { policies, waitLimit, lookout, planLeg, travelStep, hasRouteChoice }

// Quote only the next leg. Do not extrapolate a hostile banner beyond sight.
export function delayEstimate(w, a, project) {
  if (!a.routing || a.routing === 'fast') return () => 0
  const { hazards } = lookout(w, a, project)
  if (!hazards.length && !a.leg?.trail?.length) return () => 0
  const extra = new Map()
  return (to) => {
    if (!extra.has(to)) {
      const leg = planLeg(a, to, hazards)
      extra.set(to, leg.action === 'wait' ? waitLimit - leg.held : leg.extra)
    }
    return extra.get(to)
  }
}
