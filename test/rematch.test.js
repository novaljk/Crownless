import test from 'node:test'
import assert from 'node:assert/strict'
import { battle, createCompany, maxUnits, previewBattle, recruit } from '../src/company.js'
import { jointPlan } from '../src/joint.js'
import { rememberCut } from '../src/reinforcement.js'
import { rematch } from '../src/rematch.js'

const pass = 'gray-fort-1'
const woods = 'iron-pine-1'
function setup() {
  const a = createCompany('us', '战团', pass, 'player')
  a.stance = 'guard'
  return [a, createCompany('wolves', '山寇', pass, 'raider')]
}

test('实战失利后同敌复盘，归队、招人、换令与派先锋各自独立', () => {
  const [a, b] = setup()
  const enemy = structuredClone(b)
  assert.equal(battle(a, b, a.stance, pass, 1).winner, b.id)
  const before = structuredClone([a, enemy])
  const r = rematch(a, enemy, pass)
  assert.deepEqual([r.now.power, r.now.ready], [4, 2])
  assert.deepEqual([r.rested.power, r.rested.ready], [7, 3])
  assert.equal(r.rested.plan.outcome, 'loss')
  assert.equal(r.guard.power, 10)
  assert.equal(r.scout.power, 9)
  assert.equal(r.press.plan.outcome, 'win')
  assert.equal(r.press.plan.injury, 2)
  assert.equal(r.shield.plan.outcome, 'win')
  assert.equal(r.shield.plan.injury, 0)
  assert.equal(r.skirmish.plan.opening.injury, 1)
  assert.equal(r.skirmish.plan.outcome, 'loss')
  assert.deepEqual([a, enemy], before)
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r)
})

test('缺钱可试招，按新兵操练结算，预备役占满编制时两个招募方案均不可用', () => {
  const [a, b] = setup()
  a.cash = 0
  a.mastery = { training: 5 }
  const r = rematch(a, b, pass)
  assert.equal(r.guard.power, 12)
  assert.equal(r.scout.power, 11)
  assert.equal(a.units.length, 3)
  assert.equal(a.cash, 0)
  a.reserves = Array.from({ length: maxUnits - 3 }, () => ({ ...a.units[1] }))
  const full = rematch(a, b, pass)
  assert.equal(full.guard, null)
  assert.equal(full.scout, null)
  assert.deepEqual(full.press, r.press)
})

test('归队不回士气或解欠薪，全伤仍有对照，低薪新招不能顶替', () => {
  const [a, b] = setup()
  a.morale = 0
  a.lastPaid = 1
  for (const u of a.units) u.wounded = 2
  const r = rematch(a, b, pass)
  assert.equal(r.now.plan.outcome, 'unavailable')
  assert.equal(r.rested.power, 4)
  assert.equal(r.rested.ready, 3)
  assert.equal(r.guard.ready, 3)
  assert.equal(r.scout.power, 4)
})

test('沿用战后已达成的实战资格、实际器械及自动阵形，预演不会消耗资源', () => {
  const [a, b] = setup()
  Object.assign(a, { skill: 'rotate', formation: 'orders', tactic: 'line', kit: 1 })
  a.units[1].xp = 1
  a.units[1].wounded = 2
  const r = rematch(a, b, pass)
  assert.equal(r.press.plan.tactic, 'line')
  assert.equal(a.kit, 1)
  a.kit = 0
  assert.equal(rematch(a, b, pass).press.plan.skill, 'rotate')
  a.fieldWins = { pass: true }
  const ordered = rematch(a, b, pass)
  assert.deepEqual(ordered.rested.plan, ordered.shield.plan)
  assert.equal(ordered.press.plan.injury, 0)
})

test('求胜改变截援人选，反制开关与无可用援兵分别按真实接战规则处理', () => {
  const [a, b] = setup()
  const ally = createCompany('outlaws', '断索帮', woods, 'raider')
  recruit(a, 'guard')
  Object.assign(a, { morale: 2, response: 'turn' })
  ally.units[2].xp = 3
  rememberCut(ally, woods)
  const before = structuredClone([a, b, ally])
  const r = rematch(a, b, woods, ally, false)
  assert.equal(r.rested.plan.enemy, 14)
  assert.equal(r.press.cut, 'scout')
  assert.equal(r.press.blocked, 2)
  assert.deepEqual(r.press.plan, jointPlan({ ...a, stance: 'press' }, b, ally, woods, false).plan)
  assert.equal(r.press.plan.outcome, 'win')
  assert.equal(rematch(a, b, woods, ally).press.plan.outcome, 'loss')
  assert.deepEqual([a, b, ally], before)
  ally.units[0].wounded = ally.units[1].wounded = 2
  assert.deepEqual(rematch(a, b, woods, ally).now.plan, previewBattle(a, b, a.stance, woods))
})
