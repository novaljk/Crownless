import { fightingLine } from './company.js'
import { quote, trade } from './market.js'

export const tactics = { none: '不用器械', line: '列阵', screen: '掩护撤离' }
export const uses = 3
export const caps = [0, 16, 20, 24]
const ongoing = ['trade', 'patrol', 'watch', 'contract', 'escort']

export function kitQuote(w, a, auto = false) {
  const m = w.markets[a.pos]
  const price = m ? quote(m, 'tools').buy : null
  const ready = fightingLine(a)
  const role = a.tactic === 'line' ? 'guard' : 'scout'
  let reason = ''
  if (a.kind !== 'player') reason = '仅本团可下令'
  else if (a.kit > 0) reason = '用完再补'
  else if (!m) reason = '需抵达聚落'
  else if (!ready.length) reason = '全队养伤'
  else if (a.breakaway || a.stall) reason = '战后暂不能整备'
  else if (!m.stock.tools) reason = '当地缺工具'
  else if (price > a.cash) reason = '随身资金不足'
  else if (auto) {
    if (!a.kitMax || !a.tactic || a.tactic === 'none') reason = '未启用'
    else if (!ongoing.includes(a.mode)) reason = '仅持续出行时补给'
    else if (a.errand || a.shift || a.recovering || a.haul || a.salvage || a.pending)
      reason = '先完成当前事务'
    else if (Object.values(a.cargo).some(Boolean)) reason = '需空载'
    else if (a.stance === 'attack' || (a.tactic === 'line' && a.stance === 'avoid'))
      reason = '当前姿态不使用该战术'
    else if (ready.length < 2 || !ready.some((u) => u.role === role)) reason = '缺少可执行战术的队员'
    else if (price > a.kitMax) reason = '超过限价'
    else if (a.cash - price < 6 * a.units.length) reason = '先留足六日薪饷'
  }
  return { price, reason }
}

export function prepareKit(w, a, note, auto = true, limit = Infinity) {
  const { price, reason } = kitQuote(w, a, auto)
  if (reason || price > limit) {
    if (!auto) note(w, reason || '工具已涨价，未整备。', a)
    return false
  }
  // A new tool is bought for immediate conversion. Neither freight nor
  // captured or secured items already on board are ingredients.
  const order = { cash: a.cash, capacity: 1, cargo: { grain: 0, coal: 0, tools: 0, herb: 0 } }
  if (!trade(w.markets[a.pos], order, 'tools', 'buy')) return false
  a.cash = order.cash
  a.kit = uses
  a.equippedAt = w.tick
  a.busy = true
  w.totals.kits++
  w.totals.kitSpent += price
  note(
    w,
    `${auto ? '自动整备' : '整备'}用去一刻，花 ${price} G 购入一份工具，制成可用 ${uses} 次的器械。`,
    a,
  )
  return true
}
