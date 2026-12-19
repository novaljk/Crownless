import { terrainNames } from './terrain.js'
import { mastery } from './mastery.js'
import { goods } from './market.js'
import { bond } from './contracts.js'

const count = (cargo) => Object.values(cargo).reduce((n, q) => n + q, 0)
const signed = (n) => (n > 0 ? '+' : '') + n
const escape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Keep the closing snapshot independent of later live play. No journal tail
// or running-order totals: both can end halfway through a long absence.
function snapshot(w, a) {
  let stored = 0,
    earned = 0,
    spent = 0,
    collected = 0
  for (const d of Object.values(w.depots ?? {})) {
    stored += d.cash
    earned += d.earned ?? 0
    spent += d.spent ?? 0
    collected += d.collected ?? 0
  }
  return {
    fieldWins: { ...a.fieldWins },
    tick: w.tick,
    cash: a.cash,
    cargo: { ...a.cargo },
    stored,
    earned,
    spent,
    collected,
    depots: Object.keys(w.depots ?? {}).length,
    shift: !!a.shift,
    pending: a.pending?.action ?? a.pending?.type,
    lastShift: a.lastShift,
    wounds: a.units.filter((u) => u.wounded).map((u) => u.name),
    totals: { ...w.totals },
  }
}

export function openAbsence(w) {
  const a = w.actors.find((p) => p.id === 'us')
  if (!a) return null
  const start = snapshot(w, a)
  return { start, end: start, level: mastery(w, a).level, flows: {}, unpaid: 0 }
}

export function recordAbsence(data, w) {
  if (!data || w.tick <= data.end.tick) return
  const a = w.actors.find((p) => p.id === 'us')
  if (!a) return
  const prev = data.end
  const now = snapshot(w, a)
  const delta = (k) => (now.totals[k] ?? 0) - (prev.totals[k] ?? 0)
  let rest = now.cash - prev.cash
  function add(label, n) {
    if (!n) return
    data.flows[label] = (data.flows[label] ?? 0) + n
    rest -= n
  }
  const single = now.tick === prev.tick + 1
  if (single && w.tick % 4 === 0) {
    add('军饷', -(a.lastPaid ?? 0))
    data.unpaid += a.shortfall ?? 0
  }
  add('补员招募', -delta('rebuildSpent'))
  add('护卫费', delta('fees'))
  add('守路费', delta('contractPay'))
  add('悬赏', delta('playerRewards'))
  add('战斗夺金', delta('capturedGold'))
  add('战败失金', -delta('lostGold'))
  add('变卖缴获', delta('spoilsIncome'))
  add('购药', -delta('herbSpent'))
  add('器械', -delta('kitSpent'))
  // A forfeited bond has already left the purse. A new shift can also fail
  // immediately, in which case neither snapshot contains the shift.
  if (single) {
    if (delta('contractPay')) add('退押金', bond)
    if (
      Number(now.shift) - Number(prev.shift) + Number(!!delta('forfeits') || !!delta('contractPay')) >
      0
    )
      add('交押金', -bond)
  }
  const transfer = now.earned - prev.earned - (now.spent - prev.spent) - (now.stored - prev.stored)
  const auto = now.collected - prev.collected
  add('仓款转入', auto)
  if (transfer !== auto) add(transfer > auto ? '提取仓款' : '存入货仓', transfer - auto)

  // Only one primary action per tick. Identify its residual from independent
  // evidence; never infer a purchase from a drop in cash alone.
  if (single && rest) {
    const change =
      count(now.cargo) - count(prev.cargo) + delta('playerStolen') - delta('playerRecovered')
    if (rest > 0 && delta('playerSales') > 0) add('卖货', rest)
    else if (rest > 0 && now.lastShift !== prev.lastShift) add('理货', rest)
    else if (rest < 0 && change > 0 && prev.pending !== 'take') add('进货', rest)
    else if (rest < 0 && now.depots > prev.depots) add('开仓', rest)
    else if (rest < 0 && prev.pending === 'recruit') add('招募', rest)
    else if (rest < 0 && a.recalledAt === w.tick) add('召回', rest)
  }
  add('其他收支净额', rest)
  data.end = now
}

export function absenceView(data, w) {
  if (!data || data.end.tick === data.start.tick) return ''
  const { start, end, flows } = data
  const delta = (k) => (end.totals[k] ?? 0) - (start.totals[k] ?? 0)
  const a = w.actors.find((p) => p.id === 'us')
  const level = a ? mastery({ totals: end.totals }, a).level : data.level
  const money = Object.entries(flows)
    .filter(([, n]) => n)
    .map(([name, n]) => name + ' ' + signed(n) + ' G')
  const lines = [
    `<strong>离开 ${end.tick - start.tick} 刻 · 随身 ${start.cash} → ${end.cash} G（${signed(end.cash - start.cash)} G）</strong>`,
  ]
  const alerts = []
  if (delta('injuries')) alerts.push('新伤 ' + delta('injuries') + ' 人次')
  if (end.wounds.length) alerts.push('仍负伤 · ' + end.wounds.map(escape).join('、'))
  else if (start.wounds.length || delta('injuries')) alerts.push('当前无人负伤')
  if (delta('escortLosses'))
    alerts.push('护送目标失守 ' + delta('escortLosses') + ' 次，丢货 ' + delta('escortLost') + ' 件')
  if (delta('playerStolen')) alerts.push('被劫 ' + delta('playerStolen') + ' 件')
  if (data.unpaid) alerts.push('未付军饷 ' + data.unpaid + ' G')
  if (alerts.length) lines.push('<b class="bad">' + alerts.join(' · ') + '</b>')
  if (money.length) lines.push(money.join(' · '))
  const cargo = Object.entries(goods)
    .filter(([g]) => end.cargo[g])
    .map(([g, name]) => name + ' × ' + end.cargo[g])
  const result = [`交货 ${delta('playerSales')} 件`, `${delta('playerWins')} 胜 ${delta('losses')} 负`]
  const unlocks = Object.keys(end.fieldWins ?? {})
    .filter((k) => !start.fieldWins?.[k] && end.fieldWins[k])
    .map((k) => terrainNames[k])
  if (unlocks.length) lines.push('<strong>' + unlocks.join('、') + '首胜 · 可设置按地形布阵</strong>')
  if (delta('escapes')) result.push('脱离 ' + delta('escapes') + ' 次')
  if (delta('decisiveHires')) result.push('新成员首次助胜 ' + delta('decisiveHires') + ' 人次')
  if (delta('rebuildTicks'))
    result.push('补员 ' + delta('rebuildTicks') + ' 刻，入队 ' + delta('rebuildHires') + ' 人')
  if (delta('regroupTicks')) result.push('商车等候 ' + delta('regroupTicks') + ' 刻')
  if (delta('convoyCommits'))
    result.push(
      '临时求胜 ' +
        delta('convoyCommits') +
        ' 次，救车 ' +
        delta('convoySaves') +
        ' 次（免劫基价 ' +
        delta('convoyValue') +
        ' G，不计收入）',
    )
  if (delta('coordinated'))
    result.push(
      '协同迎战 ' +
        delta('coordinated') +
        ' 次，自动 ' +
        delta('autoCoordinated') +
        ' 次，双人配合转胜 ' +
        delta('pairedWins') +
        ' 次',
    )
  if (delta('sidesteps')) result.push('巡路侧撤 ' + delta('sidesteps') + ' 次')
  if (delta('playerJoint'))
    result.push('遭合击 ' + delta('playerJoint') + ' 次，截援 ' + delta('playerCuts') + ' 次')
  if (delta('playerBlocked')) result.push('拦下援兵 ' + delta('playerBlocked') + ' 人次')
  if (delta('guided')) result.push('敌方斥候带路 ' + delta('guided') + ' 次')
  if (delta('duels'))
    lines.push(
      '前哨 ' +
        delta('duels') +
        ' 场 · 抢先 ' +
        delta('duelWins') +
        ' 场 · 先锋伤退 ' +
        delta('leadWounds') +
        ' 次 · 按地形派出 ' +
        delta('autoLeads') +
        ' 次',
    )
  if (delta('playerRecovered')) result.push('夺回战利品 ' + delta('playerRecovered') + ' 件')
  if (delta('forfeits')) result.push('押金没收 ' + delta('forfeits') + ' G（已预扣）')
  if (level > data.level) result.push(`战团 ${data.level} → ${level} 级`)
  if (cargo.length) result.push('随队未售 ' + cargo.join('、') + '（未折现）')
  lines.push(result.join(' · '))
  if (end.stored !== start.stored || end.spent !== start.spent || end.earned !== start.earned)
    lines.push(
      `另计仓款 ${start.stored} → ${end.stored} G · 购货 ${end.spent - start.spent} G · 回款 ${end.earned - start.earned} G`,
    )
  return lines.join('<br>') + ' '
}
