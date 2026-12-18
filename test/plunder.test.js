import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany } from '../src/company.js'
import { plunderPlan, transferCargo } from '../src/plunder.js'

function pair() {
  const from = createCompany('cart', '商队', 'gray-iron-1', 'merchant')
  const to = createCompany('foe', '山匪', from.pos, 'raider')
  from.cargo = { grain: 1, coal: 2, tools: 2, herb: 1 }
  from.freight = { from: 'iron', to: 'gray', good: 'tools', loadedAt: 5 }
  return [from, to]
}

test('预览按基价逐份排序，不改库存；实际交割只移动预览中的货物', () => {
  const [from, to] = pair()
  to.capacity = 8
  from.job = { to: 'gray', good: 'tools' }
  from.errand = { phase: 'deliver', good: 'tools' }
  to.freight = { to: 'iron', good: 'grain', loadedAt: 3 }
  to.cargo.grain = 1
  const before = structuredClone([from, to])
  const plan = plunderPlan(from, to)
  assert.deepEqual(plan, ['tools', 'tools'])
  assert.deepEqual(plunderPlan(from, to, 8), ['tools', 'tools', 'herb', 'coal', 'coal', 'grain'])
  assert.deepEqual([from, to], before)
  assert.deepEqual(transferCargo(from, to), plan)
  before[0].cargo.tools = 0
  before[0].freight = null
  before[1].cargo.tools = 2
  assert.deepEqual([from, to], before)
})

test('混装按剩余容量转移，运单对应的最后一件被拿走才失效', () => {
  const [from, to] = pair()
  to.cargo.grain = 2
  to.cargo.herb = 1
  const freight = from.freight
  assert.deepEqual(transferCargo(from, to), ['tools'])
  assert.equal(from.freight, freight)
  assert.deepEqual(transferCargo(from, to), [])
  assert.equal(from.cargo.tools, 1)
  to.capacity++
  assert.deepEqual(transferCargo(from, to), ['tools'])
  assert.equal(from.freight, null)
  assert.equal(from.cargo.grain, 1)
})

test('追缴以现货为限，玩家和巡卫都不能从空包里再取一次', () => {
  for (const kind of ['player', 'guard']) {
    const [cart, foe] = pair()
    const ally = createCompany('ally', '追兵', cart.pos, kind)
    assert.deepEqual(transferCargo(cart, foe, 3), ['tools', 'tools', 'herb'])
    assert.deepEqual(transferCargo(foe, ally, 4), ['tools', 'tools', 'herb'])
    assert.deepEqual(transferCargo(foe, ally), [])
    assert.deepEqual(foe.cargo, { grain: 0, coal: 0, tools: 0, herb: 0 })
    assert.deepEqual(ally.cargo, { grain: 0, coal: 0, tools: 2, herb: 1 })
  }
})

test('旧存档可缺空货格和运单，非贸易物品占用空间且不参与掠夺', () => {
  const from = { cargo: { grain: 2, tools: 1, keepsake: 1 } }
  const to = { capacity: 3, cargo: { keepsake: 1 } }
  assert.deepEqual(transferCargo(from, to, 5), ['tools', 'grain'])
  assert.deepEqual(to.cargo, { keepsake: 1, tools: 1, grain: 1 })
  assert.deepEqual(from.cargo, { grain: 1, tools: 0, keepsake: 1 })
  const empty = { capacity: 4 }
  assert.deepEqual(plunderPlan(from, empty), ['grain'])
  assert.equal(empty.cargo, undefined)
  assert.deepEqual(transferCargo(from, empty), ['grain'])
  assert.equal(empty.cargo.grain, 1)
  assert.deepEqual(transferCargo(from, empty), [])
  assert.equal(from.cargo.keepsake, 1)
})

test('无效上限、共享货舱或容量不足均不改变队伍与原运单', () => {
  const [a, b] = pair()
  const before = structuredClone([a, b])
  for (const limit of [0, -1, 1.5, Infinity, NaN]) assert.deepEqual(transferCargo(a, b, limit), [])
  assert.deepEqual(transferCargo(a, a), [])
  assert.deepEqual(transferCargo(a, { ...a }), [])
  assert.deepEqual(transferCargo(a, { capacity: 1, cargo: { grain: 2 } }), [])
  assert.deepEqual(transferCargo(a, {}), [])
  assert.deepEqual(transferCargo({}, b), [])
  assert.deepEqual([a, b], before)
})
