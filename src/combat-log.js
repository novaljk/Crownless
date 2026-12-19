import { fieldOrder } from './formations.js'
import {
  previewBattle,
  mainBody,
  fightingLine,
  stats,
  veteranBonus,
  skillStatus,
  roles,
  formationBonus,
} from './company.js'
import { flankForce } from './flank.js'
function army(a, front, body, opening, lead, escape) {
  const line = fightingLine(body)
  const duel = opening?.result
  const field = fightingLine(front)
  return {
    base: line.reduce((n, u) => n + (roles[u.role]?.power ?? 2), 0),
    experience: line.reduce((n, u) => n + veteranBonus(u), 0),
    drill: formationBonus(front, line.length),
    name: a.name,
    power: stats(a).power,
    deployed: stats(body).power,
    ranks: a.units.map((u) => ({
      name: u.name,
      role: u.role,
      xp: u.xp,
      bonus: veteranBonus(u),
      field: duel && escape ? u === lead : field.includes(u),
      main: !escape && line.includes(u),
      wound: u.wounded,
    })),
  }
}
function beginFight(w, a, b, pos, flank, contact, detached) {
  const front = detached || (flank && flankForce(a)) || a
  const plan = previewBattle(front, b, a.stance, pos)
  const { opening } = plan
  const body = mainBody(front, opening)
  const lead = front.units[opening?.lead]
  const rival = b.units[opening?.rival]
  const escape = plan.outcome === 'escape'
  const recorded = opening?.result ? { ...opening, lead: a.units.indexOf(lead) } : opening
  const selected = a.skill ?? 'none'
  const fallback =
    selected === 'none' || plan.skill
      ? ''
      : skillStatus(body, selected).reason ||
        (plan.tactic
          ? '器械优先'
          : !['attack', 'adaptive', 'press'].includes(a.stance)
            ? '姿态未选应变、求胜或强攻'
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
      flank: !!flank && front !== a,
      order: a.stance,
      formation: fieldOrder(a, pos),
      automatic: a.formation === 'orders',
      plan: recorded ? { ...plan, opening: recorded } : plan,
      ...(recorded ? { opening: recorded } : {}),
      us: army(a, front, body, opening, lead, escape),
      them: army(b, b, b, opening, rival, escape),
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
  const o = r.opening
  if (o?.result) {
    w.totals.duels = (w.totals.duels ?? 0) + 1
    if (o.result === 'win') w.totals.duelWins = (w.totals.duelWins ?? 0) + 1
    if (o.injury) w.totals.leadWounds = (w.totals.leadWounds ?? 0) + 1
    if (r.automatic) w.totals.autoLeads = (w.totals.autoLeads ?? 0) + 1
  }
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
  const cover = lastConvoy(w)
  const decisive = lastDecisive(w)
  const pair = lastPair(w)
  if (w.battles.length > 12) {
    const past = w.battles.pop()
    if (past.support) w.pastJoint = [past, ...(w.pastJoint ?? [])].slice(0, 2)
  }
  // Keep only the two newest joint fights across both lists. Never
  // duplicate a report in the save, even across an offline catch-up.
  if (w.pastJoint?.length) w.pastJoint = jointReports(w).filter((f) => !w.battles.includes(f))
  if (cover && !w.battles.includes(cover) && !w.pastJoint?.includes(cover)) w.pastConvoy = cover
  else delete w.pastConvoy
  if (
    decisive &&
    !w.battles.includes(decisive) &&
    !w.pastJoint?.includes(decisive) &&
    w.pastConvoy !== decisive
  )
    w.pastDecisive = decisive
  else delete w.pastDecisive
  if (
    pair &&
    !w.battles.includes(pair) &&
    !w.pastJoint?.includes(pair) &&
    pair !== w.pastConvoy &&
    pair !== w.pastDecisive
  )
    w.pastPair = pair
  else delete w.pastPair
}
export function lastPair(w) {
  return (
    w.battles?.find((f) => f.coordination?.both) ??
    [...(w.pastJoint ?? []), w.pastConvoy, w.pastDecisive, w.pastPair]
      .filter((f) => f?.coordination?.both)
      .sort((a, b) => b.tick - a.tick)[0]
  )
}
export function lastDecisive(w) {
  return (
    w.battles?.find((f) => f.decisive) ??
    [...(w.pastJoint ?? []), w.pastConvoy, w.pastDecisive]
      .filter((f) => f?.decisive)
      .sort((a, b) => b.tick - a.tick)[0]
  )
}
export function lastConvoy(w) {
  return (
    w.battles?.find((r) => r.convoy?.commit) ??
    w.pastJoint?.find((r) => r.convoy?.commit && r.tick > (w.pastConvoy?.tick ?? 0)) ??
    w.pastConvoy
  )
}
export function jointReports(w) {
  return [...(w.battles ?? []).filter((r) => r.support), ...(w.pastJoint ?? [])].slice(0, 2)
}
export function reportAt(w, tick) {
  if (w.pastPair && w.pastPair.tick === tick) return w.pastPair
  if (w.pastDecisive && w.pastDecisive.tick === tick) return w.pastDecisive
  if (w.pastConvoy && w.pastConvoy.tick === tick) return w.pastConvoy
  return w.battles?.find((r) => r.tick === tick) ?? w.pastJoint?.find((r) => r.tick === tick)
}
export { beginFight, endFight }
