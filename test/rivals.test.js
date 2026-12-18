import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, tick, command, proposal } from '../src/world.js'
import { newDepot, settleDepots } from '../src/depot.js'
import { closeAccounts, recentAccounts } from '../src/accounts.js'
import { marketTurn } from '../src/freight.js'
import { depotPanel } from '../src/depot-view.js'

test('a remote offer allows a real trip even when the public market in that city is full', () => {
  const { w, p, local, cart, pack } = setup()
  local.stock.grain = 8
  p.pos = 'wheat'
  const buy = { to: 'gray', good: 'grain' }
  assert.equal(proposal(w, p, buy), null)
  const direct = { ...buy, privateSale: true }
  assert.equal(proposal(w, p, direct).count, 4)
  const panel = depotPanel(w, p, 'gray', 'grain', (label, act, id) => act + ' ' + id)
  assert.match(panel, /supply gray:grain:private/)
  assert.ok(command(w, { type: 'supply', ...direct }))
  tick(w)
  assert.equal(p.cargo.grain, 4)
  assert.equal(cart.bought + pack.bought, 0)
  tick(w)
  assert.equal(p.pos, 'gray-wheat-1')
  tick(w)
  assert.equal(cart.bought + pack.bought, 0)
  tick(w)
  assert.equal(cart.bought + pack.bought, 4)
  assert.equal(w.totals.supplied, 0)
  assert.equal(p.mode, 'rest')
  assert.equal(p.cash, 90 - 20 + 38 - 3)
})

test('a patrol can sell only its recovered share to the warehouse selected in its quote', () => {
  const { w, p, cart, local } = setup()
  local.stock.grain = 8
  p.cargo.grain = 3
  p.mode = 'patrol'
  p.salvage = { grain: 2, coal: 0, herb: 0, tools: 0 }
  tick(w)
  assert.equal(cart.bought, 2)
  assert.equal(cart.paidPlayer, 20)
  assert.equal(p.cash, 110)
  assert.equal(p.cargo.grain, 1)
  assert.equal(p.salvage, null)
  assert.equal(p.mode, 'patrol')
  assert.equal(local.stock.grain, 8)
})

function setup() {
  const w = createWorld()
  const [p, m, b] = w.actors
  w.actors = [p, m, b]
  m.mode = b.mode = 'rest'
  const shop = (owner, bid, cash) => ({
    ...newDepot('grain'),
    owner,
    to: 'gray',
    bid,
    cash,
    reviewedAt: 0,
  })
  w.rivals = { cart: shop(m.id, 10, 20), pack: shop(b.id, 9, 18) }
  w.depots = { gray: { ...newDepot('grain'), bid: 18, cash: 90 } }
  return {
    p,
    m,
    b,
    w,
    local: w.markets.gray,
    cart: w.rivals.cart,
    pack: w.rivals.pack,
    own: w.depots.gray,
  }
}

test('a mixed buyer quote pays the market tie first, splits the rest and excludes own cash', () => {
  const { w, p, local, cart, pack, own } = setup()
  p.cargo.grain = 4
  p.mode = 'trade'
  p.freight = { to: 'gray', from: 'wheat', good: 'grain', unitCost: 5 }
  const copy = structuredClone(w)
  const d = proposal(w, p)
  assert.deepEqual(w, copy)
  assert.equal(d.revenue, 39)
  assert.equal(d.depotCount, 2)
  assert.deepEqual(d.allocations, { cart: 2 })
  tick(w)
  assert.deepEqual([p.cash, p.cargo.grain, cart.cash, cart.cargo.grain], [129, 0, 0, 2])
  assert.deepEqual([local.stock.grain, own.cash, pack.cash], [6, 90, 18])
  assert.equal(cart.paidPlayer, 20)
  assert.equal(w.totals.playerSales, 4)
})

test('sales split over two private bidders and preserve public resupply semantics', () => {
  for (const kind of ['trade', 'supply', 'reserve']) {
    const { w, p, local, cart, pack } = setup()
    local.stock.grain = 7
    p.cargo.grain = 4
    p.mode = kind === 'reserve' ? 'patrol' : kind
    const job = { to: 'gray', good: 'grain' }
    if (kind === 'reserve') p.errand = { ...job, phase: 'deliver' }
    if (kind === 'supply') p.job = job
    tick(w)
    const market = kind !== 'trade'
    assert.equal(p.cargo.grain, market ? 3 : 0)
    assert.equal(local.stock.grain, market ? 8 : 7)
    assert.equal(cart.paidPlayer, market ? 0 : 20)
    assert.equal(pack.paidPlayer, market ? 0 : 18)
    assert.equal(w.totals.supplied, kind === 'reserve' ? 1 : 0)
    assert.equal(p.cash, market ? 97 : 128)
  }
})

test('a named sale binds the town, buyer, floor and lot; missed goods never silently change hands', () => {
  for (const outcome of ['lower', 'limited', 'higher']) {
    const { w, p, cart, local, own } = setup()
    p.cargo.grain = 4
    p.secured = { good: 'grain', count: 4 }
    const sale = { type: 'sellRival', to: 'gray', id: 'cart', good: 'grain', bid: 10, count: 2 }
    assert.equal(command(w, { ...sale, id: 'us' }), false)
    assert.equal(command(w, { ...sale, to: 'wheat' }), false)
    assert.equal(command(w, { ...sale, count: 1.5 }), false)
    assert.ok(command(w, sale))
    if (outcome === 'lower') cart.bid = 9
    if (outcome === 'limited') cart.cash = 10
    if (outcome === 'higher') {
      cart.bid = 11
      cart.cash = 99
    }
    const saved = JSON.parse(JSON.stringify(w))
    tick(w)
    tick(saved)
    assert.deepEqual(JSON.parse(JSON.stringify(w)), saved)
    const n = outcome === 'lower' ? 0 : outcome === 'limited' ? 1 : 2
    assert.equal(cart.fromPlayer, n)
    assert.equal(p.cash, 90 + n * cart.bid)
    assert.equal(p.secured.count, 4 - n)
    assert.equal(own.cash, 90)
    assert.equal(local.stock.grain, 4)
    assert.equal(w.totals.supplied, 0)
    assert.equal(p.mode, 'rest')
  }
})

test('a merchant never pays itself even when its own offer is the highest in town', () => {
  const { w, m, cart, own, pack, local } = setup()
  cart.bid = 24
  cart.cash = 240
  m.pos = 'gray'
  m.cargo.grain = 5
  m.freight = { to: 'gray', from: 'wheat', good: 'grain', unitCost: 5 }
  local.stock.grain = 8
  own.cash = 36
  marketTurn(w, m, () => {}, assert.fail)
  assert.equal(cart.bought, 0)
  assert.equal(own.bought, 2)
  assert.equal(pack.bought, 2)
  assert.equal(m.cargo.grain, 1)
  assert.equal(m.cash, 144)
})

test('a city rotates equal sellers without touching other owners’ payroll or the player accounts', () => {
  const { w, p, m, b, cart, pack, own, local } = setup()
  m.pos = 'gray'
  for (const d of [cart, pack, own]) {
    d.cash = 40
    d.cargo.grain = 3
    d.keep = 40
    d.floor = 7
  }
  closeAccounts(w, p)
  for (let day = 1; day <= 3; day++) {
    w.tick = day * 4
    local.stock.grain = 7
    settleDepots(w, () => {})
  }
  assert.deepEqual([own.sold, cart.sold, pack.sold], [1, 1, 1])
  assert.deepEqual([p.cash, m.cash, b.cash], [97, 97, 90])
  assert.deepEqual([own.cash, cart.cash, pack.cash], [40, 40, 47])
  closeAccounts(w, p)
  assert.equal(recentAccounts(w).cash, 7)
})
