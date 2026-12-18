import { towns, points, route } from './map.js'
import { goods, quote, trade } from './market.js'
import { delayEstimate, lookout } from './march.js'
import { previewBattle } from './company.js'
import { hazardsFor } from './routing.js'
import { acceptShipment, available, ownerId } from './depot.js'

const locations = Object.keys(towns)
const kinds = Object.keys(goods)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
export const distance = Object.fromEntries(
  Object.keys(points).map((p) => [
    p,
    Object.fromEntries(Object.keys(points).map((q) => [q, route(p, q).length])),
  ]),
)
// A notice describes current demand. No seller can reserve the same funds twice.
export function requests(w) {
  const out = []
  for (const to of locations) {
    const m = w.markets[to]
    for (const good of kinds) {
      const gap = m.target[good] - m.stock[good]
      const price = quote(m, good).sell
      if (gap > 0 && m.cash >= price) out.push({ to, good, gap, price, urgency: gap / m.target[good] })
    }
  }
  return out.sort((a, b) => b.urgency - a.urgency || b.gap - a.gap)
}

function depotBids(w, a, job, loaded) {
  if (!w.rivals && !w.depots) return null
  if (a.kind !== 'merchant' && a.kind !== 'player') return null
  // Public resupply jobs must reach the market. Only discretionary shipments
  // compete for warehouse bids. A standing order cannot pay its own owner.
  if (a.errand || (job && job !== a.freight && !job.privateSale)) return null
  const table = {}
  const add = (to, d) => {
    const q = available(d)
    if (!q || ownerId(d) === a.id) return
    if (loaded && a.freight?.good === d.good && d.bid <= (a.freight.unitCost ?? 0)) return
    const book = (table[to] ??= {})
    const slots = (book[d.good] ??= [])
    for (let i = 0; i < q; i++) slots.push(d)
  }
  if (a.kind === 'merchant') for (const [to, d] of Object.entries(w.depots ?? {})) add(to, d)
  for (const d of Object.values(w.rivals ?? {})) add(d.to, d)
  for (const book of Object.values(table))
    for (const slots of Object.values(book)) {
      slots.sort(
        (x, y) =>
          y.bid - x.bid ||
          (x.lastReceipt ?? -1) - (y.lastReceipt ?? -1) ||
          (ownerId(x) < ownerId(y) ? -1 : ownerId(x) > ownerId(y) ? 1 : 0),
      )
    }
  return table
}

function orderReduced(w, f) {
  if (!f.depot) return false
  const orders = f.allocations ?? { us: 1 }
  return Object.entries(orders).some(([id, n]) => {
    const d = id === 'us' ? w.depots?.[f.to] : w.rivals?.[id]
    return (
      !d ||
      (d.to && d.to !== f.to) ||
      d.good !== f.good ||
      d.bid < (f.bids?.[id] ?? f.bid) ||
      available(d) < n
    )
  })
}

function rememberBuyers(w, a, deal) {
  const f = a.freight
  if (f.to !== deal.to) f.to = deal.to
  if (!deal.depot) {
    delete f.depot
    delete f.bid
    delete f.allocations
    delete f.bids
    return
  }
  f.depot = true
  f.allocations = deal.allocations
  f.bids = {}
  for (const id of Object.keys(f.allocations))
    f.bids[id] = (id === 'us' ? w.depots[f.to] : w.rivals[id]).bid
  f.bid = Object.values(f.bids)[0]
}

// Quote marginal units on scratch stock. No income until an actual buyer accepts.
function offer(w, a, job, project = true) {
  const extra = delayEstimate(w, a, project)
  const loaded = sum(a.cargo) > 0
  const books = depotBids(w, a, job, loaded)
  // Estimate only what can be seen at the loading town. Recheck upon arrival.
  const threats =
    !loaded && a.secure === 'risk'
      ? lookout(w, a, project).enemies.filter((b) => previewBattle(a, b, a.stance).outcome === 'loss')
      : []
  const danger = threats.length ? hazardsFor({ actors: threats }, { ...a, cooldown: 0 }) : []
  let best = null
  for (const good of job?.good ? [job.good] : kinds) {
    if (loaded && !a.cargo[good]) continue
    for (const from of loaded ? [a.pos] : job?.from ? [job.from] : locations) {
      const seller = w.markets[from]
      if (!loaded && seller.stock[good] <= seller.target[good]) continue
      const available = loaded
        ? a.cargo[good]
        : Math.min(a.capacity, seller.stock[good] - seller.target[good])
      for (const to of job?.to ? [job.to] : locations) {
        if (!loaded && to === from) continue
        const buyer = w.markets[to]
        const slots = books?.[to]?.[good]
        const volume = slots?.length ?? 0
        const gap = Math.max(0, buyer.target[good] - buyer.stock[good])
        const n = Math.min(gap + volume, available)
        if (n <= 0) continue
        const allowance = extra(a.pos === from ? to : from)
        const unsafe =
          !loaded &&
          a.secure === 'risk' &&
          a.pos === from &&
          route(from, to).some(
            (p) => danger.includes(p) || w.tick + Number(project) - w.raids?.[p]?.tick <= 28,
          )
        const packing = !loaded && (a.secure === true || unsafe) ? 1 : 0
        const length =
          distance[a.pos][from] + distance[from][to] + (loaded ? 1 : 2) + allowance + packing
        let depotCount = 0,
          privateRevenue = 0,
          cost = 0,
          revenue = 0
        for (let i = 0; i < n; i++) {
          const ask = loaded
            ? 0
            : quote({ target: seller.target, stock: { [good]: seller.stock[good] - i } }, good).buy
          // All buyers are in the same town. The public bid falls after
          // each unit. Ties go to the market, and neither buyer may overdraw.
          const publicCount = i - depotCount
          const publicBid =
            publicCount < gap
              ? quote({ target: buyer.target, stock: { [good]: buyer.stock[good] + publicCount } }, good)
                  .sell
              : 0
          const publicSpent = revenue - privateRevenue
          const local = publicSpent + publicBid <= buyer.cash ? publicBid : 0
          const useDepot = depotCount < volume && slots[depotCount].bid > local
          const bid = useDepot ? slots[depotCount].bid : local
          if (bid <= ask || (!loaded && cost + ask + Math.ceil(length / 4) * a.units.length > a.cash))
            break
          if (useDepot) {
            depotCount++
            privateRevenue += bid
          }
          cost += ask
          revenue += bid
          const score = (revenue - cost) / length
          if (!best || score > best.score) {
            const allocations = {}
            for (let j = 0; j < depotCount; j++) {
              const id = ownerId(slots[j])
              allocations[id] = (allocations[id] ?? 0) + 1
            }
            best = {
              from,
              to,
              good,
              count: i + 1,
              score,
              cost,
              revenue,
              loaded,
              length,
              allowance,
              packing,
              ...(depotCount ? { depot: true, depotCount, allocations } : {}),
            }
          }
        }
      }
    }
  }
  return best
}

export function proposal(w, a, job = null, project = true) {
  if (job) return offer(w, a, job, project)
  if (a.errand?.phase === 'deliver') return offer(w, a, a.errand, project)
  if (a.errand?.phase === 'export') return offer(w, a, { from: a.pos }, project)
  // A spot quote at a passing town must not silently change the buyer.
  if (a.freight && a.cargo[a.freight.good]) {
    // A cut to the advertised bid releases the merchant to compare all
    // buyers. A player cannot lure a full caravan and force a 1 G sale.
    const cut = orderReduced(w, a.freight)
    const promised = !cut && offer(w, a, a.freight, project)
    if (promised) return promised
  }
  return offer(w, a, null, project)
}

export function configureSupply(w, a, { to, good, limit, backhaul = false }) {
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

// The panel asks about the next turn. The planner calls the same check
// inside the current turn, after higher-priority bids have been resolved.
export function supplyCheck(w, a, rule = a.reserve, at = w.tick + 1) {
  if (!rule) return { reason: '未设置' }
  if (a.errand) return { reason: '本趟已出发，新条件下趟生效' }
  if (!['trade', 'patrol', 'watch', 'contract', 'escort', 'work'].includes(a.mode))
    return { reason: '选好持续命令后才会出发' }
  if (a.stall) return { reason: '先完成战后整货' }
  if (!a.units.some((u) => !u.wounded)) return { reason: '无人可出勤' }
  if (sum(a.cargo)) return { reason: '先清空现有货舱' }
  const wage = a.units.length
  if (a.reserveDuty && wage >= 5 && a.cash < wage * 3) return { reason: '先回城调动后备' }
  if (a.mode !== 'work' && wage < 5 && a.cash < wage * (a.recovering ? 6 : 4))
    return { reason: '先补足薪饷' }
  if (!towns[a.pos]) return { reason: '到下一座聚落时再查' }
  if (at < a.reserveAfter) return { reason: `原命令还要执行 ${a.reserveAfter - at} 刻` }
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
  const { deal } = supplyCheck(w, a, a.reserve, w.tick)
  if (!deal) return
  const { to, good } = a.reserve
  a.errand = { ...a.reserve, from: deal.from, phase: 'deliver' }
  note(
    w,
    `${towns[to].name}只剩 ${w.markets[to].stock[good]} 份${goods[good]}，转去${towns[deal.from].name}取货。`,
    a,
  )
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
      a.errand = null
      a.reserveAfter = w.tick + 5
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
  if (job && a.errand && !sum(a.cargo) && w.markets[job.to].stock[job.good] > job.limit) deal = null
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
