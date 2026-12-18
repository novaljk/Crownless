import { roles, recruit, maxUnits, stats } from './company.js'
import { towns } from './map.js'
const duties = ['escort', 'patrol', 'watch', 'contract']
const shop = ['guard', 'scout']
function rebuildIssue(a, role) {
  if (!shop.includes(role)) return '可选卫士或斥候'
  if (a.kind !== 'player' || !duties.includes(a.mode)) return '须在护商、巡路或守路任务中'
  if (a.units.length + (a.reserves?.length ?? 0) >= maxUnits) return '含后备已满编'
  if (a.units.length >= 5) return '五人起理货不足以攒钱，可在城镇手动招募'
  if (a.shift) return '先结清本班押金'
  if (a.pending || a.errand || a.freight || a.haul || Object.values(a.cargo).some(Boolean))
    return '先清货并完成在办事务'
  return ''
}
function priceFor(a, role) {
  const price = roles[role].price
  const reserve = 6 * (a.units.length + 1)
  return { price, reserve, goal: price + reserve }
}
function cancelRebuild(a) {
  if (a.rebuild) {
    a.recovering = !!a.rebuild.wasRecovering && a.cash < 6 * a.units.length
    a.jobTown = a.goal = null
  }
  delete a.rebuild
  delete a.afterLoss
}
function orderRebuild(w, a, cmd, note) {
  const { role, afterLoss } = cmd
  if (role === null) {
    cancelRebuild(a)
    return true
  }
  if ((afterLoss != null && typeof afterLoss !== 'boolean') || rebuildIssue(a, role)) return false
  cancelRebuild(a)
  if (afterLoss) {
    a.afterLoss = role
    return true
  }
  a.rebuild = { role, started: w.tick, peak: a.cash, progress: w.tick, wasRecovering: !!a.recovering }
  a.tending = false
  a.recovering = true
  a.jobTown = a.goal = a.leg = a.bid = null
  delete a.relief
  delete a.quarry
  delete a.coverOnce
  note(w, `暂停出勤，筹足 ${priceFor(a, role).goal} G 后招一名${roles[role].name}。`, a)
  return true
}
function abandon(w, a, reason, note) {
  cancelRebuild(a)
  w.rebuildStopped = { tick: w.tick, reason }
  note(w, '补员取消 · ' + reason + '，恢复原任务。', a)
}
// One authorization is consumed by the first real defeat, even when a
// higher priority delivery or a full load prevents departure.
function afterLoss(w, a, note) {
  const f = w.battles?.[0]
  if (!a?.afterLoss || f?.tick !== w.tick || f.plan.outcome !== 'loss') return
  const role = a.afterLoss
  const reason = rebuildIssue(a, role)
  if (reason) abandon(w, a, reason, note)
  else orderRebuild(w, a, { role }, note)
}
function rebuildTurn(w, a, work, note) {
  const r = a.rebuild
  const reason = rebuildIssue(a, r.role)
  if (reason) {
    abandon(w, a, reason, note)
    return null
  }
  const { price, goal } = priceFor(a, r.role)
  if (a.cash > r.peak) {
    r.progress = w.tick
    r.peak = a.cash
  }
  if (towns[a.pos] && a.cash >= goal) {
    const before = stats(a).power
    if (!recruit(a, r.role)) {
      abandon(w, a, '编制或费用已变化', note)
      return null
    }
    a.units.at(-1).enlistedAt = w.tick
    w.totals.rebuildHires++
    w.totals.rebuildSpent += price
    const power = stats(a).power
    w.lastRebuild = {
      role: r.role,
      started: r.started,
      tick: w.tick,
      price,
      before,
      power,
      pos: a.pos,
      training: a.units.at(-1).training ?? 0,
    }
    cancelRebuild(a)
    a.busy = true
    a.recovering = false
    note(
      w,
      `在${towns[a.pos].name}花 ${price} G 招募${roles[r.role].name}，战力 ${before} → ${power}，日薪 ${a.units.length} G，下刻恢复原任务。`,
      a,
    )
    return null
  }
  if (w.tick - r.progress > 28) {
    abandon(w, a, '七日未攒下更多钱', note)
    return null
  }
  return work(w, a)
}
export { duties, rebuildIssue, priceFor, cancelRebuild, orderRebuild, afterLoss, rebuildTurn }
