import { fightingLine, veteranBonus } from './company.js'
import { jointPlan } from './joint.js'

function snapshot({ plan, chosen }) {
  return { strength: plan.strength, enemy: plan.enemy, blocked: chosen?.test.blocked ?? 0 }
}

function coordinated(joint) {
  const { plan, chosen } = joint
  return (
    chosen?.test.blocked > 0 &&
    plan.opening?.bonus > 0 &&
    plan.outcome === 'win' &&
    !plan.injury &&
    !plan.opening.injury
  )
}

// Only test an actual next rank. The displayed counts are real fights, even
// when training contributes to the threshold. Do not rank up the whole line.
export function nextRankPair(a, lead, ally, pos, counter = true) {
  if (!ally) return null
  const ready = fightingLine(a)
  if (ready.length < 3) return null
  const candidates = []
  for (const u of ready) {
    if (u.role !== 'guard' && u.role !== 'scout') continue
    if (veteranBonus({ ...u, xp: u.xp + 1 }) > veteranBonus(u))
      candidates.push({ index: a.units.indexOf(u), from: u.xp, to: u.xp + 1 })
  }
  if (!candidates.length) return null

  // Explicit orders avoid recursively invoking an automatic coordination rule.
  const orders = []
  for (const formation of ['shield', 'skirmish']) {
    for (const response of ['guard', 'split']) {
      const team = { ...a, formation, response }
      const current = jointPlan(team, lead, ally, pos, counter)
      if (!current || coordinated(current)) return null
      if (current.chosen) orders.push({ team, before: snapshot(current) })
    }
  }

  function tryMembers(members) {
    const units = a.units.slice()
    for (const { index, to } of members) units[index] = { ...units[index], xp: to }
    for (const { team, before } of orders) {
      const joint = jointPlan({ ...team, units }, lead, ally, pos, counter)
      if (!coordinated(joint)) continue
      // Detachment and initiative can both change when a rank changes.
      // Translate the winning front's index back to the original roster.
      const cut = joint.chosen.index
      const opener = units.indexOf(joint.front.units[joint.plan.opening.lead])
      if (opener < 0 || opener === cut || members.some((m) => m.index !== opener && m.index !== cut))
        continue
      return {
        lead: opener,
        cut,
        members,
        before,
        after: snapshot(joint),
        formation: team.formation,
        response: team.response,
      }
    }
    return null
  }

  // Prefer a single attainable promotion over two simultaneous ones.
  for (const candidate of candidates) {
    const result = tryMembers([candidate])
    if (result) return result
  }
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const result = tryMembers([candidates[i], candidates[j]])
      if (result) return result
    }
  }
  return null
}
