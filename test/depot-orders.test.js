import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { recentAccounts } from '../src/accounts.js'
import { bond } from '../src/contracts.js'

// Isolate orders from competing bids while keeping markets, time and wages live.
function setup(cash = 90) {
  const w = createWorld()
  const a = w.actors[0]
  w.actors = [a]
  a.cash = cash
  return { w, a }
}

function order(w, action, options = {}) {
  return command(w, { type: 'depot', action, to: 'gray', good: 'grain', ...options })
}

function run(w, n) {
  for (let i = 0; i < n; i++) tick(w)
}

function execute(w, action) {
  assert.ok(order(w, action))
  tick(w)
}

test('local orders can replace each other before departure and only execute once', () => {
  const { w, a } = setup()
  assert.equal(order(w, 'open', { to: 'iron' }), false)
  assert.ok(order(w, 'open'))
  assert.equal(w.depots?.gray, undefined)
  assert.equal(a.cash, 90)
  assert.ok(command(w, { type: 'move', to: 'elm' }))
  tick(w)
  assert.equal(a.pos, 'elm')
  assert.equal(w.depots?.gray, undefined)
  assert.equal(w.markets.gray.cash, 120)
  assert.equal(a.cash, 90)

  assert.ok(command(w, { type: 'move', to: 'gray' }))
  assert.ok(order(w, 'open', { to: 'elm' }))
  const loaded = JSON.parse(JSON.stringify(w))
  run(loaded, 2)
  assert.equal(loaded.actors[0].pos, 'elm')
  assert.equal(loaded.actors[0].cash, 66)
  assert.equal(loaded.markets.elm.cash, 144)
  assert.equal(loaded.depots.elm.capacity, 8)
  assert.equal(loaded.depots.elm.good, 'grain')
})

test('storage and pickup move only the chosen good, capped by both inventories', () => {
  const { w, a } = setup()
  execute(w, 'open')
  const d = w.depots.gray
  d.cargo.grain = 6
  a.cargo.grain = 3
  a.cargo.coal = 1
  a.secured = { good: 'grain', count: 3 }
  assert.ok(order(w, 'store'))
  assert.equal(a.cargo.grain, 3)
  tick(w)
  assert.equal(d.cargo.grain, 8)
  assert.equal(a.cargo.grain, 1)
  assert.equal(a.secured.count, 1)
  execute(w, 'take')
  assert.equal(a.cargo.grain, 3)
  assert.equal(a.secured.count, 1)
  assert.equal(a.cargo.coal, 1)
  assert.equal(d.cargo.grain, 6)
  assert.equal(d.cargo.coal, 0)
  assert.equal(a.cash, 66)
  assert.equal(w.markets.gray.stock.grain, 4)
  assert.equal(w.totals.playerSales, 0)
})

test('a queued transfer cannot swap goods when the empty depot changes policy', () => {
  const { w, a } = setup()
  execute(w, 'open')
  a.cargo.grain = 2
  a.cargo.tools = 2
  assert.ok(command(w, { type: 'depot', action: 'store', to: 'gray' }))
  assert.ok(order(w, 'policy', { good: 'tools', bid: 12, floor: 16 }))
  tick(w)
  assert.equal(a.cargo.grain, 2)
  assert.equal(a.cargo.tools, 2)
  assert.equal(w.depots.gray.cargo.grain, 0)
  assert.equal(w.depots.gray.cargo.tools, 0)
  assert.ok(order(w, 'store', { good: 'tools' }))
  tick(w)
  assert.equal(w.depots.gray.cargo.tools, 2)
  assert.equal(order(w, 'policy', { good: 'grain', bid: 0, floor: 0 }), false)
})

test('an order delayed past payday cannot spend last night’s wages', () => {
  const { w, a } = setup(26)
  run(w, 3)
  a.stall = 1
  assert.ok(order(w, 'open'))
  tick(w)
  assert.equal(a.cash, 23)
  tick(w)
  assert.equal(w.depots?.gray, undefined)
  assert.equal(a.cash, 23)
  assert.equal(recentAccounts(w).cash, -3)
})

test('a local deposit protects four days of wages but cannot pay a remote shortfall', () => {
  const { w, a } = setup(46)
  execute(w, 'open')
  execute(w, 'fund')
  assert.equal(a.cash, 12)
  assert.equal(w.depots.gray.cash, 10)
  assert.ok(command(w, { type: 'move', to: 'elm' }))
  run(w, 18)
  assert.equal(a.pos, 'elm')
  assert.equal(a.cash, 0)
  assert.equal(w.depots.gray.cash, 10)
  assert.equal(recentAccounts(w).cash, -24 - 12)
  assert.equal(recentAccounts(w).paid, 12)
  assert.equal(recentAccounts(w).unpaid, 3)
  assert.equal(order(w, 'draw'), false)
  assert.ok(command(w, { type: 'move', to: 'gray' }))
  tick(w)
  execute(w, 'draw')
  assert.equal(a.cash, 10)
  assert.equal(w.depots.gray.cash, 0)
  run(w, 2)
  assert.equal(recentAccounts(w).cash, -24 - 15)
})

test('an off-site policy edit preserves a bonded shift and neither escrow counts as spending', () => {
  const { w, a } = setup()
  execute(w, 'open')
  execute(w, 'fund')
  assert.equal(w.depots.gray.cash, 40)
  const post = 'gray-wheat-1'
  w.traffic = [{ pos: post, tick: 2, trip: 'cart/1', guarded: false }]
  assert.ok(command(w, { type: 'watch', to: post, contract: true }))
  run(w, 2)
  assert.equal(a.shift.served, 1)
  assert.equal(a.cash, 90 - 24 - 40 - bond - 3)
  assert.equal(recentAccounts(w).cash, -24 - 3)
  const before = structuredClone(a)
  assert.ok(order(w, 'policy', { bid: 7, floor: 10 }))
  assert.equal(w.depots.gray.bid, 7)
  assert.equal(w.depots.gray.floor, 10)
  assert.deepEqual(a, before)
  assert.equal(w.tick, 4)
  run(w, 3)
  assert.equal(w.totals.contractPay, 4)
  assert.equal(w.totals.forfeits, 0)
  command(w, { type: 'rest' })
  tick(w)
  assert.equal(recentAccounts(w).cash, -24 - 6 + 4)
})

test('an away team can authorize tonight’s sales, with per-unit bids and cash left on site', () => {
  const { w, a } = setup()
  a.cargo.grain = 4
  execute(w, 'open')
  execute(w, 'store')
  assert.ok(command(w, { type: 'move', to: 'fort' }))
  tick(w)
  assert.equal(a.pos, 'gray-fort-1')
  assert.equal(order(w, 'take'), false)
  assert.ok(order(w, 'policy', { bid: 0, floor: 9 }))
  assert.equal(w.depots.gray.cash, 0)
  assert.equal(a.goal, 'fort')
  const restored = JSON.parse(JSON.stringify(w))
  tick(w)
  tick(restored)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(restored)))

  // Gray offers 10, then 9, then 8. Two sales go through before residents consume one.
  const d = w.depots.gray
  assert.equal(d.sold, 2)
  assert.equal(d.earned, 19)
  assert.equal(d.cash, 19)
  assert.equal(d.cargo.grain, 2)
  assert.equal(w.markets.gray.stock.grain, 5)
  assert.equal(a.pos, 'gray-fort-2')
  assert.equal(a.cash, 63)
  assert.equal(recentAccounts(w).cash, -24 + 19 - 3)
  assert.ok(order(w, 'policy', { bid: 0, floor: 0 }))
  run(w, 4)
  assert.equal(a.pos, 'fort')
  assert.equal(d.cash, 19)
  assert.equal(d.cargo.grain, 2)
  assert.equal(recentAccounts(w).cash, -24 + 19 - 6)
})

test('invalid remote prices cannot change a valid standing order or cancel another action', () => {
  const { w, a } = setup()
  execute(w, 'open')
  assert.ok(order(w, 'policy', { bid: 7, floor: 12 }))
  assert.ok(order(w, 'fund'))
  for (const invalid of [-1, 1.5, 25, '9', null]) {
    assert.equal(order(w, 'policy', { bid: invalid, floor: 0 }), false)
    assert.equal(order(w, 'policy', { bid: 0, floor: invalid }), false)
  }
  tick(w)
  assert.equal(w.depots.gray.bid, 7)
  assert.equal(w.depots.gray.floor, 12)
  assert.equal(w.depots.gray.cash, 40)
  assert.equal(a.cash, 26)
})

test('overnight collection uses post-sale cash before payroll and never follows a departing company', () => {
  for (const leave of [false, true]) {
    const { w, a } = setup(46)
    a.cargo.grain = 2
    execute(w, 'open')
    execute(w, 'fund')
    execute(w, 'store')
    assert.ok(!order(w, 'policy', { keep: 1 }))
    assert.ok(order(w, 'policy', { floor: 9, keep: 20 }))
    if (leave) command(w, { type: 'move', to: 'elm' })
    tick(w)
    const d = w.depots.gray
    assert.equal(a.cash, leave ? 9 : 18)
    assert.equal(d.cash, leave ? 29 : 20)
    assert.equal(d.collected, leave ? 0 : 9)
    assert.equal(recentAccounts(w).cash, -24 + 19 - 3)
    if (leave) command(w, { type: 'move', to: 'gray' })
    run(w, 4)
    assert.equal(d.collected, 9)
    assert.equal(d.cash, 20)
    assert.equal(a.cash, 15)
  }
})
