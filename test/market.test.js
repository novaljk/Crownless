import test from 'node:test'
import assert from 'node:assert/strict'
import { createMarkets, goods, produce, quote, trade } from '../src/market.js'

function caravan() {
  return { cash: 90, capacity: 4, cargo: { grain: 0, coal: 0, tools: 0, herb: 0 } }
}

test('白麦四份粮实际进货20金，铁溪逐份降价，同行只剩两份销路', () => {
  const { wheat, iron } = createMarkets()
  const first = caravan(),
    second = caravan()
  const totalCash = () => wheat.cash + iron.cash + first.cash + second.cash
  const initial = totalCash()
  for (const actor of [first, second]) {
    for (let i = 0; i < 4; i++) assert.ok(trade(wheat, actor, 'grain', 'buy'))
    assert.equal(trade(wheat, actor, 'coal', 'buy'), false)
  }
  assert.equal(first.cash, 70)
  const before = quote(iron, 'grain').sell
  for (let i = 0; i < 4; i++) assert.ok(trade(iron, first, 'grain', 'sell'))
  assert.equal(first.cash, 110)
  assert.ok(quote(iron, 'grain').sell < before)
  while (trade(iron, second, 'grain', 'sell')) {}
  assert.equal(second.cargo.grain, 2)
  assert.equal(iron.stock.grain, 8)
  assert.equal(wheat.stock.grain, 6)
  assert.equal(totalCash(), initial)
  assert.equal(createMarkets().wheat.stock.grain, 14)
})

test('所有物品、库存档位和聚落同地倒手均亏，满仓拒收', () => {
  for (const market of Object.values(createMarkets())) {
    for (const good of Object.keys(goods)) {
      for (let n = 1; n <= 3 * market.target[good]; n++) {
        const actor = caravan()
        market.stock[good] = n
        for (const price of Object.values(quote(market, good))) {
          assert.ok(Number.isInteger(price) && price > 0)
        }
        assert.ok(trade(market, actor, good, 'buy'))
        const sold = trade(market, actor, good, 'sell')
        assert.equal(sold, n <= market.target[good])
        if (sold) assert.equal(actor.cash, 88)
      }
    }
  }
})

test('余额、货源或持货不足时交易无副作用', () => {
  const { gray } = createMarkets()
  const actor = caravan()
  function reject(good, side) {
    const before = structuredClone({ gray, actor })
    assert.equal(trade(gray, actor, good, side), false)
    assert.deepEqual({ gray, actor }, before)
  }
  reject('grain', 'sell')
  reject('grain', 'gift')
  reject('unknown', 'buy')
  gray.stock.coal = 0
  reject('coal', 'buy')
  actor.cash = quote(gray, 'grain').buy - 1
  reject('grain', 'buy')
  actor.cargo.grain = 1
  gray.cash = quote(gray, 'grain').sell - 1
  reject('grain', 'sell')
})

test('同一起点断粮停炉，送粮恢复一炉，断炭时留粮，库满时不扣料', () => {
  const idle = createMarkets(),
    supplied = createMarkets()
  const actor = caravan()
  for (let day = 1; day <= 2; day++) {
    produce(idle, day)
    produce(supplied, day)
  }
  const { wheat, iron } = supplied
  for (let i = 0; i < 2; i++) {
    assert.ok(trade(wheat, actor, 'grain', 'buy'))
    assert.ok(trade(iron, actor, 'grain', 'sell'))
  }
  produce(idle, 3)
  produce(supplied, 3)
  assert.equal(idle.iron.last.shortage.grain, 1)
  assert.equal(idle.iron.stock.coal, 1)
  assert.equal(iron.stock.tools - idle.iron.stock.tools, 2)
  assert.equal(iron.last.forged, 2)
  produce(supplied, 4)
  assert.equal(iron.last.forged, 0)
  assert.equal(iron.stock.grain, 1)
  assert.ok(trade(iron, actor, 'tools', 'buy'))
  assert.ok(trade(iron, actor, 'tools', 'buy'))
  produce(supplied, 5)
  assert.equal(iron.last.shortage.coal, 1)
  assert.equal(iron.stock.grain, 1)
})

test('365日无人干预，货与钱逐项守恒，缺货不自动恢复，供应地限产', () => {
  const markets = createMarkets()
  markets.gray.cash = 0
  for (let day = 1; day <= 365; day++) {
    const before = structuredClone(markets)
    produce(markets, day)
    for (const [id, { stock, target, cash, last }] of Object.entries(markets)) {
      assert.equal(last.day, day)
      assert.equal(cash, before[id].cash + last.income - last.expense)
      assert.ok(cash > 0 && cash < 200)
      for (const good of Object.keys(goods)) {
        assert.equal(stock[good], before[id].stock[good] + last.produced[good] - last.consumed[good])
        assert.ok(stock[good] >= 0 && stock[good] <= 3 * target[good])
      }
    }
  }
  assert.equal(markets.wheat.stock.grain, 18)
  assert.equal(markets.wheat.last.produced.grain, 0)
  assert.equal(markets.gray.stock.grain, 0)
  assert.equal(markets.gray.last.shortage.grain, 1)
  assert.equal(markets.iron.stock.tools, 13)
})
