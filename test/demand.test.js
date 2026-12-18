import test from 'node:test'
import assert from 'node:assert/strict'
import { forecastNeeds } from '../src/demand.js'
import { createMarkets, produce } from '../src/market.js'

const world = () => ({ tick: 0, markets: createMarkets(), actors: [] })

test('开局首缺按真实消费和炉料推演，不把收购目标差额当作缺货', () => {
  const rows = forecastNeeds(world())
  assert.deepEqual(
    rows.map((r) => [r.to, r.good, r.kind, r.first, r.missed]),
    [
      ['iron', 'grain', 'forge', 12, 5],
      ['fort', 'grain', 'resident', 16, 4],
      ['elm', 'tools', 'resident', 16, 2],
      ['gray', 'grain', 'resident', 20, 3],
    ],
  )
  assert.deepEqual(rows[0].deadlines, [12, 16, 20, 24, 28])
  assert.deepEqual(rows[2].deadlines, [16, 24])
})

test('收市当刻可赶上当夜，收市后再查只算下一个七夜', () => {
  const w = world()
  w.markets.gray.stock.grain = 0
  w.tick = 3
  const grain = (rows) => rows.find((r) => r.to === 'gray' && r.good === 'grain')
  const tonight = grain(forecastNeeds(w))
  assert.deepEqual(tonight.deadlines, [4, 8, 12, 16, 20, 24, 28])
  w.tick++
  assert.deepEqual(grain(forecastNeeds(w, w.tick)), tonight)
  w.markets.gray.stock.grain++
  produce(w.markets, 1)
  assert.equal(w.markets.gray.last.shortage.grain, 0)
  assert.deepEqual(grain(forecastNeeds(w)).deadlines, [8, 12, 16, 20, 24, 28, 32])
})

test('铁溪成品余位不足两件不报炉料短缺，居民仍按日历用药', () => {
  const w = world()
  const stock = w.markets.iron.stock
  Object.assign(stock, { tools: 14, coal: 0, grain: 0, herb: 0 })
  const iron = () => forecastNeeds(w).filter((r) => r.to === 'iron')
  assert.deepEqual(iron(), [
    { to: 'iron', good: 'herb', kind: 'resident', first: 24, missed: 1, incoming: 0, deadlines: [24] },
  ])
  stock.tools--
  const both = iron().filter((r) => r.kind === 'forge')
  assert.deepEqual(
    both.map((r) => [r.good, r.missed]),
    [
      ['grain', 7],
      ['coal', 7],
    ],
  )
  stock.coal++
  assert.deepEqual(
    iron().filter((r) => r.kind === 'forge'),
    [both[0]],
  )
  stock.grain++
  assert.equal(
    iron().some((r) => r.kind === 'forge'),
    false,
  )
})

test('在途只报商队实际装载的公售部分，不抵消预计缺口', () => {
  const w = world()
  const before = forecastNeeds(w)
  const cart = (n, freight = {}) => ({
    kind: 'merchant',
    cargo: { grain: n },
    freight: { to: 'iron', good: 'grain', ...freight },
  })
  w.actors = [
    cart(6, { depot: true, allocations: { us: 2, pack: 1 } }),
    cart(2, { depot: true }),
    cart(1, { allocations: { us: 4 } }),
    cart(0),
    cart(7, { good: 'herb' }),
    cart(8, { to: 'wheat' }),
    { ...cart(9), kind: 'player' },
  ]
  before[0].incoming = 4
  assert.deepEqual(forecastNeeds(w), before)
})

test('多日反复预测与实际日结吻合，不改库存、账目、历史或此前返回值', () => {
  const w = world()
  for (let day = 1; day <= 14; day++) {
    const snapshot = structuredClone(w)
    const rows = forecastNeeds(w)
    const expected = []
    const markets = structuredClone(w.markets)
    for (let night = day; night < day + 7; night++) {
      produce(markets, night)
      for (const [id, m] of Object.entries(markets))
        for (const [good, n] of Object.entries(m.last.shortage))
          if (n) expected.push([night * 4, id, good])
    }
    const actual = rows.flatMap((r) => r.deadlines.map((t) => [t, r.to, r.good]))
    assert.deepEqual(actual.sort(), expected.sort())
    assert.deepEqual(w, snapshot)
    rows[0].deadlines.length = 0
    assert.ok(forecastNeeds(w)[0].deadlines.length)
    produce(w.markets, day)
    w.tick += 4
  }
})
