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

export function stats(actor) {
  let ready = 0
  let scouts = 0
  let power = 0
  for (const u of actor.units) {
    if (u.wounded > 0) continue
    ready++
    if (u.role === 'scout') scouts++
    power += roles[u.role]?.power ?? 2
    for (const threshold of training) if (u.xp >= threshold) power++
  }
  if (ready) power = Math.max(1, Math.floor((power * (7 + actor.morale)) / 10))
  return {
    power,
    ready,
    scouts,
    morale: actor.morale,
    wounded: actor.units.length - ready,
    wage: actor.units.length,
  }
}

export function recruit(actor, role) {
  if (!Object.hasOwn(roles, role) || actor.units.length >= maxUnits) return false
  const job = roles[role]
  if (actor.cash < job.price) return false
  actor.cash -= job.price
  actor.units.push(unit(role))
  actor.capacity += job.capacity
  return true
}

// Once per world day. A missed payroll affects morale, not a second debt
// that would trap a defeated company without any way to recover.
export function upkeep(actor, resting) {
  const due = actor.units.length
  const paid = Math.min(due, Math.max(0, actor.cash))
  actor.cash -= paid
  const change = paid < due ? -1 : resting ? 2 : 1
  actor.morale = Math.max(0, Math.min(maxMorale, actor.morale + change))
  for (const u of actor.units) {
    u.wounded = Math.max(0, u.wounded - (resting ? 2 : 1))
  }
  return paid
}

function woundFront(actor, days) {
  const guard = actor.units.find((u) => !u.wounded && u.role === 'guard')
  const target = guard ?? actor.units.find((u) => !u.wounded)
  target.wounded = days
  return target.name
}

// The world resolves contact (including crossing on the road), retreat and
// cooldown. This function resolves only the two companies actually present.
export function battle(a, b, stance = 'guard') {
  if (a.id === b.id || a.kind === b.kind || b.kind !== 'raider') {
    return { winner: null, report: '没有可交战的敌队。' }
  }
  const left = stats(a)
  const right = stats(b)
  if (!left.ready || !right.ready) {
    return { winner: null, report: '一方无人能战，未交锋。' }
  }
  if (stance === 'avoid' && (left.scouts > right.scouts || left.power >= right.power + 3)) {
    return { winner: null, report: `${a.name}绕开了${b.name}，双方未交锋。` }
  }

  const attack = stance === 'attack'
  const avoid = stance === 'avoid'
  const strength = left.power + (attack ? 2 : avoid ? -1 : 0)
  const [winner, loser] = strength >= right.power ? [a, b] : [b, a]
  const gold = Math.min(8, Math.max(0, loser.cash))
  loser.cash -= gold
  winner.cash += gold

  // Count participation before assigning this encounter's wounds.
  for (const side of [a, b]) {
    for (const u of side.units) if (!u.wounded) u.xp++
  }
  const hurt = woundFront(loser, attack && loser === a ? 3 : 2)
  const attackerHurt = attack && winner === a ? woundFront(a, 2) : null
  const extra = attackerHurt ? `，强攻方${attackerHurt}也负伤` : ''
  const action = attack ? '强攻' : avoid ? '绕行被截' : '防守'
  return {
    winner: winner.id,
    report: `${a.name}${action}（${strength} 对 ${right.power}），${winner.name}获胜夺得 ${gold} G，${loser.name}的${hurt}负伤${extra}。`,
  }
}
