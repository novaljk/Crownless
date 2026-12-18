import { goods, produceStock } from './market.js'

const kinds = Object.keys(goods)

// Freight is neither guaranteed to arrive nor guaranteed to sell. Show only
// the loaded public portion, never include it in the stock projection.
function incoming(actors, to, good) {
  let count = 0
  for (const { kind, freight, cargo } of actors) {
    if (kind !== 'merchant' || freight?.to !== to || freight.good !== good || !cargo[good]) continue
    const allocated = freight.allocations
      ? Object.values(freight.allocations).reduce((sum, n) => sum + n, 0)
      : freight.depot
        ? 1
        : 0
    count += Math.max(0, cargo[good] - allocated)
  }
  return count
}

export function forecastNeeds(w, at = w.tick + 1) {
  // Day-end trade precedes consumption, so tick 4 can still avert day 1's miss.
  const firstDay = Math.ceil(at / 4)
  const rows = []
  for (const [to, market] of Object.entries(w.markets)) {
    const stock = { ...market.stock }
    const needs = {}
    for (let day = firstDay; day < firstDay + 7; day++) {
      const { shortage } = produceStock(to, stock, market.target, day)
      for (const good of kinds) {
        if (!shortage[good]) continue
        const deadlines = (needs[good] ??= [])
        deadlines.push(day * 4)
      }
    }
    for (const good of kinds) {
      const deadlines = needs[good]
      if (!deadlines) continue
      rows.push({
        to,
        good,
        kind: to === 'iron' && (good === 'grain' || good === 'coal') ? 'forge' : 'resident',
        first: deadlines[0],
        missed: deadlines.length,
        incoming: incoming(w.actors ?? [], to, good),
        deadlines,
      })
    }
  }
  return rows.sort((a, b) => a.first - b.first)
}
