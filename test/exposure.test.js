import test from 'node:test'
import assert from 'node:assert/strict'
import { compareExposure, exposure } from '../src/exposure.js'
import { base } from '../src/market.js'
import { createWorld, tick } from '../src/world.js'

function encounter() {
  const w = createWorld()
  const cart = w.actors.find((a) => a.id === 'cart')
  const enemy = w.actors.find((a) => a.id === 'outlaws')
  // Both will remain in place this tick. The final sorting tick permits combat.
  cart.pos = enemy.pos = 'gray-fort-2'
  cart.stall = enemy.sorting = 1
  cart.cargo.tools = cart.cargo.herb = 2
  cart.secured = { good: 'tools', count: 1 }
  return { w, cart, enemy }
}

test('混装和部分加固按基价估算，不计现钱与市价，逐件对应本刻真实转移', () => {
  const { w, cart, enemy } = encounter()
  w.markets.gray.stock.tools = 0
  const before = structuredClone(w)
  const risk = exposure(w, cart, enemy)
  assert.deepEqual(risk, {
    id: cart.id,
    name: cart.name,
    items: ['tools', 'herb'],
    value: base.tools + base.herb,
  })
  assert.deepEqual(w, before)
  tick(w)
  assert.equal(w.totals.merchantLosses, 1)
  assert.equal(w.totals.merchantStolen, risk.items.length)
  assert.deepEqual(enemy.cargo, { grain: 0, coal: 0, tools: 1, herb: 1 })
  assert.deepEqual(cart.cargo, { grain: 0, coal: 0, tools: 1, herb: 1 })
  assert.deepEqual(cart.secured, { good: 'tools', count: 1 })
})

test('匪队已有货物占用容量，空位不足时只损失能装走的件数', () => {
  for (const free of [0, 1, 2]) {
    const { w, cart, enemy } = encounter()
    enemy.cargo.grain = enemy.capacity - free
    const risk = exposure(w, cart, enemy)
    assert.deepEqual(risk.items, ['tools', 'herb'].slice(0, free))
    assert.equal(
      risk.value,
      risk.items.reduce((n, key) => n + base[key], 0),
    )
    tick(w)
    assert.equal(w.totals.merchantStolen, free)
    assert.equal(enemy.cargo.tools, Number(free >= 1))
    assert.equal(enemy.cargo.herb, Number(free === 2))
  }
})

test('关闭劫货或全批加固均不产生货损，败仗仍然发生', () => {
  for (const enabled of [true, false]) {
    const { w, cart, enemy } = encounter()
    w.plunder = enabled
    if (enabled) {
      cart.cargo.herb = 0
      cart.secured.count = 2
    }
    const before = { ...cart.cargo }
    const risk = exposure(w, cart, enemy)
    assert.equal(risk.value, 0)
    assert.deepEqual(risk.items, [])
    tick(w)
    assert.equal(w.totals.merchantLosses, 1)
    assert.equal(w.totals.merchantStolen, 0)
    assert.deepEqual(cart.cargo, before)
  }
})

test('旧档缺少开关及空货格时按现货估算，不引用未来运单', () => {
  const cart = { id: 'wagon', name: '商车', cargo: { coal: 3 }, freight: { good: 'tools' } }
  const enemy = { capacity: 4 }
  const risk = exposure({}, cart, enemy)
  assert.deepEqual(risk.items, ['coal', 'coal'])
  assert.equal(risk.value, base.coal * 2)
  assert.equal(enemy.cargo, undefined)
  delete cart.cargo
  assert.equal(exposure({}, cart, enemy).value, 0)
})

test('同匪同时威胁两车时单车估值不能相加，先交战的车损失与自身预估一致', () => {
  const { w, cart, enemy } = encounter()
  const other = w.actors.find((a) => a.id === 'pack')
  other.pos = cart.pos
  other.stall = 1
  other.cargo.grain = 2
  const risks = [cart, other].map((m) => exposure(w, m, enemy))
  tick(w)
  assert.equal(w.totals.merchantLosses, 1)
  assert.equal(w.totals.merchantStolen, 2)
  const victim = cart.cooldown ? 0 : 1
  for (const [good, count] of Object.entries(enemy.cargo))
    assert.equal(count, risks[victim].items.filter((key) => key === good).length)
})

test('多车先比可能损失的货值，再比件数，最后按稳定标识排序', () => {
  // Synthetic equal-value lots exercise the tie even if market prices change.
  const lots = [
    { id: 'b', value: 20, items: ['coal', 'coal'] },
    { id: 'c', value: 24, items: ['herb', 'herb'] },
    { id: 'a', value: 20, items: ['coal', 'coal'] },
    { id: 'd', value: 20, items: ['tools'] },
  ]
  for (const rows of [lots.slice(), lots.slice().reverse()])
    assert.deepEqual(
      rows.sort(compareExposure).map((r) => r.id),
      ['c', 'a', 'b', 'd'],
    )
})
