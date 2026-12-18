import { forecastNeeds } from './demand.js'
import { proposal } from './offers.js'

function unavailable(need, reason) {
  return { ...need, deal: null, arrival: null, saved: 0, wages: 0, net: 0, reason }
}

// Called again at the source with a fresh quote for the existing errand.
export function assessNeed(need, deal, at, a) {
  if (need.kind !== 'resident') return unavailable(need, '炉料请单独保供')
  if (Object.values(a.cargo).some((n) => n > 0)) return unavailable(need, '先清空货舱')
  if (!deal) return unavailable(need, '暂无可负担的正价差货源')

  // The first action consumes tick at. Delivery precedes that night's use.
  // Give goods already on the road credit for the earliest misses first.
  const arrival = at + deal.length - 1
  const remaining = need.deadlines.slice(need.incoming)
  const saved = Math.min(deal.count, remaining.filter((t) => t >= arrival).length)
  const wages = Math.ceil(deal.length / 4) * a.units.length
  const net = deal.revenue - deal.cost - wages
  let reason = ''
  if (!remaining.length) reason = '预计在途货已够'
  else if (!saved) reason = '赶不上缺货日'
  else if (net < 0) reason = '差价不够支付路薪'
  return { ...need, deal, arrival, saved, wages, net, reason }
}

export function rankNeeds(w, a, good = 'all', at = w.tick + 1) {
  const busy = a.pending || a.errand || a.freight || a.haul || a.mode === 'supply'
  const loaded = Object.values(a.cargo).some((n) => n > 0)
  return forecastNeeds(w, at)
    .filter((row) => good === 'all' || row.good === good)
    .map((row) => {
      if (row.kind !== 'resident' || loaded) return assessNeed(row, null, at, a)
      if (busy) return unavailable(row, '已有交易或运单')
      // A fresh public job cannot take a warehouse bid or use existing cargo.
      const deal = proposal(w, a, { to: row.to, good: row.good }, at > w.tick)
      return assessNeed(row, deal, at, a)
    })
    .sort(
      (x, y) =>
        Number(!!x.reason) - Number(!!y.reason) ||
        y.saved * (x.deal?.length ?? 1) - x.saved * (y.deal?.length ?? 1) ||
        x.first - y.first ||
        y.net - x.net ||
        x.to.localeCompare(y.to) ||
        x.good.localeCompare(y.good),
    )
}
