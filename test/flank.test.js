import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, previewBattle, recruit, stats } from '../src/company.js'
import { flankBattle, flankForce } from '../src/flank.js'

const pass = 'gray-iron-1'

function pair() {
  const a = createCompany('us', '战团', pass, 'player')
  const b = createCompany('foe', '山匪', pass, 'raider')
  return [a, b]
}

test('不足三人可战或没有可战卫士，不能抽调也不代打', () => {
  const [a, b] = pair()
  a.units[2].wounded = 1
  assert.equal(flankForce(a), null)
  a.units[2].wounded = 0
  a.units[1].wounded = 2
  recruit(a, 'porter')
  assert.equal(stats(a).ready, 3)
  const before = structuredClone([a, b])
  assert.equal(flankForce(a), null)
  assert.equal(flankBattle(a, b, 'guard', pass), null)
  assert.deepEqual([a, b], before)
})

test('取经验最低的健康卫士，前线保留人物引用、货物、士气和命令', () => {
  const [a] = pair()
  recruit(a, 'guard')
  recruit(a, 'guard')
  a.units[1].xp = 4
  a.units[3].xp = 10
  a.units[4].wounded = 1
  a.cargo.tools = 2
  a.morale = 2
  a.job = { to: pass, contract: true }
  a.mode = 'watch'
  const before = structuredClone(a)
  const front = flankForce(a)
  assert.notEqual(front, a)
  assert.notEqual(front.units, a.units)
  assert.equal(front.units.length, 3)
  assert.equal(front.units[0], a.units[0])
  assert.equal(front.units[1], a.units[2])
  assert.equal(front.units[2], a.units[3])
  assert.equal(front.cargo, a.cargo)
  assert.equal(front.job, a.job)
  assert.equal(front.mode, a.mode)
  assert.equal(front.morale, 2)
  assert.deepEqual(a, before)
})

test('欠薪停战者不能顶替封路卫士，前线无卫士不能借器械列阵', () => {
  const [a, b] = pair()
  recruit(a, 'guard')
  a.morale = 0
  a.lastPaid = 3
  a.units[1].xp = 10
  a.units[0].xp = 10
  a.kit = 2
  a.tactic = 'line'
  a.cash = 3
  b.units[0].wounded = 1
  const front = flankForce(a)
  assert.deepEqual(front.units.map((u) => u.role), ['leader', 'scout'])
  assert.equal(stats(front).power, 4)
  assert.equal(stats(b).power, 5)
  const result = flankBattle(a, b, 'guard', pass)
  assert.equal(result.winner, b.id)
  assert.equal(a.kit, 2)
  assert.deepEqual([a.cash, b.cash], [0, 39])
  assert.deepEqual(a.units.map((u) => u.xp), [11, 10, 1, 0])
  assert.deepEqual(a.units.map((u) => u.wounded), [2, 0, 0, 0])
})

test('同经验抽后入队卫士，强攻双方各伤一人，战利金只转移一次', () => {
  const [a, b] = pair()
  recruit(a, 'guard')
  b.cash = 5
  const roster = a.units.slice()
  const front = flankForce(a)
  assert.equal(stats(a).power, 10)
  assert.equal(stats(front).power, 7)
  assert.equal(previewBattle(front, b, 'adaptive', pass).stance, 'attack')
  const result = flankBattle(a, b, 'adaptive', pass)
  assert.equal(result.winner, a.id)
  assert.deepEqual([a.cash, b.cash], [77, 0])
  assert.deepEqual(a.units.map((u) => u.xp), [1, 1, 1, 0])
  assert.deepEqual(a.units.map((u) => u.wounded), [0, 2, 0, 0])
  assert.ok(a.units.every((u, i) => u === roster[i]))
  assert.equal(stats(a).wage, 4)
  assert.equal(stats(b).wounded, 1)
  assert.ok(b.units.every((u) => u.xp === 1))
  assert.equal(Object.hasOwn(a, 'kit'), false)
})

test('分兵后仍要照护原队伤员，脚夫到位才可应变强攻，双方新伤记在原队', () => {
  const [a, b] = pair()
  recruit(a, 'guard')
  recruit(a, 'porter')
  a.units[4].wounded = 1
  b.units[0].xp = 3
  assert.equal(previewBattle(flankForce(a), b, 'attack', pass).strength, 8)
  assert.equal(previewBattle(flankForce(a), b, 'adaptive', pass).stance, 'guard')
  assert.equal(flankBattle(structuredClone(a), structuredClone(b), 'adaptive', pass, 6).winner, b.id)
  recruit(a, 'porter')
  b.units[0].xp = 10
  const plan = previewBattle(flankForce(a), b, 'adaptive', pass)
  assert.equal(plan.stance, 'attack')
  assert.equal(plan.strength, 10)
  assert.equal(flankBattle(a, b, 'adaptive', pass, 6).winner, a.id)
  assert.equal(a.units[1].hurtDay, 6)
  assert.equal(b.units[0].hurtDay, 6)
  assert.deepEqual(a.units.map((u) => u.xp), [1, 1, 1, 0, 0, 1])
  assert.equal(a.units[4].hurtDay, undefined)
  assert.equal(a.rearWounded, undefined)
})

test('双卫分兵后前线仍可列阵，预览不消耗，结算仅扣一次', () => {
  const [a, b] = pair()
  recruit(a, 'guard')
  a.kit = 1
  a.tactic = 'line'
  const plan = previewBattle(flankForce(a), b, 'guard', pass)
  assert.equal(plan.tactic, 'line')
  assert.equal(a.kit, 1)
  const result = flankBattle(a, b, 'guard', pass)
  assert.equal(result.tactic, 'line')
  assert.equal(result.winner, a.id)
  assert.deepEqual([a.kit, a.cash, b.cash], [0, 72, 36])
  assert.deepEqual(a.units.map((u) => u.xp), [1, 1, 1, 0])
  assert.equal(stats(a).wounded, 0)
  assert.equal(stats(b).wounded, 1)
})

test('掩护撤离只消耗一份器械，不结算胜负或经验', () => {
  const [a, b] = pair()
  a.kit = 2
  a.tactic = 'screen'
  const before = structuredClone([a, b])
  const result = flankBattle(a, b, 'guard', 'iron-pine-1')
  assert.equal(result.tactic, 'screen')
  assert.equal(result.winner, null)
  before[0].kit--
  assert.deepEqual([a, b], before)
})
