import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, previewBattle, recruit, stats, tacticBonus } from '../src/company.js'
import { flankForce } from '../src/flank.js'
import { trade, createMarkets } from '../src/market.js'
import { mastery, trainingCredit, upgradeMastery } from '../src/mastery.js'
import { masteryBrief, masteryPanel } from '../src/mastery-view.js'
import { recall, standDown } from '../src/roster.js'

function setup(totals = {}) {
  const a = createCompany('us', '战团', 'gray', 'player')
  return [{ totals }, a]
}

test('旧档按已结算收益继承，首次交货两份或首胜得一点，不重算保供和其他队的业绩', () => {
  const [w, a] = setup({ sold: 999, guardPay: 88, supplied: 2, fights: 22 })
  const initial = structuredClone([w, a])
  assert.equal(mastery(w, a).next, 4)
  assert.equal(mastery(w, a).xp, 0)
  assert.deepEqual([w, a], initial)
  w.totals.playerSales = 1
  assert.equal(mastery(w, a).progress, 0.5)
  w.totals.playerSales++
  assert.equal(mastery(w, a).points, 1)
  assert.equal(mastery(w, a).next, 10)
  w.totals = { playerWins: 1 }
  assert.equal(mastery(w, a).level, 1)
  w.totals = { losses: 1, fees: 2, contractPay: 4, workDays: 3 }
  assert.equal(mastery(w, a).xp, 10)
  assert.equal(mastery(w, a).level, 2)
  assert.equal(mastery(w, a).next, 18)
  assert.equal(stats(a).power, 7)
  assert.equal(a.capacity, 4)
})

test('升级复核点数与四日薪，不打断现有安排，也不能用同一点升两项', () => {
  const [w, a] = setup({ playerSales: 2 })
  a.cash = 19
  a.mode = 'trade'
  a.freight = { to: 'iron', good: 'grain' }
  const before = structuredClone(a)
  for (const id of ['cargo', '__proto__', 'toString', '', null])
    assert.equal(upgradeMastery(w, a, id), false)
  assert.deepEqual(a, before)
  a.cash++
  const notes = []
  assert.equal(
    upgradeMastery(w, a, 'cargo', (_, text) => notes.push(text)),
    true,
  )
  assert.equal(a.cash, 12)
  assert.equal(a.capacity, 5)
  assert.equal(a.mode, 'trade')
  assert.deepEqual(a.freight, before.freight)
  assert.equal(notes.length, 1)
  a.cash = 100
  assert.equal(upgradeMastery(w, a, 'drill'), false)
  assert.equal(mastery(w, a).points, 0)
  assert.equal(upgradeMastery(w, { ...a, kind: 'merchant' }, 'cargo'), false)
  const saved = JSON.parse(JSON.stringify(a))
  assert.equal(mastery(w, saved).spent, 1)
  assert.equal(saved.capacity, 5)
  const market = createMarkets().wheat
  for (let i = 0; i < 5; i++) assert.ok(trade(market, saved, 'grain', 'buy'))
  assert.equal(trade(market, saved, 'grain', 'buy'), false)
})

test('合练使三人应变由强攻变守胜，分兵、伤员和欠薪均按可战人数算', () => {
  const [w, a] = setup({ playerWins: 20 })
  const b = createCompany('enemy', '山寇', 'gray-fort-1', 'raider')
  assert.equal(previewBattle(a, b, 'adaptive').stance, 'attack')
  assert.ok(upgradeMastery(w, a, 'drill'))
  assert.equal(previewBattle(a, b, 'adaptive').stance, 'guard')
  assert.equal(previewBattle(a, b, 'adaptive').injury, 0)
  assert.equal(stats(flankForce(a)).power, 4)
  assert.ok(upgradeMastery(w, a, 'drill'))
  assert.equal(stats(a).power, 8)
  assert.ok(recruit(a, 'guard'))
  assert.equal(stats(a).power, 12)
  assert.equal(stats(flankForce(a)).power, 8)
  a.units[3].wounded = 1
  assert.equal(stats(a).power, 8)
  a.units[3].wounded = 0
  a.morale = 0
  a.lastPaid = 3
  assert.equal(stats(a).power, 5)
})

test('操练只对新兵生效，不能替代战术老兵资格，休役归队不会重复增加', () => {
  const [w, a] = setup({ playerSales: 200 })
  a.cash = 500
  recruit(a, 'guard')
  const first = a.units.at(-1)
  for (let i = 0; i < 5; i++) assert.ok(upgradeMastery(w, a, 'training'))
  assert.equal(first.training, undefined)
  assert.equal(trainingCredit(a), 10)
  const original = stats(a).power
  recruit(a, 'guard')
  const fresh = a.units.at(-1)
  assert.equal(stats(a).power - original, 5)
  assert.equal(fresh.xp, 0)
  assert.equal(tacticBonus(a, 'line', 'woods'), 0)
  standDown(a, { manual: true, index: 4 })
  assert.equal(recall(a, { manual: true }), fresh)
  assert.equal(fresh.training, 10)
  fresh.xp = 10
  assert.equal(tacticBonus(a, 'line', 'woods'), 1)
})

test('长期成长有上限，点数恰好够升完全部项目，满级重复投入不扣钱', () => {
  const [w, a] = setup({ playerSales: 50000 })
  a.cash = 10000
  const initial = mastery(w, a)
  assert.equal(initial.progress, 1)
  assert.equal(initial.next, null)
  for (const { id, max } of initial.options) {
    for (let i = 0; i < max; i++) assert.ok(upgradeMastery(w, a, id))
    const cash = a.cash
    assert.equal(upgradeMastery(w, a, id), false)
    assert.equal(a.cash, cash)
  }
  assert.equal(mastery(w, a).points, 0)
  assert.equal(a.capacity, 12)
})

test('进度条显示下一短目标和可用点，详情列出实际变化，渲染不扣款', () => {
  const btn = (label, act, id, css, disabled) =>
    `<button data-act="${act}" data-id="${id}" class="${css}" ${disabled ? 'disabled' : ''}>${label}</button>`
  const [w, a] = setup()
  a.mode = 'trade'
  assert.match(masteryBrief(w, a, btn), /再交 2 份/)
  w.totals.playerSales = 2
  const before = structuredClone([w, a])
  const brief = masteryBrief(w, a, btn)
  assert.match(brief, /data-act="tab" data-id="mastery"/)
  assert.match(brief, /1 点可升级/)
  const panel = masteryPanel(w, a, btn)
  assert.match(panel, /data-act="mastery" data-id="cargo"/)
  assert.match(panel, /货舱 4 → 5/)
  assert.match(panel, /计士气后 7 → 8/)
  assert.deepEqual([w, a], before)
})
