import { fightingLine, afterNight } from './company.js'
import { towns, route } from './map.js'
import { quote, trade } from './market.js'

export const carePolicies = { continue: '照常行动', camp: '就地休整', town: '返镇休养' }
export const careCaps = [0, 10, 14, 18]
const ongoing = ['trade', 'patrol', 'watch', 'contract', 'escort']

function patient(a) {
  let first = null
  for (const u of a.units) {
    if (u.wounded > (first?.wounded ?? 0)) first = u
  }
  return first
}

function automaticIssue(a) {
  if (a.care !== 'town' && a.care !== 'camp') return '未启用休养'
  if (!ongoing.includes(a.mode)) return '仅持续出行时休养'
  if (a.errand || a.shift || a.recovering || a.haul || a.salvage || a.pending || a.freight)
    return '先完成当前事务'
  if (Object.values(a.cargo).some(Boolean)) return '需空载'
  return ''
}

function unavailable(a) {
  if (a.kind !== 'player') return '仅本团可下令'
  if (!fightingLine(a).length) return '全队养伤'
  if (a.stall || a.breakaway) return '战后暂不能治疗'
  return ''
}

export function treatmentQuote(w, a, auto = false) {
  const m = w.markets[a.pos]
  const price = m ? quote(m, 'herb').buy : null
  const u = patient(a)
  let reason = unavailable(a)
  if (!reason && !u) reason = '无人受伤'
  if (!reason && !m) reason = '需抵达聚落'
  if (!reason && auto) {
    reason = automaticIssue(a)
    if (!reason) {
      const healsTonight = w.tick % 4 === 0 && afterNight(u, !a.busy, w.tick / 4) === 0
      if (!a.careMax || !careCaps.includes(a.careMax)) reason = '未启用自动买药'
      else if (healsTonight) reason = '今夜可自行康复'
      else if (price > a.careMax) reason = '超过限价'
      else if (a.cash - price < 6 * a.units.length) reason = '先留足六日薪饷'
    }
  }
  if (!reason && !m.stock.herb) reason = '当地缺草药'
  if (!reason && price > a.cash) reason = '随身资金不足'
  return { price, reason }
}

export function treat(w, a, note, auto = false, limit = Infinity) {
  const { price, reason } = treatmentQuote(w, a, auto)
  if (reason || price > limit) {
    if (!auto) note(w, reason || '草药已涨价，未治疗。', a)
    return false
  }
  // The healer uses the new purchase on site. The company's own herbs,
  // secured cargo and carrying capacity are untouched.
  const order = { cash: a.cash, capacity: 1, cargo: { grain: 0, coal: 0, tools: 0, herb: 0 } }
  if (!trade(w.markets[a.pos], order, 'herb', 'buy')) return false
  const u = patient(a)
  u.wounded = 0
  delete u.hurtDay
  a.cash = order.cash
  a.busy = true
  w.totals.treatments++
  w.totals.herbSpent += price
  note(w, `花 ${price} G 买一份草药，治疗${u.name}用去一刻，已康复。`, a)
  return true
}

function destination(a) {
  if (towns[a.pos] || a.care === 'camp') return null
  let goal = null
  let steps = Infinity
  for (const id of Object.keys(towns)) {
    const length = route(a.pos, id).length
    if (length && length < steps) {
      goal = id
      steps = length
    }
  }
  return goal
}
// Show the route as soon as the player changes orders. Do not promise
// departure before higher priority recovery or paid duty has finished.
export function careOutlook(w, a) {
  if (automaticIssue(a) || !patient(a) || unavailable(a) || a.rebuild || a.packing) return null
  const n = a.units.length
  if ((n < 5 && a.cash < 4 * n) || (a.reserveDuty && (a.reserves?.length || (n >= 5 && a.cash < 3 * n))))
    return null
  const goal = destination(a)
  const steps = goal ? route(a.pos, goal).length : 0
  const firstNight = Math.floor(w.tick / 4) + 1
  let night = firstNight
  for (const u of a.units) {
    let wounded = u.wounded
    for (let d = firstNight; wounded > 0; d++) {
      const resting = d === firstNight ? !a.busy && !steps : d * 4 - 3 > w.tick + steps
      wounded = afterNight({ ...u, wounded }, resting, d)
      night = Math.max(night, d)
    }
  }
  return { goal, steps, night }
}

export function carePlan(w, a, note) {
  if (automaticIssue(a) || !patient(a) || unavailable(a)) return null
  a.tending = true
  w.totals.careTicks++
  if (towns[a.pos]) {
    if (a.careMax) treat(w, a, note, true)
    return { goal: null }
  }
  return { goal: destination(a) }
}
