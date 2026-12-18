import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit, stats, upkeep } from '../src/company.js'
import { recall, recallCost, standDown } from '../src/roster.js'

function team(...roles) {
  const a = createCompany('us', '无冠', 'gray', 'player')
  for (const role of roles) assert.ok(recruit(a, role))
  return a
}

test('旧档默认不授权，主动休役和归队都不改变自动策略', () => {
  const a = team('guard')
  delete a.reserveDuty
  delete a.reserves
  const before = structuredClone(a)
  assert.equal(standDown(a), null)
  assert.equal(recall(a), null)
  assert.deepEqual(a, before)
  const member = a.units[1]
  assert.equal(standDown(a, { manual: true, index: 1 }), member)
  assert.equal(recall(a), null)
  assert.equal(recallCost(a, { manual: true }), 6)
  a.cash = 5
  assert.equal(recall(a, { manual: true }), null)
  a.cash++
  assert.equal(recall(a, { manual: true }), member)
  assert.equal(a.cash, 0)
  assert.equal(a.reserveDuty, undefined)
})

test('自动优先留住可战卫士和斥候，三人在册即停，后备不计薪或出力', () => {
  const a = team('guard', 'porter')
  a.reserveDuty = true
  const veteran = a.units[1]
  veteran.xp = 25
  const newer = a.units[3]
  newer.xp = 10
  const porter = a.units[4]
  porter.xp = 3
  assert.equal(standDown(a), porter)
  assert.equal(standDown(a), newer)
  assert.ok(a.units.includes(veteran))
  assert.equal(standDown(a), null)
  assert.equal(standDown(a, { manual: true, index: 1 }), null)
  assert.equal(stats(a).power, 10)
  assert.equal(stats(a).scouts, 1)
  assert.equal(upkeep(a, true), 3)
  assert.equal(recall(a), newer)
  assert.equal(newer.xp, 10)
  assert.equal(stats(a).power, 15)
  assert.equal(upkeep(a, false), 4)
})

test('五日军饷只预留，归队实扣六金，读档保留个人经验', () => {
  const a = team('scout')
  a.reserveDuty = true
  a.units.at(-1).xp = 8
  a.units[2].xp = 10
  standDown(a)
  const saved = JSON.parse(JSON.stringify(a))
  assert.equal(recallCost(saved), 26)
  saved.cash = 25
  const before = structuredClone(saved)
  assert.equal(recall(saved), null)
  assert.deepEqual(saved, before)
  saved.cash++
  const member = saved.reserves[0]
  assert.equal(recall(saved), member)
  assert.equal(member.xp, 8)
  assert.equal(saved.cash, 20)
  assert.equal(recall(saved), null)
  for (let i = 0; i < 5; i++) assert.equal(upkeep(saved, false), 4)
  assert.equal(saved.cash, 0)
})

test('只有空余容量够用才能撤脚夫，指定成员不可被替换', () => {
  const a = team('porter', 'porter')
  a.reserveDuty = true
  a.cargo.coal = 5
  a.cargo.grain = 3
  const porter = a.units[3]
  assert.equal(standDown(a, { manual: true, index: 3 }), porter)
  assert.equal(a.capacity, 8)
  const before = structuredClone(a)
  assert.equal(standDown(a, { manual: true, index: 3 }), null)
  assert.deepEqual(a, before)
  assert.equal(recall(a), porter)
  assert.equal(a.capacity, 12)
  assert.deepEqual(a.cargo, before.cargo)
})

test('不能把队长、伤员、最后能行动的人或无效下标调入后备', () => {
  const a = team('guard')
  a.reserveDuty = true
  a.units[1].wounded = 2
  for (const index of [0, 1, -1, '2', 4]) {
    assert.equal(standDown(a, { manual: true, index }), null)
  }
  a.units[0].wounded = 1
  a.units[2].wounded = 1
  assert.equal(standDown(a), null)
  assert.equal(a.units.length, 4)
})

test('可点名归队，未指定的后备不动，关闭自动后不再自动归队', () => {
  const a = team('guard', 'scout')
  a.reserveDuty = true
  const first = standDown(a)
  const second = standDown(a)
  a.reserveDuty = false
  assert.equal(recall(a), null)
  assert.equal(recall(a, { manual: true, index: 2 }), null)
  assert.equal(recall(a, { manual: true, index: 0 }), first)
  assert.equal(a.reserves[0], second)
  assert.equal(a.reserves.length, 1)
})

test('非玩家队伍即使设置同名字段也不受玩家预备役影响', () => {
  for (const kind of ['guard', 'raider', 'merchant']) {
    const a = createCompany('other', '同行', 'gray', kind)
    a.reserveDuty = true
    a.reserves = [{ role: 'guard', xp: 3, wounded: 0 }]
    const before = structuredClone(a)
    assert.equal(standDown(a), null)
    assert.equal(recall(a, { manual: true }), null)
    assert.deepEqual(a, before)
  }
})
