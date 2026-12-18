import { points, towns, roads, route } from './map.js'
import { stats } from './company.js'
import { onDuty } from './traffic.js'
import { distance } from './freight.js'

const endpoints = new Map()
for (const [from, to, length] of roads)
  for (let i = 1; i < length; i++) endpoints.set(`${from}-${to}-${i}`, [from, to])

export function roadOf(pos) {
  return endpoints.get(pos)?.join('-')
}

export const bond = 3
const tiers = [
  { trips: 5, ready: 7, power: 18, pay: 8 },
  { trips: 3, ready: 5, power: 13, pay: 6 },
  { trips: 1, ready: 3, power: 7, pay: 4 },
]

function qualifies(a, terms) {
  const { ready, power } = stats(a)
  return ready >= terms.ready && power >= terms.power
}

// Only completed observations of actual commercial freight can create demand.
// Before movement use the last 28 completed ticks, exactly as the panel does.
export function contractOffer(w, a, pos, at = w.tick + 1, steps = 0) {
  const pair = endpoints.get(pos)
  if (!pair) return null
  const trips = new Set(
    (w.traffic ?? [])
      .filter((e) => e.pos === pos && e.trip && at + steps - e.tick <= 28)
      .map((e) => e.trip),
  ).size
  const [left, right] = pair
  const source = w.markets[left].cash >= w.markets[right].cash ? left : right
  const budget = w.markets[source].cash - 40
  const available = tiers.filter((t) => t.trips <= trips)
  const terms = available.find((t) => qualifies(a, t) && t.pay <= budget)
  const next = available.findLast((t) => !qualifies(a, t))
  const holder = w.actors.find((b) => b.shift && roadOf(b.shift.pos) === roadOf(pos))
  // Companies may set out for the next opening. A delayed handover can
  // still spoil the trip, since an estimate never reserves the next shift.
  const occupied = holder && 4 - holder.shift.served > steps
  const reason = occupied
    ? holder.name +
      '在' +
      points[holder.shift.pos].name +
      '值守，已完成 ' +
      holder.shift.served +
      '/4 刻'
    : !trips
      ? '近七日没有商队运货'
      : !available.some((t) => qualifies(a, t))
        ? '需至少三人可战、战力 7'
        : !terms
          ? '两端市场都缺钱'
          : a.cash < bond
            ? '押金不足'
            : ''
  return { trips, source, terms, next, reason, holder: holder?.id }
}

// Estimate crossings from posted buyers and current loads, never next
// orders. A change of buyer, a skirmish or a delay can invalidate the ETA.
function arrivals(w, at) {
  const passing = new Map()
  for (const m of w.actors) {
    if (m.kind !== 'merchant' || !m.freight || !m.cargo[m.freight.good]) continue
    const delay = (m.freight.loadedAt === at ? 1 : 0) + Math.max(m.breakaway ?? 0, m.stall ?? 0)
    for (const [i, id] of route(m.pos, m.freight.to).entries()) {
      if (towns[id]) continue
      if (!passing.has(id)) passing.set(id, [])
      passing.get(id).push(i + 1 + delay)
    }
  }
  return passing
}

// Score visible open shifts by fee per tick including the walk, without
// promising a vacancy or extrapolating future merchant traffic.
export function rankPosts(w, a, at = w.tick + 1) {
  const entries = []
  const passing = arrivals(w, at)
  for (const pos of new Set((w.traffic ?? []).filter((e) => e.trip).map((e) => e.pos))) {
    const steps = distance[a.pos][pos]
    const offer = contractOffer(w, a, pos, at, steps)
    if (!offer || offer.reason) continue
    const score = offer.terms.pay / (steps + 4)
    const incoming = (passing.get(pos) ?? []).filter((t) => steps <= t && t <= steps + 4).length
    entries.push({ pos, offer, steps, score, incoming })
  }
  return entries.sort(
    (x, y) =>
      (a.coverGaps ? y.incoming - x.incoming : 0) ||
      y.score - x.score ||
      x.steps - y.steps ||
      y.offer.trips - x.offer.trips ||
      (x.pos < y.pos ? -1 : 1),
  )
}

// The contract and deposit stay in escrow, including across save/reload.
// Settling a cancelled shift always returns the quoted pay to its source.
export function cancelShift(w, a, note) {
  if (!a.shift) return
  const { source, pay } = a.shift
  w.markets[source].cash += pay + bond
  w.totals[a.kind === 'guard' ? 'guardForfeits' : 'forfeits'] += bond
  a.shift = null
  note(w, a.name + '中断驻守，押金 ' + bond + ' G 归' + towns[source].name + '。', a)
}

function startShift(w, a, offer, note) {
  const { source, terms } = offer
  w.markets[source].cash -= terms.pay
  a.cash -= bond
  a.shift = { pos: a.pos, source, ...terms, through: w.tick + 5, served: 0 }
  note(
    w,
    towns[source].name +
      '委托' +
      a.name +
      '驻守' +
      points[a.pos].name +
      '，预留 ' +
      terms.pay +
      ' G，交押金 ' +
      bond +
      ' G。',
    a,
  )
}

// One contract per road. Re-quote each group after funding earlier roads so
// even two roads backed by one town cannot spend the same money twice.
export function awardShifts(w, goals, waiting, note) {
  const groups = new Map()
  for (const a of w.actors) {
    if (a.shift || waiting.has(a.id) || goals[a.id] !== a.pos || !onDuty(a)) continue
    if (a.kind !== 'player' && a.kind !== 'guard') continue
    if (a.kind === 'guard' && w.guardContracts === false) continue
    if (!(a.mode === 'watch' && a.job.contract) && a.bid?.pos !== a.pos) continue
    const key = roadOf(a.pos)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(a)
  }
  for (const key of [...groups.keys()].sort()) {
    const bids = groups
      .get(key)
      .map((a) => ({ a, offer: contractOffer(w, a, a.pos, w.tick) }))
      .filter((b) => b.offer && !b.offer.reason)
    if (!bids.length) continue
    const top = Math.max(...bids.map((b) => b.offer.terms.pay))
    const equal = bids
      .filter((b) => b.offer.terms.pay === top)
      .sort((x, y) => (x.a.id < y.a.id ? -1 : 1))
    w.lastAwards ??= {}
    const previous = w.lastAwards[key] ?? ''
    const { a, offer } = equal.find((b) => b.a.id > previous) ?? equal[0]
    w.lastAwards[key] = a.id
    if (bids.length > 1) {
      w.totals.contests++
      if (a.kind === 'player') w.totals.wonContests++
      const why = equal.length > 1 ? '同档轮换' : '符合更高档要求'
      note(
        w,
        points[a.pos].name.split(' ·')[0] +
          '有 ' +
          bids.length +
          ' 队争班，' +
          why +
          '，由' +
          a.name +
          '接班。',
        bids.find((b) => b.a.kind === 'player')?.a,
      )
    }
    startShift(w, a, offer, note)
  }
}

// Count only ticks spent at the post from start to finish. A successful
// interception earns the tick even though it just put the watch on cooldown.
export function serveShift(w, a, present, failed, note) {
  const s = a.shift
  if (!s) return
  if (failed || a.pos !== s.pos || a.recovering || a.errand) return cancelShift(w, a, note)
  if (present) {
    a.busy = true
    s.served++
  }
  if (s.served === 4) {
    a.cash += s.pay + bond
    w.totals[a.kind === 'guard' ? 'guardPay' : 'contractPay'] += s.pay
    a.shift = null
    note(
      w,
      towns[s.source].name + '向' + a.name + '结清驻守费 ' + s.pay + ' G，退还押金 ' + bond + ' G。',
      a,
    )
  } else if (w.tick >= s.through) cancelShift(w, a, note)
}

export function staffed(a) {
  return !!a.shift && onDuty(a) && qualifies(a, a.shift)
}
