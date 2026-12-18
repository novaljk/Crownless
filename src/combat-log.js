import {
  previewBattle,
  fightingLine,
  stats,
  veteranBonus,
  skillStatus,
  roles,
  formationBonus,
} from './company.js'
import { flankForce } from './flank.js'
function army(a, front) {
  const line = fightingLine(front)
  return {
    base: line.reduce((n, u) => n + (roles[u.role]?.power ?? 2), 0),
    experience: line.reduce((n, u) => n + veteranBonus(u), 0),
    drill: formationBonus(front, line.length),
    name: a.name,
    power: stats(a).power,
    deployed: stats(front).power,
    ranks: a.units.map((u) => ({
      name: u.name,
      role: u.role,
      xp: u.xp,
      bonus: veteranBonus(u),
      field: line.includes(u),
      wound: u.wounded,
    })),
  }
}
function beginFight(w, a, b, pos, flank, contact) {
  const front = (flank && flankForce(a)) || a
  const plan = previewBattle(front, b, a.stance, pos)
  const selected = a.skill ?? 'none'
  const fallback =
    selected === 'none' || plan.skill
      ? ''
      : skillStatus(front, selected).reason ||
        (plan.tactic
          ? '器械优先'
          : !['attack', 'adaptive'].includes(a.stance)
            ? '姿态未选应变或强攻'
            : plan.stance !== 'attack' && plan.outcome !== 'loss'
              ? '无需强攻'
              : selected === 'rotate'
                ? plan.outcome !== 'win'
                  ? '强攻不能取胜'
                  : '可夺不足 4 G'
                : '强攻没有恰好差 1 点')
  return {
    record: {
      selected,
      fallback,
      tick: w.tick,
      pos,
      enemy: b.id,
      contact,
      flank: front !== a,
      order: a.stance,
      plan,
      us: army(a, front),
      them: army(b, b),
    },
    gold: a.cash,
    bounty: w.totals.playerRewards ?? 0,
    cargo: { ...a.cargo },
  }
}
function settleArmy(side, a) {
  side.after = stats(a).power
  for (const [i, row] of side.ranks.entries()) {
    const u = a.units[i]
    row.gain = u.xp - row.xp
    row.promoted = veteranBonus(u) - row.bonus
    row.hurt = u.wounded - row.wound
  }
}
function endFight(w, event, a, b, summary) {
  if (!event) return
  const { record: r } = event
  r.summary = summary
  r.gold = a.cash - event.gold
  r.bounty = (w.totals.playerRewards ?? 0) - event.bounty
  r.cargo = Object.fromEntries(
    Object.keys(a.cargo)
      .filter((g) => a.cargo[g] !== event.cargo[g])
      .map((g) => [g, a.cargo[g] - event.cargo[g]]),
  )
  settleArmy(r.us, a)
  settleArmy(r.them, b)
  w.battles ??= []
  w.battles.unshift(r)
  if (w.battles.length > 12) w.battles.pop()
}
export { beginFight, endFight }
