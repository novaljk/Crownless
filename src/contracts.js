import { points, towns, roads } from './map.js'
import { stats } from './company.js'
import { onDuty } from './traffic.js'

const endpoints = new Map()
for (const [from, to, length] of roads)
  for (let i = 1; i < length; i++) endpoints.set(`${from}-${to}-${i}`, [from, to])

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
export function contractOffer(w, a, pos) {
  const pair = endpoints.get(pos)
  if (!pair) return null
  const trips = new Set((w.traffic ?? []).filter((e) => e.pos === pos && e.trip).map((e) => e.trip)).size
  const [left, right] = pair
  const source = w.markets[left].cash >= w.markets[right].cash ? left : right
  const budget = w.markets[source].cash - 40
  const available = tiers.filter((t) => t.trips <= trips)
  const terms = available.find((t) => qualifies(a, t) && t.pay <= budget)
  const next = available.findLast((t) => !qualifies(a, t))
  const reason = !trips
    ? '近七日没有商队运货'
    : !available.some((t) => qualifies(a, t))
      ? '需至少三人可战、战力 7'
      : !terms
        ? '两端市场都缺钱'
        : a.cash < bond
          ? '押金不足'
          : ''
  return { trips, source, terms, next, reason }
}

// The contract and deposit stay in escrow, including across save/reload.
// Settling a cancelled shift always returns the quoted pay to its source.
export function cancelShift(w, a, note) {
  if (!a.shift) return
  const { source, pay } = a.shift
  w.markets[source].cash += pay + bond
  w.totals.forfeits += bond
  a.shift = null
  note(w, '守约中断，押金 ' + bond + ' G 归' + towns[source].name + '。', a)
}

export function startShift(w, a, note) {
  if (!onDuty(a) || a.mode !== 'watch' || !a.job.contract || a.shift) return
  const offer = contractOffer(w, a, a.pos)
  if (!offer || offer.reason) return
  const { source, terms } = offer
  w.markets[source].cash -= terms.pay
  a.cash -= bond
  a.shift = { pos: a.pos, source, ...terms, through: w.tick + 5, served: 0 }
  note(
    w,
    towns[source].name +
      '托付' +
      points[a.pos].name +
      '，预留 ' +
      terms.pay +
      ' G，交押金 ' +
      bond +
      ' G。',
    a,
  )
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
    w.totals.contractPay += s.pay
    a.shift = null
    note(w, towns[s.source].name + '结清驻守费 ' + s.pay + ' G，退还押金 ' + bond + ' G。', a)
  } else if (w.tick >= s.through) cancelShift(w, a, note)
}

export function staffed(a) {
  return !!a.shift && onDuty(a) && qualifies(a, a.shift)
}
