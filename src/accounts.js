import { bond } from './contracts.js'

// Use closing balances, with one extra opening sample. A deposit is still
// the company's money until forfeited. Goods have no guaranteed sale value.
export function closeAccounts(w, a) {
  if (!a) return
  const history = (w.accounts ??= [])
  history.push({
    cash: a.cash + (a.shift ? bond : 0) + Object.values(w.depots ?? {}).reduce((n, d) => n + d.cash, 0),
    wages: a.lastPaid ?? 0,
    unpaid: a.shortfall ?? 0,
    watch: w.totals.contractPay ?? 0,
    lost: w.totals.forfeits ?? 0,
    fees: w.totals.fees ?? 0,
  })
  if (history.length > 8) history.shift()
}

export function recentAccounts(w) {
  const history = w.accounts
  if (!history || history.length < 2) return null
  const change = (key) => history.at(-1)[key] - history[0][key]
  const paid = history.slice(1).reduce((sum, d) => sum + d.wages, 0)
  const unpaid = history.slice(1).reduce((sum, d) => sum + d.unpaid, 0)
  return {
    days: history.length - 1,
    cash: change('cash'),
    paid,
    unpaid,
    watch: change('watch'),
    lost: change('lost'),
    fees: change('fees'),
  }
}
