import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick, proposal } from '../src/world.js'
import { executeDepot } from '../src/depot.js'
import { contractOffer } from '../src/contracts.js'
import { createClock, sync } from '../src/clock.js'

function setup(bid = 9) {
  const w = createWorld()
  const [p, m, other, , r] = w.actors
  w.actors = [p, m]
  for (const action of ['open', 'fund', 'policy']) {
    executeDepot(w, p, { type: 'depot', to: 'gray', good: 'grain', action, bid, floor: 0 })
  }
  return { w, p, m, other, r, d: w.depots.gray }
}

test('a warehouse competes on margin and time, pays on arrival and creates real road traffic', () => {
  const { w, p, m, d } = setup(5)
  assert.ok(!proposal(w, m).depot)
  d.bid = 9
  const before = structuredClone(w)
  assert.equal(proposal(w, m).depot, true)
  assert.equal(proposal(w, m).count, 7)
  assert.ok(!proposal(w, p).depot)
  assert.deepEqual(w, before)
  tick(w)
  assert.equal(m.freight.depot, true)
  assert.equal(m.cash, 52)
  assert.equal(d.cash, 40)
  tick(w)
  assert.equal(m.pos, 'gray-wheat-1')
  assert.equal(contractOffer(w, p, m.pos).trips, 1)
  assert.equal(d.bought, 0)
  const saved = JSON.parse(JSON.stringify(w))
  tick(w)
  assert.equal(m.pos, 'gray')
  assert.equal(d.bought, 0)
  tick(w)
  assert.equal(d.cash, 4)
  assert.equal(d.cargo.grain, 4)
  assert.equal(m.cash, 52 + 27 + 36 - 3)
  assert.equal(w.markets.gray.stock.grain, 6)
  assert.equal(w.totals.playerSales, 0)
  assert.equal(w.totals.merchantSales, 7)
  assert.equal(w.totals.supplied, 0)
  assert.equal(m.freight, null)
  tick(tick(saved))
  assert.deepEqual(JSON.parse(JSON.stringify(w)), saved)
})

test('a lowball bid after loading releases the buyer even at the same town', () => {
  const { w, m, d } = setup()
  tick(tick(w))
  assert.equal(m.freight.bid, 9)
  assert.equal(command(w, { type: 'depot', action: 'policy', to: 'gray', bid: 1 }), true)
  tick(tick(w))
  assert.equal(d.bought, 0)
  assert.equal(d.cash, 40)
  assert.equal(w.markets.gray.stock.grain, 7)
  assert.equal(m.cash, 52 + 34 - 3)
})

test('only what survives a roadside raid is paid for at the warehouse', () => {
  const { w, m, r, d } = setup()
  r.pos = 'gray-wheat-1'
  r.mode = 'rest'
  w.actors.push(r)
  tick(tick(w))
  assert.equal(w.totals.stolen, 2)
  assert.equal(m.stall, 2)
  assert.equal(m.cargo.grain, 5)
  tick(tick(w))
  assert.equal(d.bought, 0)
  tick(tick(w))
  assert.equal(d.bought, 2)
  assert.equal(d.spent, 18)
  assert.equal(r.cargo.grain, 2)
})

test('two simultaneous deliveries share one budget with no duplicate payment', () => {
  const { w, m, other, d } = setup()
  w.actors.push(other)
  w.markets.gray.stock.grain = 8
  for (const cart of [m, other]) {
    cart.pos = 'gray'
    cart.freight = { from: 'wheat', to: 'gray', good: 'grain', depot: true, bid: 9, loadedAt: 0 }
    cart.cargo.grain = 3
  }
  tick(w)
  assert.equal(d.bought, 4)
  assert.equal(m.cash + other.cash, 216)
  assert.equal(m.cargo.grain + other.cargo.grain, 2)
  assert.equal(d.cash, 4)
  assert.equal(w.totals.sold, 4)
})

test('a merchant can collect from the funded depot when the town cannot pay for any units', () => {
  const { w, m, d } = setup()
  w.markets.gray.cash = 0
  m.pos = 'gray'
  m.cargo.grain = 4
  m.freight = { from: 'wheat', to: 'gray', good: 'grain', depot: true, bid: 9, loadedAt: 0, unitCost: 5 }
  tick(w)
  assert.equal(d.bought, 4)
  assert.equal(m.cash, 126)
  assert.equal(w.markets.gray.stock.grain, 4)
  assert.equal(w.markets.gray.cash, 0)
})

test('a season of warehouse trading, ambushes and local collection survives offline catch-up', () => {
  const w = createWorld()
  for (const action of ['open', 'fund', 'policy']) {
    assert.ok(
      command(w, { type: 'depot', action, good: 'grain', to: 'gray', bid: 9, floor: 11, keep: 20 }),
    )
    if (action !== 'policy') tick(w)
  }
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'trade' })
  const clock = createClock(0)
  clock.running = true
  sync(clock, clock.ms * 69 + 123, () => tick(w))
  const saved = JSON.parse(JSON.stringify({ clock, w }))
  for (let i = 70; i <= 336; i++) sync(clock, i * clock.ms + 123, () => tick(w))
  assert.equal(
    sync(saved.clock, 336 * clock.ms + 123, () => tick(saved.w)),
    267,
  )
  assert.ok(w.depots.gray.collected > 0 && w.depots.gray.sold > 0 && w.totals.stolen > 0)
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify({ clock, w })))
})
