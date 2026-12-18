import { towns, points, route } from './map.js'
import { goods, quote } from './market.js'
import { delayEstimate, lookout } from './march.js'
import { available, ownerId } from './depot.js'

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

export function rememberBuyers(w, a, deal) {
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
export function offer(w, a, job, project = true) {
  const extra = delayEstimate(w, a, project)
  const loaded = sum(a.cargo) > 0
  const books = depotBids(w, a, job, loaded)
  // Estimate only what can be seen at the loading town. Recheck upon arrival.
  const danger = !loaded && a.secure === 'risk' ? lookout(w, a, project).lossHazards : []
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
