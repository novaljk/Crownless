import test from 'node:test'
import assert from 'node:assert/strict'
import { battle, createCompany, maxUnits, recruit, roles, stats, upkeep } from '../src/company.js'

function pair() {
  return [createCompany('p', '小队', 1, 'player'), createCompany('r', '山匪', 2, 'raider')]
}

test('各队初始战力、薪饷和载货量来自同一套兵种', () => {
  for (const [kind, power, wage, capacity] of [
    ['player', 7, 3, 4],
    ['merchant', 5, 3, 8],
    ['raider', 8, 3, 4],
    ['guard', 10, 4, 4],
  ]) {
    const actor = createCompany(kind, kind, 0, kind)
    if (kind === 'player') assert.equal(actor.cash, 90)
    assert.deepEqual(actor.cargo, { grain: 0, coal: 0, tools: 0, herb: 0 })
    assert.equal(actor.capacity, capacity)
    assert.deepEqual(stats(actor), { power, ready: wage, wage, wounded: 0, scouts: 1, morale: 3 })
  }
})

test('招募受现金和在册上限约束，伤员不能腾出空位', () => {
  const [a] = pair()
  a.cash = roles.porter.price
  assert.equal(recruit(a, 'leader'), false)
  assert.equal(recruit(a, 'guard'), false)
  assert.equal(recruit(a, 'porter'), true)
  assert.equal(a.cash, 0)
  assert.equal(a.capacity, 8)
  assert.equal(stats(a).power, 8)
  a.cash = 1000
  for (let i = 4; i < maxUnits; i++) assert.ok(recruit(a, 'guard'))
  a.units[1].wounded = 2
  const before = structuredClone(a)
  assert.equal(recruit(a, 'guard'), false)
  assert.deepEqual(a, before)
})

test('同一遭遇可防守落败、强攻负伤获胜、补卫士无伤取胜', () => {
  for (const [stance, hire, winner, wounds] of [
    ['guard', false, 'r', 1],
    ['attack', false, 'p', 1],
    ['guard', true, 'p', 0],
  ]) {
    const [a, b] = pair()
    if (hire) recruit(a, 'guard')
    a.cargo.herb = 2
    b.cargo.tools = 3
    const sum = a.cash + b.cash
    const before = structuredClone([a.cargo, b.cargo])
    const outcome = battle(a, b, stance)
    assert.equal(outcome.winner, winner)
    assert.ok(outcome.report.includes('获胜'))
    assert.equal(stats(a).wounded, wounds)
    assert.equal(a.cash + b.cash, sum)
    assert.deepEqual([a.cargo, b.cargo], before)
    assert.deepEqual([a.pos, b.pos], [1, 2])
  }
})

test('避战失败会接敌，斥候优势能避开且不刷经验', () => {
  const [a, b] = pair()
  recruit(a, 'scout')
  const before = structuredClone([a, b])
  assert.equal(battle(a, b, 'avoid').winner, null)
  assert.deepEqual([a, b], before)
  a.units.at(-1).wounded = 2
  assert.equal(battle(a, b, 'avoid').winner, b.id)
  assert.equal(a.units.at(-1).xp, 0)
})

test('只有现钱能转移，养伤照付薪，休整一天或行军两天恢复', () => {
  const [a, b] = pair()
  a.cash = 3
  battle(a, b)
  assert.deepEqual([a.cash, b.cash], [0, 39])
  assert.equal(stats(a).power, 4)
  a.cash = 6
  const rest = structuredClone(a)
  assert.equal(upkeep(rest, true), 3)
  assert.equal(stats(rest).ready, 3)
  assert.equal(upkeep(a, false), 3)
  assert.equal(stats(a).ready, 2)
  assert.equal(upkeep(a, false), 3)
  assert.equal(stats(a).ready, 3)
})

test('欠薪降低士气，零现金仍可恢复行动，足额发薪逐步回升', () => {
  const [a] = pair()
  a.cash = 1
  a.units[0].wounded = 2
  assert.equal(upkeep(a, false), 1)
  for (let i = 0; i < 8; i++) upkeep(a, false)
  assert.equal(a.cash, 0)
  assert.equal(a.morale, 0)
  assert.equal(stats(a).ready, 3)
  assert.ok(stats(a).power < 7)
  a.cash = 6
  upkeep(a, false)
  assert.equal(a.morale, 1)
  upkeep(a, true)
  assert.equal(stats(a).power, 7)
})

test('同阵营或无人可战时不产生胜负、转账和经验', () => {
  const [a, b] = pair()
  const other = createCompany('r2', '另一队', 1, 'raider')
  for (const u of a.units) u.wounded = 2
  const before = structuredClone([a, b, other])
  assert.equal(battle(a, b).winner, null)
  assert.equal(battle(b, other).winner, null)
  assert.equal(battle(b, b).winner, null)
  assert.deepEqual([a, b, other], before)
})

test('双方实战都成长，达到三档后战力封顶，存档重放一致', () => {
  function run(save) {
    const [a, b] = save
    for (let i = 1; i <= 30; i++) {
      battle(a, b, 'guard')
      upkeep(a, true)
      upkeep(b, true)
      const bonus = i >= 25 ? 9 : i >= 10 ? 6 : i >= 3 ? 3 : 0
      assert.equal(stats(a).power, 7 + bonus)
      assert.equal(stats(b).power, 8 + bonus)
    }
    return save
  }
  const start = pair()
  for (const actor of start) actor.cash = 500
  assert.deepEqual(run(JSON.parse(JSON.stringify(start))), run(start))
})
