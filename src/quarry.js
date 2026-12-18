import { bountyDuration, rewardFor } from './bounty.js'
import { previewBattle, stats } from './company.js'
import { points, route, towns } from './map.js'
import { flankPlan } from './pursuit.js'
import { withdrawal } from './withdraw.js'

// The panel projects the next decrement. The planner already observes it.
function projected(a, at, tick) {
  return at > tick && a.cooldown > 0 ? { ...a, cooldown: a.cooldown - 1 } : a
}

// Estimate a possible withdrawal against the pursuer alone. The target's
// next order is unknown, so test a stationary ambush, never its hidden goal.
function riskyFlank(w, a, b, at) {
  if (w.withdrawal === false || a.flank !== 'always') return false
  if (!withdrawal({ tick: at, actors: [a] }, b, b.pos)) return false
  const flank = flankPlan(a, b)
  return flank?.commit && flank.plan.outcome !== 'win'
}

function assess(w, a, id, order, at) {
  const enemy = w.actors.find((b) => b.id === id && b.kind === 'raider')
  const b = enemy && projected(enemy, at, w.tick)
  const pos = b?.pos ?? null
  const steps = route(a.pos, pos).length
  const amount = rewardFor(order, a) ?? 0
  const through = order.through ?? (order.issuedAt ?? at) + bountyDuration
  // Same point and one edge both permit contact during this tick. A target
  // still sorting after its counter hit zero stays through that final tick.
  const arrival = at + Math.max(0, steps - 1)
  const eta = Math.max(arrival, at + (a.cooldown ?? 0), at + (b?.cooldown ?? 0))
  const sorting = b && (b.sorting > 0 || b.sortingAt === at)
  const intercept = sorting && eta <= w.tick + (b.sorting ?? 0)
  const ticks = eta - at + 1
  const net = amount - Math.ceil(ticks / 4) * a.units.length
  let reason = ''
  if (!b || !points[pos] || (!steps && pos !== a.pos)) reason = '目标不在路网'
  else if (through < at) reason = '悬赏已到期'
  else if (!amount) reason = '本团是唯一受害队'
  else if (towns[pos]) reason = '目标在聚落内'
  else if (!stats(a).ready) reason = '本团无人可战'
  else if (!stats(b).ready) reason = '目标无人可战'
  else if (a.breakaway || a.stall || a.sorting || (a.packing && a.freight)) reason = '本团暂不能出发'
  else if (eta > through) reason = '赶不上期限'
  else if (eta > arrival && !intercept) reason = '抵达时仍在休战'
  else if (net <= 0) reason = '赏金不足以抵路薪'
  else if (previewBattle(a, b, a.stance, pos).outcome !== 'win') reason = '预计无法取胜'
  else if (steps === 1 && !intercept && riskyFlank(w, a, b, at)) reason = '强行包抄可能失手'
  const score = reason ? 0 : net / ticks
  return {
    intercept: !reason && !!intercept,
    row: { id, pos, steps, eta, net, reason, amount, through, score },
  }
}

// steps is distance to the last observed position. eta is the absolute
// earliest contact tick there, not a promise that the quarry will stay put.
export function rankBounties(w, a, at = w.tick + 1) {
  const pursuer = projected(a, at, w.tick)
  return Object.entries(w.bounties ?? {})
    .map(([id, order]) => assess(w, pursuer, id, order, at))
    .sort(
      (x, y) =>
        Number(y.intercept) - Number(x.intercept) ||
        y.row.score - x.row.score ||
        x.row.through - y.row.through ||
        x.row.id.localeCompare(y.row.id),
    )
    .map(({ row }) => row)
}

export function bestBounty(w, a, at = w.tick + 1) {
  return rankBounties(w, a, at).find((row) => !row.reason) ?? null
}
