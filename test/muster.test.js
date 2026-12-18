import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit, stats, upkeep } from '../src/company.js'
import { muster, payrollResponse, readyToReturn } from '../src/muster.js'

function group(kind = 'raider') {
  return createCompany('test', '测试队', 'gray', kind)
}

function night(a) {
  return payrollResponse(a, upkeep(a, false))
}

test('旧存档没有后备字段也能出勤，足薪会打断连续欠薪', () => {
  const a = JSON.parse(JSON.stringify(group()))
  assert.equal(readyToReturn(a), true)
  assert.equal(muster(a), null)
  a.cash = 2
  assert.equal(night(a), null)
  assert.equal(a.cash, 0)
  a.cash = 3
  assert.equal(night(a), null)
  assert.equal(night(a), null)
  assert.equal(a.units.length, 3)
  const saved = JSON.parse(JSON.stringify(a))
  saved.cash = 1
  const removed = night(saved)
  assert.equal(removed.role, 'guard')
  assert.equal(saved.reserves[0], removed)
  assert.deepEqual(saved.units.map((u) => u.role), ['guard', 'scout'])
  assert.equal(saved.cash, 0)
})

test('巡卫先保留卫士与斥候，连续欠薪每两夜撤一人，最后仍能行动', () => {
  const a = group('guard')
  a.cash = 0
  const veteran = a.units[1]
  veteran.xp = 25
  for (const role of ['guard', 'leader', 'scout']) {
    assert.equal(night(a), null)
    assert.equal(night(a).role, role)
  }
  for (let i = 0; i < 20; i++) assert.equal(night(a), null)
  assert.equal(stats(a).ready, 1)
  assert.equal(a.units[0], veteran)
  assert.equal(a.reserves.length, 3)
  a.cash = 12
  assert.equal(muster(a).role, 'scout')
  assert.equal(a.units.length, 2)
  assert.equal(a.cash, 6)
  assert.equal(readyToReturn(a), false)
})

test('伤员留队养伤，不能把唯一能走的人撤掉', () => {
  const a = group()
  a.cash = 0
  a.units[0].wounded = 3
  a.units[1].wounded = 3
  assert.equal(night(a), null)
  assert.equal(night(a), null)
  assert.equal(stats(a).wounded, 2)
  assert.equal(stats(a).ready, 1)
  assert.equal(a.reserves.length, 0)
  assert.equal(night(a).role, 'guard')
  assert.equal(stats(a).ready, 2)
})

test('带货脚夫保留，空载脚夫撤下与归队同步改变容量', () => {
  const a = group()
  assert.ok(recruit(a, 'porter'))
  a.cash = 0
  a.cargo.grain = 6
  night(a)
  assert.equal(night(a).role, 'guard')
  assert.equal(a.capacity, 8)
  assert.equal(a.cargo.grain, 6)
  a.cargo.grain = 0
  night(a)
  const porter = night(a)
  assert.equal(porter.role, 'porter')
  assert.equal(a.capacity, 4)
  a.cash = 15
  assert.equal(muster(a), porter)
  assert.equal(a.capacity, 8)
})

test('归队费以新人数保留三天薪饷，当晚起薪，五天薪饷才重返路上', () => {
  const a = group()
  for (const u of a.units) u.xp = 10
  a.cash = 0
  night(a)
  const removed = night(a)
  a.cash = 14
  assert.equal(readyToReturn(a), false)
  assert.equal(muster(a), null)
  assert.equal(a.cash, 14)
  a.cash += 1
  assert.equal(muster(a), removed)
  assert.equal(a.units.at(-1).xp, 10)
  assert.equal(a.cash, 9)
  assert.equal(night(a), null)
  assert.equal(a.cash, 6)
  a.cash = 14
  assert.equal(readyToReturn(a), false)
  a.cash++
  assert.equal(readyToReturn(a), true)
  assert.equal(muster(a), null)
  assert.equal(a.cash, 15)
})

test('多轮欠薪和归队不重置经验，不凭空补员，不给玩家和商人代办', () => {
  for (const kind of ['player', 'merchant']) {
    const a = group(kind)
    const before = structuredClone(a)
    payrollResponse(a, 0)
    payrollResponse(a, 0)
    assert.equal(muster(a), null)
    assert.equal(readyToReturn(a), false)
    assert.deepEqual(a, before)
  }
  const a = group('guard')
  const original = [...a.units]
  for (let i = 0; i < 10; i++) {
    a.cash = 0
    for (let day = 0; day < 6; day++) night(a)
    a.cash = 38
    for (let j = 0; j < 3; j++) assert.ok(muster(a))
    assert.equal(a.cash, 20)
    assert.equal(readyToReturn(a), true)
    assert.equal(a.units.length, original.length)
    for (const u of original) assert.ok(a.units.includes(u))
  }
})

test('只剩一人时，若每日确有一班五金差事就能恢复原编制', () => {
  for (const [kind, days, balance] of [['raider', 9, 16], ['guard', 18, 20]]) {
    const a = group(kind)
    const full = a.units.length
    a.cash = 0
    for (let d = 0; d < 6; d++) night(a)
    assert.equal(a.units.length, 1)
    for (let d = 1; d <= days; d++) {
      a.cash += 5
      muster(a)
      assert.equal(readyToReturn(a), d === days)
      if (d < days) night(a)
    }
    assert.equal(a.cash, balance)
    assert.equal(a.units.length, full)
  }
})
