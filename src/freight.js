import { towns } from './map.js'
import { goods, quote, trade } from './market.js'
import { acceptShipment } from './depot.js'
import { offer, proposal, rememberBuyers } from './offers.js'
import { rankNeeds, assessNeed } from './dispatch.js'
import { forecastNeeds } from './demand.js'
export { distance, proposal, requests } from './offers.js'

const locations = Object.keys(towns)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
export const returnDays = [1, 3, 7]
export function configureSupply(w, a, { to, good, limit, backhaul = false, policy, gap = 1 }) {
  if (policy === 'needs') {
    if (
      (good !== 'all' && (typeof good !== 'string' || !Object.hasOwn(goods, good))) ||
      backhaul !== false ||
      !returnDays.includes(gap)
    )
      return false
    a.reserve = { policy, good, gap }
    return true
  }
  if (policy !== undefined) return false
  if (limit === null) {
    a.reserve = null
    return true
  }
  if (
    !Object.hasOwn(towns, to) ||
    !Object.hasOwn(goods, good) ||
    !Number.isInteger(limit) ||
    limit < 0 ||
    limit >= w.markets[to].target[good]
  )
    return false
  a.reserve = { to, good, limit, backhaul: backhaul === true }
  return true
}

export function supplyBlock(w, a, at = w.tick + 1, manual = false) {
  if (a.errand) return '本趟已出发，新条件下趟生效'
  if (a.shift) return '先履行守路委托'
  if (a.pending) return '先执行本次指令'
  if (a.breakaway) return '先脱离追兵'
  if (a.rebuild) return '先完成补员'
  if (a.tending) return '先完成休养'
  if (
    !(manual && a.mode === 'rest') &&
    !['trade', 'patrol', 'watch', 'contract', 'escort', 'work'].includes(a.mode)
  )
    return '选好持续命令后才会出发'
  if (a.stall) return '先完成战后整货'
  if (!a.units.some((u) => !u.wounded)) return '无人可出勤'
  if (sum(a.cargo)) return '先清空现有货舱'
  const wage = a.units.length
  if (a.reserveDuty && wage >= 5 && a.cash < wage * 3) return '先回城调动后备'
  if (a.mode !== 'work' && wage < 5 && a.cash < wage * (a.recovering ? 6 : 4)) return '先补足薪饷'
  if (!towns[a.pos]) return '到下一座聚落时再查'
  if (!manual && at < a.reserveAfter) return `距下次自动保供还有 ${a.reserveAfter - at} 刻`
  return ''
}

function beginAid(w, a, row, note, gap = 1) {
  const { to, good, deal, saved } = row
  a.errand = { policy: 'needs', to, good, from: deal.from, phase: 'deliver', started: w.tick, gap }
  a.goal = null
  a.leg = null
  delete a.quarry
  delete a.relief
  note(
    w,
    `${towns[to].name}七夜内预计缺${goods[good]} ${row.missed} 份，去${towns[deal.from].name}取货，预计能补 ${saved} 份。`,
    a,
  )
}

// A manual diversion may start from rest. The primary order and any
// standing supply policy stay intact until the player replaces them.
export function sendAid(w, a, { to, good, from }, note) {
  if (supplyBlock(w, a, w.tick + 1, true)) return false
  const row = rankNeeds(w, a, good).find(
    (r) => !r.reason && r.to === to && r.good === good && r.deal.from === from,
  )
  if (!row) return false
  beginAid(w, a, row, note, a.reserve?.gap)
  return true
}

function stillNeeded(w, a, job, deal) {
  const need = forecastNeeds(w, w.tick).find((r) => r.to === job.to && r.good === job.good)
  return need && !assessNeed(need, deal, w.tick, a).reason
}
// The panel asks about the next turn. The planner calls the same check
// inside the current turn, after higher-priority bids have been resolved.
export function supplyCheck(w, a, rule = a.reserve, at = w.tick + 1) {
  if (!rule) return { reason: '未设置' }
  const reason = supplyBlock(w, a, at)
  if (reason) return { reason }
  if (rule.policy === 'needs') {
    const rows = rankNeeds(w, a, rule.good, at)
    const row = rows.find((r) => !r.reason)
    if (row) return { deal: row.deal, row }
    return { reason: rows.find((r) => r.kind === 'resident')?.reason ?? '未来七夜没有对应的居民缺口' }
  }
  const { to, good, limit } = rule
  if (w.markets[to].stock[good] > limit) return { reason: '库存高于下限' }
  if (w.markets[to].cash < quote(w.markets[to], good).sell) return { reason: '买家付不起一份货款' }
  if (!locations.some((id) => w.markets[id].stock[good] > w.markets[id].target[good]))
    return { reason: '各地都没有余货' }
  const deal = offer(w, a, rule, at > w.tick)
  if (deal) return { deal }
  const affordable = offer(w, { ...a, cash: Infinity }, rule, at > w.tick)
  return { reason: affordable ? '买货后不够支付路上薪饷' : '当前没有正价差' }
}

export function considerSupply(w, a, note) {
  if (!a.reserve) return
  const { deal, row } = supplyCheck(w, a, a.reserve, w.tick)
  if (!deal) return
  if (row) return beginAid(w, a, row, note, a.reserve.gap)
  const { to, good } = a.reserve
  a.errand = { ...a.reserve, from: deal.from, phase: 'deliver' }
  note(
    w,
    `${towns[to].name}只剩 ${w.markets[to].stock[good]} 份${goods[good]}，转去${towns[deal.from].name}取货。`,
    a,
  )
}

// Keep the interval chosen at departure, including after the last crate is stolen.
export function endErrand(w, a) {
  a.reserveAfter = Math.max(a.reserveAfter ?? 0, w.tick + 4 * (a.errand.gap ?? 1) + 1)
  a.errand = null
}

function finish(w, a, note) {
  if (a.mode === 'supply') {
    a.mode = 'rest'
    a.job = null
  }
  if (a.errand) {
    if (sum(a.cargo)) {
      a.errand.phase = 'resell'
      note(w, '买家没收完，先给余货另找销路。', a)
    } else {
      endErrand(w, a)
      note(w, '保供行程结束，下一刻恢复原命令。', a)
    }
  }
}

export function unload(w, a, deal) {
  const { to: target, good, count } = deal
  if (!deal.loaded || target !== a.pos) return { moved: 0, delivered: 0 }
  let moved = 0
  // The quote above already split this delivery at current marginal prices.
  // A fixed warehouse bid does not change the market's price schedule.
  const warehouseUnits = deal.depotCount ?? 0
  while (moved < count - warehouseUnits && trade(w.markets[target], a, good, 'sell')) moved++
  let delivered = 0
  if (warehouseUnits)
    for (const [id, n] of Object.entries(deal.allocations)) {
      const d = id === 'us' ? w.depots[target] : w.rivals[id]
      for (let i = 0; i < n && acceptShipment(d, a, good); i++) {
        delivered++
        moved++
        d.lastReceipt = w.tick
      }
    }

  return { moved, delivered }
}

export function marketTurn(w, a, note, work) {
  if (a.goal && a.goal !== a.pos && !towns[a.pos]) return a.goal
  const job = a.mode === 'supply' ? a.job : a.errand?.phase === 'deliver' ? a.errand : null
  // Check price and physical stock again after travel. Never book a predicted receipt.
  let deal = proposal(w, a, job, false)
  if (job && a.errand && !sum(a.cargo)) {
    if (job.policy === 'needs') {
      if (deal && job.started !== w.tick && !stillNeeded(w, a, job, deal)) deal = null
    } else if (w.markets[job.to].stock[job.good] > job.limit) deal = null
  }
  if (!deal) {
    if (a.errand?.phase === 'export') {
      finish(w, a, note)
      return null
    }
    if (job) {
      note(w, `${towns[job.to].name}的${goods[job.good]}补货条件已变化，未成交。`, a)
      finish(w, a, note)
      return null
    }
    return work(w, a)
  }
  const { from, to, good, count, loaded } = deal
  if (loaded && a.freight?.good === good) {
    if (a.freight.to !== to) note(w, `${a.name}原买家不能收货，改送${towns[to].name}。`, a)
    rememberBuyers(w, a, deal)
  }
  const target = loaded ? to : from
  if (a.pos !== target) return target
  const start = a.cash
  let moved = 0
  let delivered = 0
  if (loaded) {
    const sale = unload(w, a, deal)
    moved = sale.moved
    delivered = sale.delivered
  } else {
    while (moved < count && trade(w.markets[target], a, good, 'buy')) moved++
  }
  a.busy = true
  if (loaded) {
    w.totals.sold += moved
    if (a.id === 'us') w.totals.playerSales += moved
    if (a.kind === 'merchant') w.totals.merchantSales += moved
    if (a.errand?.phase === 'deliver') w.totals.supplied += moved
    if (a.freight?.good === good && !a.cargo[good]) a.freight = null
  } else {
    a.freight = { from, to, good, loadedAt: w.tick }
    if (moved) a.freight.unitCost = Math.floor(deal.cost / moved)
    rememberBuyers(w, a, deal)
    if (deal.packing && moved) a.packing = moved
    if (a.errand?.phase === 'export') a.errand.phase = 'return'
  }
  note(
    w,
    `${a.name}在${towns[target].name}${loaded ? '交付' : '购入'}${moved}份${goods[good]}${delivered ? '（入仓 ' + delivered + ' 件）' : ''}，${loaded ? '+' : '−'}${Math.abs(a.cash - start)} G${loaded ? '' : '，送往' + towns[to].name + (deal.depot ? '仓库' : '')}。`,
    a,
  )
  if (loaded) {
    if (a.errand?.phase === 'deliver' && a.errand.backhaul && !sum(a.cargo)) {
      a.errand.phase = 'export'
      note(w, '已交货，下刻查看当地余货。', a)
    } else finish(w, a, note)
  }
  return null
}
