import { goods } from './market.js'
import { towns } from './map.js'
import { proposal, unload, endErrand } from './freight.js'
import { transferCargo } from './plunder.js'

export const loaded = (a) => Object.values(a.cargo).some((n) => n > 0)
const duties = ['patrol', 'watch', 'contract', 'escort']
export function cargoList(items) {
  return Object.keys(goods)
    .filter((k) => items.includes(k))
    .map((k) => goods[k] + ' × ' + items.filter((g) => g === k).length)
    .join('、')
}

// Losing the last item ends the shipment. Do not silently buy a replacement
// on a one-off order, export from an undelivered town or continue an empty leg.
function abandon(w, a) {
  a.goal = a.leg = null
  if (a.mode === 'supply') {
    a.job = null
    a.mode = 'rest'
  }
  if (a.errand) endErrand(w, a)
}

export function seize(w, victim, enemy) {
  if (w.plunder === false) return ''
  const freight = victim.freight
  const moved = transferCargo(victim, enemy)
  if (!moved.length) return ''
  w.totals.stolen += moved.length
  if (victim.kind === 'merchant') w.totals.merchantStolen += moved.length
  if (victim.kind === 'player') w.totals.playerStolen += moved.length
  if (victim.salvage) {
    for (const good of moved) victim.salvage[good] = Math.min(victim.cargo[good], victim.salvage[good])
    if (!loaded({ cargo: victim.salvage })) victim.haul = victim.salvage = null
  }
  const lost =
    (freight && !victim.freight) ||
    (!loaded(victim) && (victim.errand || ['trade', 'supply'].includes(victim.mode)))
  if (lost) abandon(w, victim)
  enemy.sorting = 3
  enemy.intent = enemy.ambush = null
  return ' ' + enemy.name + '劫走' + cargoList(moved) + '，停三刻分货。' + (lost ? '本趟运送中断。' : '')
}

export function reclaim(w, winner, enemy) {
  if (w.plunder === false) return ''
  const moved = transferCargo(enemy, winner, enemy.capacity)
  if (!moved.length) return ''
  w.totals.recovered += moved.length
  if (winner.kind === 'player') w.totals.playerRecovered += moved.length
  if (!loaded(enemy)) {
    enemy.sorting = 0
    enemy.haul = null
  }
  // Only mark recovered goods for disposal. Never sell a player's personal
  // cargo just because a patrol captured a second item of the same type.
  if (!winner.errand && duties.includes(winner.mode)) {
    winner.salvage ??= Object.fromEntries(Object.keys(goods).map((g) => [g, 0]))
    for (const g of moved) winner.salvage[g]++
  }
  return ' ' + winner.name + '夺回' + cargoList(moved) + '。'
}

export function spoilsOffer(w, a) {
  const cargo = a.kind === 'raider' && a.mode === 'raid' ? a.cargo : a.salvage
  if (!cargo || !loaded({ cargo })) return null
  return proposal(w, { ...a, freight: null, cargo }, null, false)
}

// No new purchases. Only an actual acceptance at the market yields coin.
export function sellSpoils(w, a, note) {
  const fencing = a.kind === 'raider' && a.mode === 'raid'
  if (a.stayLoaded && a.mode === 'escort' && a.salvage) {
    const cart = w.actors.find((x) => x.id === a.job?.id)
    if (cart && loaded(cart)) return null
  }
  const deal = spoilsOffer(w, a)
  if (!deal?.loaded) return null
  const { to, good, count } = deal
  if (a.pos !== to) {
    a.haul = { to, good, count }
    return { goal: to }
  }
  const before = a.cash
  const { moved } = unload(w, a, deal)
  if (!moved) return null
  a.busy = true
  a.unloadedAt = w.tick
  const income = a.cash - before
  w.totals.sold += moved
  if (fencing) {
    w.totals.fenced += moved
    w.totals.fenceIncome += income
  } else {
    a.salvage[good] -= moved
    if (!loaded({ cargo: a.salvage })) a.salvage = null
    if (a.kind === 'player') {
      w.totals.playerSales += moved
      w.totals.spoilsIncome = (w.totals.spoilsIncome ?? 0) + income
    }
  }
  note(
    w,
    a.name +
      '在' +
      towns[to].name +
      (fencing ? '销赃' : '售出缴获的') +
      goods[good] +
      ' × ' +
      moved +
      '，收到 ' +
      income +
      ' G。',
    a,
  )
  return { goal: null }
}
