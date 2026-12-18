import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany } from '../src/company.js'
import { createMarkets, produce, quote } from '../src/market.js'
import { invest, reviewRivals } from '../src/invest.js'

const note = () => {}

function setup() {
  const a = createCompany('cart', '商队', 'gray', 'merchant')
  a.cash = 184
  const markets = createMarkets()
  markets.gray.history = [{ day: 1, consumed: { grain: 1 }, shortage: {} }]
  return { a, w: { markets, tick: 4, actors: [a] } }
}

test('开仓与注资分占两刻，开仓费归市场，随队现金与仓款分别计算', () => {
  const { a, w } = setup()
  assert.ok(invest(w, a, note))
  const d = w.rivals.cart
  assert.equal(a.busy, true)
  assert.equal(d.owner, a.id)
  assert.equal(d.to, a.pos)
  assert.deepEqual([a.cash, w.markets.gray.cash, d.cash, d.funded], [160, 144, 0, 0])
  const peak = quote({ target: w.markets.gray.target, stock: { grain: 0 } }, 'grain').sell
  assert.deepEqual([d.good, d.bid, d.floor, d.keep], ['grain', peak - 4, peak - 2, 40])
  assert.deepEqual([d.openedAt, d.reviewedAt, d.bought, d.sold], [4, 4, 0, 0])
  a.busy = false
  w.tick++
  assert.ok(invest(w, a, note))
  assert.equal(a.busy, true)
  assert.deepEqual([a.cash, d.cash, d.funded], [120, 40, 40])
  a.cash = 300
  assert.equal(invest(w, a, assert.fail), false)
  assert.equal(d.funded, 40)
})

test('确有近期需求和低价源才开仓，在途货够七日用量则跳过', () => {
  for (const change of [
    (w) => {
      w.investment = false
    },
    (_, a) => {
      a.cash = 183
    },
    (_, a) => {
      a.cargo.grain = 1
    },
    (_, a) => {
      a.kind = 'player'
    },
    (_, a) => {
      a.recovering = true
    },
    (_, a) => {
      a.pos = 'gray-iron-1'
    },
    (w) => {
      w.markets.gray.history.push(...Array.from({ length: 7 }, () => ({})))
    },
    (w) => {
      for (const m of Object.values(w.markets)) m.stock.grain = m.target.grain
    },
    (w) => {
      const other = createCompany('pack', '同行', 'wheat', 'merchant')
      other.freight = { to: 'gray', good: 'grain' }
      other.cargo.grain = 5
      w.actors.push(other)
    },
  ]) {
    const { a, w } = setup()
    change(w, a)
    const before = structuredClone(w)
    assert.equal(invest(w, a, assert.fail), false)
    assert.deepEqual(w, before)
  }
})

test('不同地点按最近供需选货，旧档只记录短缺也能开仓', () => {
  const { a, w } = setup()
  w.markets.gray.stock.herb = 0
  w.markets.gray.history.push({ day: 2, shortage: { herb: 1 } })
  assert.ok(invest(w, a, note))
  assert.equal(w.rivals.cart.good, 'herb')
  const other = createCompany('pack', '同行', 'fort', 'merchant')
  other.cash = 200
  w.actors.push(other)
  w.markets.fort.history = [{ day: 1, shortage: { coal: 1 } }]
  assert.ok(invest(w, other, note))
  assert.equal(w.rivals.pack.good, 'coal')
  assert.equal(w.rivals.pack.to, 'fort')
  assert.equal(w.rivals.cart.to, 'gray')
  a.pos = 'fort'
  a.cash = 1000
  assert.equal(invest(w, a, assert.fail), false)
  assert.equal(w.rivals.cart.cash, 0)
  assert.equal(w.rivals.pack.cash, 0)
})

test('夜间发薪后允许部分注资，后续只补自家缺款仓，累计最多八十', () => {
  const { a, w } = setup()
  invest(w, a, note)
  const d = w.rivals.cart
  w.tick++
  a.cash -= 3
  assert.ok(invest(w, a, note))
  assert.deepEqual([d.funded, d.cash, a.cash], [37, 37, 120])
  d.cash = 0
  assert.equal(invest(w, a, assert.fail), false)
  a.cash = 300
  w.tick++
  assert.ok(invest(w, a, note))
  assert.deepEqual([d.funded, d.cash, a.cash], [77, 40, 260])
  d.cash = 0
  assert.equal(invest(w, a, assert.fail), false)
  d.cash = d.bid - 3
  assert.ok(invest(w, a, note))
  assert.equal(d.funded, 80)
  d.cash = 0
  assert.equal(invest(w, a, assert.fail), false)
})

test('满七日才调价，滞销停收，下一周清库后恢复收货，读档不重复调整', () => {
  const { a, w } = setup()
  invest(w, a, note)
  const d = w.rivals.cart
  const { bid, floor } = d
  d.bought = 2
  d.cargo.grain = 2
  for (let day = 2; day <= 8; day++) {
    w.tick = day * 4
    produce(w.markets, day)
    if (day < 8) reviewRivals(w, assert.fail)
  }
  assert.equal(d.reviewedAt, 4)
  const saved = JSON.parse(JSON.stringify(w))
  for (const world of [w, saved]) {
    const shop = world.rivals.cart
    reviewRivals(world, note)
    assert.deepEqual([shop.reviewedAt, shop.bid, shop.floor], [32, 0, floor - 1])
    assert.equal(shop.cargo.grain, 2)
    assert.equal(shop.cash, 0)
    reviewRivals(world, assert.fail)
    shop.sold = 2
    shop.cargo.grain = 0
    world.tick += 28
    reviewRivals(world, note)
    assert.deepEqual([shop.reviewedAt, shop.bid, shop.floor], [60, bid + 1, floor])
    assert.equal(world.actors[0].cash, 160)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(w)), saved)
})
