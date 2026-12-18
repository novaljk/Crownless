import { towns } from './map.js'
import { goods, quote, trade } from './market.js'

export const opening = 24
const load = (a) => Object.values(a.cargo).reduce((n, amount) => n + amount, 0)
const room = (a) => a.capacity - load(a)
const funding = (a) => Math.min(40, a.cash - 4 * a.units.length)
const validPrice = (n) => Number.isInteger(n) && n >= 0 && n <= 24
const validGood = (g) => typeof g === 'string' && Object.hasOwn(goods, g)

// A command may wait in the player's queue. Recheck the same constraints
// at execution, using actual stock, current wages and free cargo space.
export function depotIssue(w, a, cmd) {
  if (a?.kind !== 'player' || cmd?.type !== 'depot') return '无效的货仓命令。'
  const { to, action, good, bid, floor } = cmd
  if (typeof to !== 'string' || !Object.hasOwn(towns, to) || !w.markets[to]) return '请选择聚落。'
  if (action !== 'policy' && a.pos !== to) return '战团须亲自到达当地货仓。'
  const d = w.depots?.[to]
  if (action === 'open') {
    if (d) return '此地已有货仓。'
    if (!validGood(good)) return '请选择一种货物。'
    return a.cash < opening ? `开仓需 ${opening} G。` : ''
  }
  if (!d) return '此地尚未开仓。'
  switch (action) {
    case 'policy':
      if (cmd.keep !== undefined && ![0, 20, 40, 80].includes(cmd.keep)) return '请选择有效的留仓金额。'
      if (good !== undefined && !validGood(good)) return '请选择一种货物。'
      if (good !== undefined && good !== d.good && load(d)) return '先清空存货才能更换货种。'
      if ((bid !== undefined && !validPrice(bid)) || (floor !== undefined && !validPrice(floor))) {
        return '收购价和最低售价须为 0 至 24 的整数。'
      }
      return ''
    case 'fund':
      return funding(a) > 0 ? '' : '留足四日军饷后没有余款。'
    case 'draw':
      return d.cash > 0 ? '' : '仓中没有现钱。'
    case 'store':
    case 'take': {
      if (good !== undefined && good !== d.good) return '货种已变，请重新选货。'
      const store = action === 'store'
      const stock = (store ? a : d).cargo[d.good]
      if (!(stock > 0)) return store ? '战团没有这种货。' : '仓中没有存货。'
      if (room(store ? d : a) <= 0) return store ? '货仓已满。' : '战团没有空余载位。'
      return ''
    }
    default:
      return '未知的货仓操作。'
  }
}

function moveGoods(from, to, good, count) {
  from.cargo[good] -= count
  to.cargo[good] += count
  if (from.secured?.good === good) {
    if (from.cargo[good] === 0) from.secured = null
    else from.secured.count = Math.min(from.secured.count, from.cargo[good])
  }
}

export function newDepot(good) {
  return {
    good,
    cargo: { grain: 0, coal: 0, tools: 0, herb: 0 },
    cash: 0,
    capacity: 8,
    bid: 0,
    floor: 0,
    keep: 0,
    collected: 0,
    bought: 0,
    spent: 0,
    sold: 0,
    earned: 0,
    fromPlayer: 0,
    paidPlayer: 0,
  }
}

export function executeDepot(w, a, cmd) {
  const issue = depotIssue(w, a, cmd)
  if (issue) return issue
  const { to, action, good, bid, floor } = cmd
  const town = towns[to].name
  if (action === 'open') {
    a.cash -= opening
    w.markets[to].cash += opening
    w.depots ??= {}
    w.depots[to] = newDepot(good)
    return `在${town}开设${goods[good]}仓，支付 ${opening} G。`
  }
  const d = w.depots[to]
  if (action === 'policy') {
    if (good !== undefined && d.good !== good) {
      d.good = good
      d.bid = d.floor = 0
    }
    d.bid = bid ?? d.bid
    d.floor = floor ?? d.floor
    d.keep = cmd.keep ?? d.keep ?? 0
    const buy = d.bid ? `${d.bid} G 收货` : '停收'
    const sell = d.floor ? `最低 ${d.floor} G 出售` : '停售'
    return `${town}${goods[d.good]}仓，${buy}，${sell}。${d.keep ? '同城过夜时留仓 ' + d.keep + ' G，余款归队。' : '不自动取款。'}`
  }
  if (action === 'fund' || action === 'draw') {
    const amount = action === 'fund' ? funding(a) : -d.cash
    a.cash -= amount
    d.cash += amount
    return `${town}货仓${amount > 0 ? '存入' : '取出'} ${Math.abs(amount)} G。`
  }
  const [from, dest] = action === 'store' ? [a, d] : [d, a]
  const count = Math.min(from.cargo[d.good], room(dest))
  moveGoods(from, dest, d.good, count)
  return `${town}货仓${action === 'store' ? '存入' : '取出'}${goods[d.good]} × ${count}。`
}

// Called by the freight planner after arrival. It owns the merchant's route.
export function acceptShipment(d, a, good) {
  if (!d || !['merchant', 'player'].includes(a?.kind) || !validGood(good) || good !== d.good)
    return false
  if ((d.owner ?? 'us') === a.id || (d.to && d.to !== a.pos)) return false
  if (!validPrice(d.bid) || !d.bid || d.cash < d.bid || room(d) < 1 || !(a.cargo[good] >= 1)) {
    return false
  }
  moveGoods(a, d, good, 1)
  d.cash -= d.bid
  a.cash += d.bid
  d.bought++
  d.spent += d.bid
  if (a.kind === 'player') {
    d.fromPlayer = (d.fromPlayer ?? 0) + 1
    d.paidPlayer = (d.paidPlayer ?? 0) + d.bid
  }
  return true
}

function depotsAt(w, to) {
  const player = w.depots?.[to]
  const out = player ? [player] : []
  for (const d of Object.values(w.rivals ?? {})) if (d.to === to) out.push(d)
  return out
}

function ownerId(d) {
  return d.owner ?? 'us'
}
function available(d) {
  return d?.bid > 0 ? Math.min(room(d), Math.floor(d.cash / d.bid)) : 0
}

// Manual sales bind a real warehouse, a minimum price and a maximum lot.
// If another seller arrives first, the remainder stays on the wagon.
function validDelivery(w, a, cmd) {
  const d = w.rivals?.[cmd.id]
  return !!(
    d &&
    d.owner === cmd.id &&
    d.owner !== a.id &&
    d.to === a.pos &&
    cmd.to === a.pos &&
    d.good === cmd.good &&
    a.cargo[d.good] > 0 &&
    available(d) &&
    validPrice(cmd.bid) &&
    cmd.bid > 0 &&
    d.bid >= cmd.bid &&
    Number.isSafeInteger(cmd.count) &&
    cmd.count > 0
  )
}

function settleDepots(w, note) {
  const byId = (id) => w.actors.find((a) => a.id === id)
  const sites = new Set([
    ...Object.keys(w.depots ?? {}),
    ...Object.values(w.rivals ?? {}).map((d) => d.to),
  ])
  for (const to of sites) {
    const market = w.markets[to]
    const sellers = depotsAt(w, to)
    // Lower floors go first. Among equal offers the longest waiting seller
    // goes first. Never give the earlier-created shop a permanent advantage.
    sellers.sort(
      (x, y) =>
        x.floor - y.floor ||
        (x.lastSale ?? -1) - (y.lastSale ?? -1) ||
        ownerId(x).localeCompare(ownerId(y), 'en'),
    )
    for (const d of sellers) {
      if (!d.floor || !d.cargo[d.good]) continue
      const before = d.cash
      let sold = 0
      while (
        d.cargo[d.good] > 0 &&
        quote(market, d.good).sell >= d.floor &&
        trade(market, d, d.good, 'sell')
      )
        sold++
      if (!sold) continue
      const earned = d.cash - before
      d.lastSale = w.tick ?? 0
      d.sold += sold
      d.earned += earned
      const owner = byId(ownerId(d))
      note(
        w,
        `${towns[to].name}${d.owner ? (owner?.name ?? '同行') : ''}货仓卖出${goods[d.good]} × ${sold}，仓中进账 ${earned} G。`,
        owner,
      )
    }
    for (const d of sellers) {
      if (!d.keep || d.cash <= d.keep) continue
      const owner = byId(ownerId(d))
      if (owner?.pos !== to) continue
      const amount = d.cash - d.keep
      d.cash -= amount
      owner.cash += amount
      d.collected = (d.collected ?? 0) + amount
      note(w, `${owner.name}在${towns[to].name}过夜，从货仓取回 ${amount} G，留仓 ${d.keep} G。`, owner)
    }
  }
}
export { depotsAt, ownerId, available, validDelivery, settleDepots }
