export const goods = { grain: '粮食', coal: '木炭', tools: '工具', herb: '草药' }

export const base = { grain: 9, coal: 10, tools: 16, herb: 12 }
const types = Object.keys(goods)
const lot = (grain = 0, coal = 0, tools = 0, herb = 0) => ({ grain, coal, tools, herb })

// 产量为每日上限。居民用量用间隔日表示，0 为不消耗。铁溪的炉料另计。
// 每个聚落的集市税来自本地非贸易行业，和商队交易现金分账。
const towns = {
  //       现货                收购目标             日产                消耗间隔         日税
  gray: [lot(4, 8, 8, 2), lot(8, 5, 6, 5), lot(), lot(1, 3, 3, 3), 12],
  wheat: [lot(14, 3, 2, 4), lot(6, 3, 6, 4), lot(4), lot(0, 5, 4, 8), 6],
  iron: [lot(2, 3, 9, 4), lot(8, 8, 5, 4), lot(), lot(0, 0, 0, 6), 12],
  fort: [lot(3, 5, 3, 3), lot(8, 5, 6, 5), lot(), lot(1, 4, 3, 5), 12],
  elm: [lot(4, 3, 1, 3), lot(5, 3, 7, 3), lot(), lot(3, 6, 2, 8), 9],
  kiln: [lot(3, 14, 3, 3), lot(6, 6, 4, 3), lot(0, 2), lot(3, 0, 5, 9), 7],
  reed: [lot(5, 3, 4, 12), lot(5, 3, 4, 5), lot(0, 0, 0, 1), lot(3, 6, 6, 0), 6],
  pine: [lot(4, 9, 4, 3), lot(5, 4, 4, 3), lot(0, 1), lot(3, 0, 5, 8), 6],
  bell: [lot(10, 3, 4, 2), lot(5, 5, 4, 4), lot(1), lot(0, 3, 5, 5), 7],
}

export function createMarkets() {
  return Object.fromEntries(
    Object.entries(towns).map(([id, [stock, target]]) => [
      id,
      { stock: { ...stock }, target: { ...target }, cash: 120 },
    ]),
  )
}

// 每件重新报价。卖回一件的收入用入仓后的买价扣除两金，堵住跨档倒手。
// 是否有货、尚有需求和钱包余额由 trade 在成交时检查。
export function quote(market, good) {
  const target = market.target[good]
  const price = (n) => base[good] + Math.max(-4, Math.ceil((6 * (target - n)) / target))
  const n = market.stock[good]
  return { buy: price(n), sell: price(n + 1) - 2 }
}

export function trade(market, actor, good, side) {
  if (!Object.hasOwn(goods, good) || (side !== 'buy' && side !== 'sell')) return false
  const { stock, target } = market
  const { cargo, capacity } = actor
  const price = quote(market, good)[side]
  if (side === 'buy') {
    const load = types.reduce((sum, key) => sum + cargo[key], 0)
    if (stock[good] < 1 || load >= capacity || actor.cash < price) return false
  } else if (cargo[good] < 1 || stock[good] >= target[good] || market.cash < price) {
    return false
  }
  const count = side === 'buy' ? 1 : -1
  actor.cash -= count * price
  market.cash += count * price
  cargo[good] += count
  if (side === 'sell' && actor.secured?.good === good) {
    if (!cargo[good]) actor.secured = null
    else actor.secured.count = Math.min(actor.secured.count, cargo[good])
  }
  stock[good] -= count
  return true
}

// Only the supplied stock changes. Forecasts run this same step on scratch stock.
export function produceStock(id, stock, target, day) {
  const [, , output, interval] = towns[id]
  const produced = lot(),
    consumed = lot(),
    shortage = lot()
  let forged = 0
  for (const good of types) {
    const room = Math.max(0, 3 * target[good] - stock[good])
    produced[good] = Math.min(room, output[good])
    stock[good] += produced[good]
    if (interval[good] && day % interval[good] === 0) {
      consumed[good] = Math.min(1, stock[good])
      stock[good] -= consumed[good]
      shortage[good] = 1 - consumed[good]
    }
  }
  // 炉满暂停。缺一种料时另一种留库，补齐后从当天恢复，不补开过去的班次。
  if (id === 'iron' && stock.tools + 2 <= 3 * target.tools) {
    shortage.grain = Number(stock.grain === 0)
    shortage.coal = Number(stock.coal === 0)
    if (!shortage.grain && !shortage.coal) {
      stock.grain--
      stock.coal--
      consumed.grain = consumed.coal = 1
      forged = produced.tools = 2
      stock.tools += forged
    }
  }
  return { produced, consumed, shortage, forged }
}

// 每天收市后调用一次。last 只记日结流量，不把白天已经结清的交易再计一次。
export function produce(markets, day) {
  for (const [id, market] of Object.entries(markets)) {
    const tax = towns[id][4]
    const { produced, consumed, shortage, forged } = produceStock(id, market.stock, market.target, day)
    // 住户和炉主按每件实耗交两金。收市余额超过120金时，上缴超出部分的四分之一。
    const income = tax + 2 * types.reduce((sum, good) => sum + consumed[good], 0)
    const expense = Math.ceil(Math.max(0, market.cash + income - 120) / 4)
    market.cash += income - expense
    market.last = { day, produced, consumed, shortage, income, expense, forged }
    market.history ??= []
    market.history.push({ day, shortage, forged, consumed })
    if (market.history.length > 7) market.history.shift()
  }
}
