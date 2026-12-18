import { previewBattle, recruit, roles, stats, fightingLine } from './company.js'
import { jointPlan } from './joint.js'

// Replay the same battlefield against the enemy's pre-contact snapshot.
// No travel, payroll or morale recovery is assumed between alternatives.
export function rematch(a, enemy, pos, ally = null, counter = true) {
  function compare(team) {
    const { power, ready } = stats(team)
    const joint = ally && jointPlan(team, enemy, ally, pos, counter)
    const plan = joint?.plan ?? previewBattle(team, enemy, team.stance, pos)
    const cut = joint?.chosen
    return {
      plan,
      power,
      ready,
      ...(cut ? { cut: cut.role, blocked: cut.test.blocked } : {}),
    }
  }

  const rested = {
    ...a,
    units: a.units.map((u) => (u.wounded ? { ...u, wounded: 0 } : u)),
  }
  function withRecruit(role) {
    // Finance only the missing purchase price. Avoid infinite cash in loot
    // predictions and use the regular roster limit and recruitment training.
    const team = { ...rested, units: rested.units.slice(), cash: Math.max(a.cash, roles[role].price) }
    return recruit(team, role) ? compare(team) : null
  }

  return {
    now: compare(a),
    rested: compare(rested),
    guard: withRecruit('guard'),
    scout: withRecruit('scout'),
    press: compare({ ...rested, stance: 'press' }),
    shield: compare({ ...rested, formation: 'shield' }),
    skirmish: compare({ ...rested, formation: 'skirmish' }),
  }
}

// Compare only the actual contact. Keep both enemy parties, stance and
// terrain fixed. Removing a fighter can change who leads or intercepts.
export function decisiveHire(a, b, pos, ally, counter) {
  const line = fightingLine(a)
  for (let i = a.units.length - 1; i >= 0; i--) {
    const u = a.units[i]
    if (!u.enlistedAt || u.decisiveAt || !line.includes(u)) continue
    const smaller = { ...a, units: a.units.filter((x) => x !== u) }
    const joint = ally && jointPlan(smaller, b, ally, pos, counter)
    const p = joint?.plan ?? previewBattle(smaller, b, a.stance, pos)
    if (p.outcome !== 'win')
      return {
        index: i,
        role: u.role,
        joined: u.enlistedAt,
        without: { strength: p.strength, enemy: p.enemy, outcome: p.outcome, stance: p.stance },
      }
  }
  return null
}
