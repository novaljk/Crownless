import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany } from '../src/company.js'
import { createMarkets } from '../src/market.js'
import { acceptShipment, depotIssue, executeDepot, opening, settleDepots } from '../src/depot.js'

function setup() {
  const a = createCompany('us', '战团', 'gray', 'player')
  const cart = createCompany('cart', '商队', 'gray', 'merchant')
  const w = { actors: [cart, a], markets: createMarkets(), totals: { sold: 5 } }
  const cmd = (action, options) => ({ type: 'depot', action, to: 'gray', ...options })
  const run = (action, options) => {
    const order = cmd(action, options)
    assert.equal(depotIssue(w, a, order), '')
    assert.ok(executeDepot(w, a, order))
  }
  const reject = (action, options) => {
    const order = cmd(action, options)
    const before = structuredClone(w)
    const reason = depotIssue(w, a, order)
    assert.ok(reason)
    assert.equal(executeDepot(w, a, order), reason)
    assert.deepEqual(w, before)
  }
  return { w, a, cart, run, reject, cmd }
}

test('旧档可在本地开仓，开仓费归当地，预览与失败命令均不扣钱', () => {
  const { w, a, run, reject, cmd } = setup()
  const order = cmd('open', { good: 'coal' })
  const before = structuredClone(w)
  settleDepots(w, assert.fail)
  assert.equal(depotIssue(w, a, order), '')
  assert.deepEqual(w, before)
  reject('open', { good: '__proto__' })
  reject('open', { good: 'coal', to: 'iron' })
  reject('open', { good: 'coal', to: 'constructor' })
  reject('policy', { bid: 10 })
  a.cash = opening - 1
  const short = structuredClone(w)
  assert.ok(executeDepot(w, a, order))
  assert.deepEqual(w, short)
  a.cash++
  run('open', { good: 'coal' })
  assert.equal(a.cash, 0)
  assert.equal(w.markets.gray.cash, 144)
  assert.equal(w.depots.gray.capacity, 8)
  assert.deepEqual(w.depots.gray.cargo, { grain: 0, coal: 0, tools: 0, herb: 0 })
  reject('open', { good: 'herb' })
})

test('注资每次最多四十，伤员照留四晚薪，提现全取，不能远程搬钱搬货', () => {
  const { a, w, run, reject } = setup()
  run('open', { good: 'grain' })
  const d = w.depots.gray
  a.units[0].wounded = 2
  run('fund')
  assert.deepEqual([a.cash, d.cash], [26, 40])
  run('fund')
  assert.deepEqual([a.cash, d.cash], [12, 54])
  reject('fund')
  a.pos = 'iron'
  for (const action of ['store', 'take', 'draw', 'fund']) reject(action)
  run('policy', { bid: 24, floor: 1 })
  assert.deepEqual([d.bid, d.floor, d.cash], [24, 1, 54])
  a.pos = 'gray'
  run('draw')
  assert.deepEqual([a.cash, d.cash], [66, 0])
  reject('draw')
})

test('存取按货仓和战团混装余位限量，加固只跟随剩下的同批货', () => {
  const { a, w, run, reject } = setup()
  run('open', { good: 'tools' })
  const d = w.depots.gray
  d.cargo.tools = 6
  a.cargo.grain = 1
  a.cargo.tools = 3
  a.secured = { good: 'tools', count: 3 }
  reject('store', { good: 'grain' })
  run('store')
  assert.deepEqual([a.cargo.tools, d.cargo.tools, a.secured.count], [1, 8, 1])
  reject('store')
  run('take')
  assert.deepEqual([a.cargo.tools, d.cargo.tools, a.secured.count], [3, 6, 1])
  reject('take')
  d.cargo.tools = 5
  run('store')
  assert.equal(a.secured, null)
  assert.deepEqual([a.cargo.tools, a.cargo.grain, d.cargo.tools], [0, 1, 8])
  reject('store')
})

test('空仓可远程改货种，存货锁定货种，报价含边界并拒绝非法输入', () => {
  const { w, a, run, reject } = setup()
  run('open', { good: 'coal' })
  const d = w.depots.gray
  a.pos = 'gray-iron-1'
  for (const bid of [-1, 1.5, 25, '5', null, NaN]) {
    reject('policy', { bid })
    reject('policy', { floor: bid })
  }
  run('policy', { bid: 1, floor: 24 })
  run('policy', { bid: 0 })
  assert.deepEqual([d.bid, d.floor], [0, 24])
  run('policy', { good: 'herb', bid: 7 })
  assert.deepEqual([d.good, d.bid, d.floor], ['herb', 7, 0])
  d.cargo.herb = 1
  reject('policy', { good: 'grain', bid: 9 })
  run('policy', { floor: 0 })
  settleDepots(w, assert.fail)
  assert.equal(d.cargo.herb, 1)
})

test('只向商队按当前出价收一份，未付款、满仓或无货时不改动双方', () => {
  const { w, a, cart, run } = setup()
  run('open', { good: 'herb' })
  const d = w.depots.gray
  const refused = (seller, good) => {
    const before = structuredClone([d, seller])
    assert.equal(acceptShipment(d, seller, good), false)
    assert.deepEqual([d, seller], before)
  }
  cart.cargo.herb = 3
  cart.cargo.grain = 1
  cart.secured = { good: 'herb', count: 3 }
  run('fund')
  refused(cart, 'herb')
  run('policy', { bid: 20 })
  a.cargo.herb = 1
  refused(a, 'herb')
  refused(cart, 'grain')
  assert.ok(acceptShipment(d, cart, 'herb'))
  assert.equal(cart.secured.count, 2)
  assert.ok(acceptShipment(d, cart, 'herb'))
  assert.deepEqual([d.cash, d.bought, d.spent, cart.cash], [0, 2, 40, 130])
  assert.deepEqual([d.cargo.herb, cart.cargo.herb], [2, 1])
  refused(cart, 'herb')
  d.cash = 40
  d.cargo.herb = 8
  refused(cart, 'herb')
  d.cargo.herb = 7
  assert.ok(acceptShipment(d, cart, 'herb'))
  assert.equal(cart.secured, null)
  d.cargo.herb = 1
  refused(cart, 'herb')
})

test('多地同货各自交割，仓款留在当地，不能用另一座仓的现钱收货', () => {
  const { w, a, cart, run } = setup()
  run('open', { good: 'grain' })
  run('policy', { bid: 5, floor: 9 })
  run('fund')
  a.pos = 'iron'
  run('open', { to: 'iron', good: 'grain' })
  run('policy', { to: 'iron', bid: 5, floor: 9 })
  const { gray, iron } = w.depots
  cart.cargo.grain = 1
  assert.ok(acceptShipment(gray, cart, 'grain'))
  assert.equal(iron.cargo.grain, 0)
  cart.pos = 'iron'
  cart.cargo.grain = 1
  assert.equal(acceptShipment(iron, cart, 'grain'), false)
  a.cargo.grain = 1
  run('store', { to: 'iron' })
  const logs = []
  settleDepots(w, (_, text) => logs.push(text))
  assert.equal(logs.length, 2)
  assert.deepEqual([gray.cash, gray.earned, iron.cash, iron.earned], [45, 10, 11, 11])
  assert.deepEqual([gray.cargo.grain, iron.cargo.grain, cart.cargo.grain], [0, 0, 1])
})

test('当晚按每份现价出售，跌破底价、雇主无钱或需求满足即停，买卖分账', () => {
  const { w, a, cart, run } = setup()
  run('open', { good: 'grain' })
  const d = w.depots.gray
  const m = w.markets.gray
  run('fund')
  run('policy', { bid: 6, floor: 9 })
  cart.cargo.grain = 5
  for (let i = 0; i < 5; i++) assert.ok(acceptShipment(d, cart, 'grain'))
  const logs = []
  const note = (world, text, owner) => {
    assert.equal(world, w)
    assert.equal(owner, a)
    logs.push(text)
  }
  settleDepots(w, note)
  // 灰石粮食从四份起，依次出价 10、9、8、7。
  assert.deepEqual([m.stock.grain, m.cash, d.cargo.grain, d.cash], [6, 125, 3, 29])
  assert.deepEqual([d.bought, d.spent, d.sold, d.earned], [5, 30, 2, 19])
  assert.equal(logs.length, 1)
  assert.match(logs[0], /19 G/)
  settleDepots(w, assert.fail)
  run('policy', { floor: 1 })
  m.cash = 8
  settleDepots(w, note)
  assert.deepEqual([m.cash, d.sold, d.earned], [0, 3, 27])
  m.cash = 100
  settleDepots(w, note)
  assert.deepEqual([m.cash, d.sold, d.earned, d.cargo.grain], [93, 4, 34, 1])
  assert.deepEqual(w.totals, { sold: 5 })
  assert.equal(a.cash, 26)
})
