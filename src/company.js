import { terrainAt } from './terrain.js'
import { trainingCredit } from './mastery.js'

// Personal gear travels with its owner. Porters add pack space that remains
// available while they recover, so a wound never silently discards cargo.
export const roles = {
  guard: { name: '卫士', price: 18, power: 3, capacity: 0 },
  scout: { name: '斥候', price: 16, power: 2, capacity: 0 },
  porter: { name: '脚夫', price: 12, power: 1, capacity: 4 },
}

const starts = {
  player: { cash: 90, roles: ['leader', 'guard', 'scout'] },
  merchant: { cash: 90, roles: ['leader', 'scout', 'porter'] },
  raider: { cash: 36, roles: ['guard', 'guard', 'scout'] },
  guard: { cash: 60, roles: ['leader', 'guard', 'guard', 'scout'] },
}
const training = [3, 10, 25]
const maxMorale = 3
export const maxUnits = 12

function unit(role) {
  return { role, name: roles[role]?.name ?? '队长', xp: 0, wounded: 0 }
}

export function createCompany(id, name, pos, kind) {
  if (!Object.hasOwn(starts, kind)) throw new RangeError('未知队伍类型')
  const start = starts[kind]
  return {
    id,
    name,
    pos,
    kind,
    cash: start.cash,
    cargo: { grain: 0, coal: 0, tools: 0, herb: 0 },
    capacity: start.roles.reduce((n, role) => n + (roles[role]?.capacity ?? 0), 4),
    units: start.roles.map(unit),
    morale: maxMorale,
  }
}

// At zero morale the original three places stay on duty. Beyond them only
// paid positions fight. Equipment still travels with the company.
export function fightingLine(actor) {
  const limit = actor.morale === 0 ? Math.max(3, actor.lastPaid ?? 0) : actor.units.length
  return actor.units.slice(0, limit).filter((u) => !u.wounded)
}

export function veteranBonus(u) {
  const experience = u.xp + (u.training ?? 0)
  let bonus = 0
  for (const threshold of training) if (experience >= threshold) bonus++
  return bonus
}

export function formationBonus(actor, ready = fightingLine(actor).length) {
  return Math.min(actor.mastery?.drill ?? 0, Math.max(0, ready - 2))
}
export function stats(actor) {
  let ready = 0
  let scouts = 0
  let power = 0
  for (const u of fightingLine(actor)) {
    ready++
    if (u.role === 'scout') scouts++
    power += roles[u.role]?.power ?? 2
    power += veteranBonus(u)
  }
  // Each additional formation needs a larger active line, including after a flank.
  power += formationBonus(actor, ready)
  if (ready) power = Math.max(1, Math.floor((power * (7 + actor.morale)) / 10))
  return {
    power,
    ready,
    scouts,
    morale: actor.morale,
    wounded: actor.units.filter((u) => u.wounded > 0).length,
    wage: actor.units.length,
  }
}

export function recruit(actor, role) {
  if (!Object.hasOwn(roles, role) || actor.units.length + (actor.reserves?.length ?? 0) >= maxUnits)
    return false
  const job = roles[role]
  if (actor.cash < job.price) return false
  actor.cash -= job.price
  const hire = unit(role)
  const credit = trainingCredit(actor)
  if (credit) hire.training = credit
  actor.units.push(hire)
  actor.capacity += job.capacity
  return true
}

// Shared by nightly settlement, treatment decisions and the displayed recovery date.
export function afterNight(u, resting, day) {
  if (day != null && u.hurtDay === day) return u.wounded
  return Math.max(0, u.wounded - (resting ? 2 : 1))
}

// Once per world day. A missed payroll affects morale, not a second debt
// that would trap a defeated company without any way to recover.
export function upkeep(actor, resting, day) {
  const due = actor.units.length
  const paid = Math.min(due, Math.max(0, actor.cash))
  actor.cash -= paid
  actor.lastPaid = paid
  const change = paid < due ? -1 : resting ? 2 : 1
  actor.morale = Math.max(0, Math.min(maxMorale, actor.morale + change))
  for (const u of actor.units) {
    if (!u.wounded) continue
    u.wounded = afterNight(u, resting, day)
    if (!u.wounded) delete u.hurtDay
  }
  return paid
}

function woundFront(actor, days, day, skillUser) {
  const line = fightingLine(actor)
  const target = actor.units[skillUser] ?? line.find((u) => u.role === 'guard') ?? line[0]
  target.wounded = days
  if (day != null) target.hurtDay = day
  else delete target.hurtDay
  return target.name
}

function enemies(a, b) {
  return a.id !== b.id && a.kind !== b.kind && b.kind === 'raider'
}

export function attackBonus(a) {
  const patients = (a.rearWounded ?? 0) + a.units.filter((u) => u.wounded > 0).length
  if (!patients) return 2
  const porters = fightingLine(a).filter((u) => u.role === 'porter').length
  return patients > porters ? 1 : 2
}

function basicPlan(a, b, stance, left, right) {
  const enemy = right.power
  const strength = left.power
  if (!enemies(a, b) || !left.ready || !right.ready) {
    return { outcome: 'unavailable', stance: null, strength, enemy, injury: 0, loot: 0 }
  }

  const canEscape = left.scouts > right.scouts || strength >= enemy + 3
  const attackPower = strength + attackBonus(a)
  if (stance === 'adaptive') {
    stance = 'guard'
    if (strength < enemy) {
      if (canEscape) stance = 'avoid'
      else if (attackPower >= enemy) stance = 'attack'
    }
  }
  if (stance === 'avoid' && canEscape) {
    return { outcome: 'escape', stance, strength, enemy, injury: 0, loot: 0 }
  }

  const attack = stance === 'attack'
  const effective = attack ? attackPower : stance === 'avoid' ? strength - 1 : strength
  const won = effective >= enemy
  const gold = Math.min(8, Math.max(0, won ? b.cash : a.cash))
  return {
    outcome: won ? 'win' : 'loss',
    stance,
    strength: effective,
    enemy,
    injury: won ? (attack ? 2 : 0) : attack ? 3 : 2,
    loot: won || !gold ? gold : -gold,
  }
}

export const tacticRules = {
  line: { role: 'guard', pass: 2, plain: 1, woods: 0 },
  screen: { role: 'scout', pass: 0, plain: 2, woods: 4 },
}

export function tacticBonus(a, tactic, terrain) {
  const rule = tacticRules[tactic]
  const ready = fightingLine(a)
  const specialists = ready.filter((u) => u.role === rule.role)
  if (ready.length < 2 || !specialists.length) return null
  return rule[terrain] + Number(specialists.some((u) => u.xp >= 10))
}

// Only spend a kit when it prevents an injury. An explicit attack takes
// priority, but a risky attack chosen by adaptive orders can be replaced.
function applyKit(a, stance, pos, left, plan) {
  if (!plan.injury || stance === 'attack' || left.ready < 2 || !pos) return plan
  const { tactic, kit } = a
  if (!Number.isSafeInteger(kit) || kit <= 0 || !Object.hasOwn(tacticRules, tactic)) return plan
  if (tactic === 'line' && stance !== 'guard' && stance !== 'adaptive') return plan
  const terrain = terrainAt(pos)
  if (!terrain) return plan
  const bonus = tacticBonus(a, tactic, terrain)
  if (bonus === null) return plan
  const enemy = plan.enemy
  if (enemy - left.power > bonus) return plan
  const line = tactic === 'line'
  return {
    outcome: line ? 'win' : 'escape',
    stance: line ? 'guard' : 'avoid',
    strength: left.power + (line ? bonus : 0),
    enemy,
    injury: 0,
    loot: 0,
    tactic,
    bonus,
  }
}

export const skillRules = {
  rotate: { role: 'guard', required: 1 },
  raid: { role: 'scout', required: 3 },
}

// Use the actual pre-battle line, including any flank detachment. Recruit
// training affects power but never qualifies someone for a combat skill.
export function skillStatus(a, skill) {
  const { role, required } = skillRules[skill]
  const line = fightingLine(a)
  const experienced = (u) => u.role === role && u.xp >= required
  const user = line.find(experienced)
  const best = Math.max(0, ...a.units.filter((u) => u.role === role).map((u) => u.xp))
  const reason =
    best < required
      ? `实战 ${best}/${required}`
      : !user
        ? '老兵未出战'
        : line.length < 2
          ? '需两人参战'
          : ''
  return { reason, skillUser: a.units.indexOf(user) }
}

export function previewBattle(a, b, stance = 'guard', pos = null) {
  const left = stats(a)
  const basic = basicPlan(a, b, stance, left, stats(b))
  const plan = applyKit(a, stance, pos, left, basic)
  const skill = a.skill
  if (!plan.injury || !Object.hasOwn(skillRules, skill)) return plan
  if (stance !== 'attack' && stance !== 'adaptive') return plan
  const { reason, skillUser } = skillStatus(a, skill)
  if (reason) return plan
  if (skill === 'rotate' && plan.outcome === 'win' && plan.loot >= 4)
    return { ...plan, skill, skillUser, injury: 1, loot: plan.loot - 4 }
  if (skill === 'raid' && plan.outcome === 'loss' && left.power + attackBonus(a) + 1 === plan.enemy)
    return {
      ...plan,
      skill,
      skillUser,
      stance: 'attack',
      outcome: 'win',
      strength: plan.enemy,
      injury: 3,
      loot: Math.min(8, Math.max(0, b.cash)),
    }
  return plan
}

// The world owns movement, cooldowns, reclaimed goods and bounties.
export function battle(a, b, stance = 'guard', pos = null, day) {
  const plan = previewBattle(a, b, stance, pos)
  if (plan.outcome === 'unavailable') {
    return { winner: null, report: enemies(a, b) ? '一方无人能战，未交锋。' : '没有可交战的敌队。' }
  }
  if (plan.tactic) a.kit--
  if (plan.tactic === 'screen') {
    return {
      winner: null,
      tactic: plan.tactic,
      report: `${a.name}的斥候掩护撤离，避开${b.name}，器械余 ${a.kit} 次。`,
    }
  }
  if (plan.outcome === 'escape') {
    return { winner: null, report: `${a.name}绕开了${b.name}，双方未交锋。` }
  }

  const won = plan.outcome === 'win'
  const [winner, loser] = won ? [a, b] : [b, a]
  const gold = Math.abs(plan.loot)
  loser.cash -= gold
  winner.cash += gold

  // Count participation before assigning this encounter's wounds.
  for (const side of [a, b]) {
    for (const u of fightingLine(side)) u.xp++
  }
  const hurt = woundFront(loser, won ? 2 : plan.injury, day)
  if (plan.tactic === 'line') {
    return {
      winner: winner.id,
      tactic: plan.tactic,
      report: `${a.name}列阵（${plan.strength} 对 ${plan.enemy}），击退${b.name}，敌方${hurt}负伤。未追缴，器械余 ${a.kit} 次。`,
    }
  }
  const attackerHurt = won && plan.injury ? woundFront(a, plan.injury, day, plan.skillUser) : null
  if (plan.skill) {
    const action = plan.skill === 'rotate' ? '卫士轮护' : '斥候突袭'
    const cost = plan.skill === 'rotate' ? '少夺 4 G，' : ''
    return {
      winner: winner.id,
      skill: plan.skill,
      skillUser: plan.skillUser,
      report: `${a.name}${action}（${plan.strength} 对 ${plan.enemy}），获胜夺得 ${gold} G，${b.name}的${hurt}负伤。${cost}${attackerHurt}伤休 ${plan.injury} 日。`,
    }
  }
  const extra = attackerHurt ? `，强攻方${attackerHurt}也负伤` : ''
  const action = plan.stance === 'attack' ? '强攻' : plan.stance === 'avoid' ? '绕行被截' : '防守'
  return {
    winner: winner.id,
    report: `${a.name}${action}（${plan.strength} 对 ${plan.enemy}），${winner.name}获胜夺得 ${gold} G，${loser.name}的${hurt}负伤${extra}。`,
  }
}
