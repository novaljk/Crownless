import { towns } from './map.js'
import { goods, quote } from './market.js'
import { opening, newDepot } from './depot.js'

const week = 7 * 4
export function reviewTick(d) {
  return Math.ceil((d.reviewedAt + week) / 4) * 4
}
const workingCash = 120
const float = 40

// Count actual consumption and missed demand, never a town's name or its
// assumed specialty. Older history entries only recorded shortages.
function outlook(w, to, good) {
  const local = w.markets[to]
  const peak = quote({ target: local.target, stock: { [good]: 0 } }, good).sell
  let usage = 0
  let missed = 0
  for (const day of (local.history ?? []).slice(-7)) {
    const consumed = day.consumed ?? (day.day === local.last?.day ? local.last?.consumed : null)
    usage += consumed?.[good] ?? 0
    missed += day.shortage?.[good] ?? 0
  }

  let incoming = 0
  for (const carrier of w.actors) {
    if (carrier.freight?.to === to && carrier.freight.good === good) incoming += carrier.cargo[good]
  }
  let cost = Infinity
  for (const [from, m] of Object.entries(w.markets)) {
    if (from === to || m.stock[good] <= m.target[good]) continue
    cost = Math.min(cost, quote(m, good).buy)
  }
  const gap = local.target[good] - local.stock[good] - incoming
  const demand = usage + missed + gap
  return { peak, cost, usage, missed, demand }
}

function chooseGood(w, to) {
  let best
  for (const good of Object.keys(goods)) {
    const { peak, cost, usage, missed, demand } = outlook(w, to, good)
    const bid = peak - 4
    if (!(usage || missed) || demand <= 0 || cost >= bid) continue
    const score = demand + usage + 2 * missed + (bid - cost)
    if (!best || score > best.score) best = { good, bid, floor: peak - 2, score }
  }
  return best
}

// A shop can only draw on its own owner's purse, in person. Opening and
// paying in are separate actions; neither movement nor a paid shift is free.
export function invest(w, a, note) {
  const to = a.pos
  if (
    a.kind !== 'merchant' ||
    a.recovering ||
    !Object.hasOwn(towns, to) ||
    Object.values(a.cargo).some((n) => n > 0)
  )
    return false
  const d = w.rivals?.[a.id]
  if (!d) {
    if (w.investment === false || a.cash < opening + float + workingCash) return false
    const choice = chooseGood(w, to)
    if (!choice) return false
    const { good, bid, floor } = choice
    w.rivals ??= {}
    w.rivals[a.id] = {
      ...newDepot(good),
      owner: a.id,
      to,
      bid,
      floor,
      keep: float,
      openedAt: w.tick,
      reviewedAt: w.tick,
      funded: 0,
    }
    a.cash -= opening
    w.markets[to].cash += opening
    a.busy = true
    note(w, `${a.name}在${towns[to].name}花 ${opening} G 开了${goods[good]}仓。`, a)
    return true
  }

  // Top up only if the shop can no longer buy a single unit. A partial
  // payment still consumes the lifetime budget and a full turn.
  if (d.to !== to || d.owner !== a.id || !d.bid || d.cash >= d.bid || d.cargo[d.good] >= d.capacity) {
    return false
  }
  const amount = Math.min(float - d.cash, 2 * float - d.funded, a.cash - workingCash)
  if (amount <= 0 || d.cash + amount < d.bid) return false
  a.cash -= amount
  d.cash += amount
  d.funded += amount
  a.busy = true
  note(w, `${a.name}给${towns[to].name}${goods[d.good]}仓补入 ${amount} G，留仓 ${d.cash} G。`, a)
  return true
}

// Compare flows since the last review, not all-time sales. A slow shop
// stops taking deliveries before cutting its asking price. No free refill.
export function reviewRivals(w, note) {
  for (const d of Object.values(w.rivals ?? {})) {
    if (w.tick - d.reviewedAt < week) continue
    const bought = d.bought - (d.lastBought ?? 0)
    const sold = d.sold - (d.lastSold ?? 0)
    d.reviewedAt = w.tick
    d.lastBought = d.bought
    d.lastSold = d.sold
    const { peak, cost, usage, missed, demand } = outlook(w, d.to, d.good)
    const stock = d.cargo[d.good]
    const slow = stock > 0 && (!sold || bought > sold)
    const need = demand > stock && usage + missed > 0
    const bid = peak - 4 + Number(!stock && (!bought || sold >= bought))
    const nextBid = need && !slow && stock < d.capacity && cost < bid ? bid : 0
    const nextFloor = peak - (slow || !need ? 3 : 2)
    if (d.bid === nextBid && d.floor === nextFloor) continue
    d.bid = nextBid
    d.floor = nextFloor
    const owner = w.actors.find((a) => a.id === d.owner)
    const terms = d.bid ? `每份出 ${d.bid} G` : '暂停收货'
    note(
      w,
      `${owner?.name ?? '商队'}在${towns[d.to].name}的${goods[d.good]}仓${terms}，最低售价 ${d.floor} G。`,
      owner,
    )
  }
}
