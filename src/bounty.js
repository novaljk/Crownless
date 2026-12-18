import { roadOf } from './contracts.js'
import { towns } from './map.js'

const amount = 18
export const bountyDuration = 28

// Only the sole victim is excluded. Old orders have no recorded victim.
export function rewardFor(order, a) {
  if (!order || (order.victim === a.id && !order.second)) return 0
  return order.amount
}

export function reportDefeat(w, a, b, pos) {
  const order = w.bounties[b.id]
  if (order) {
    if (!order.victim || order.second || order.victim === a.id) return ''
    order.second = a.id
    w.totals.bountyShared++
    return ` 又有一队受害，原赏金 ${order.amount} G 已向所有队伍开放。`
  }

  const road = roadOf(pos)
  if (!road) return ''
  const [left, right] = road.split('-')
  const source = w.markets[left].cash >= w.markets[right].cash ? left : right
  if (w.markets[source].cash - amount < 40) return ' 两端市场余款不足，未挂赏。'
  w.markets[source].cash -= amount
  w.totals.bountyFunded += amount
  w.bounties[b.id] = {
    victim: a.id,
    second: null,
    source,
    amount,
    issuedAt: w.tick,
    through: w.tick + bountyDuration,
    pos,
  }
  return ` ${towns[source].name}悬赏 ${amount} G，暂限其他队伍领取。`
}

function refund(w, id, order) {
  delete w.bounties[id]
  w.markets[order.source].cash += order.amount
  w.totals.bountyReturned += order.amount
  return `赏金 ${order.amount} G 退回${towns[order.source].name}。`
}

export function settleBounty(w, a, b) {
  const order = w.bounties[b.id]
  if (!order) return ''
  const reward = rewardFor(order, a)
  if (!reward) return ' 胜者是唯一受害队，' + refund(w, b.id, order)
  delete w.bounties[b.id]
  a.cash += reward
  w.totals.rewards += reward
  if (a.id === 'us') w.totals.playerRewards += reward
  return ` 领赏 ${reward} G。`
}

// Run before orders and contacts so the entire final tick is claimable.
export function advanceBounties(w, note) {
  for (const [id, order] of Object.entries(w.bounties)) {
    order.issuedAt ??= w.tick
    order.through ??= order.issuedAt + bountyDuration
    if (w.tick <= order.through) continue
    w.totals.bountyExpired += order.amount
    const target = w.actors.find((a) => a.id === id)
    note(w, `${target?.name ?? '匪队'}的悬赏到期，` + refund(w, id, order))
  }
}
