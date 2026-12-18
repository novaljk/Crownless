import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick, command } from '../src/world.js'
import { stats, recruit, upkeep, battle, maxUnits, createCompany } from '../src/company.js'
import { contractOffer, bond } from '../src/contracts.js'
import { autoRecallCost } from '../src/roster.js'
import { recentAccounts } from '../src/accounts.js'
import { createClock, sync } from '../src/clock.js'

const post = 'gray-wheat-1'
test('offline payroll and automatic contracts agree with a year of live play after reloading', () => {
  const w = createWorld()
  for (let i = 0; i < 4; i++) {
    command(w, { type: 'recruit', role: 'guard' })
    tick(w)
  }
  command(w, { type: 'watch', to: 'gray-iron-1', contract: true })
  command(w, { type: 'reserveDuty', value: true })
  command(w, { type: 'stance', value: 'adaptive' })
  while (!w.actors[0].shift && w.tick < 400) tick(w)
  assert.ok(w.actors[0].shift)
  assert.ok(w.actors[0].reserves?.length)
  const restored = JSON.parse(JSON.stringify(w))
  const clock = createClock(0)
  clock.running = true
  const ticks = 365 * 4
  run(w, ticks)
  assert.equal(
    sync(clock, clock.ms * ticks, () => tick(restored)),
    ticks,
  )
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(restored)))
  assert.ok(w.totals.contractPay > 0)
  assert.equal(w.actors[0].units.length + w.actors[0].reserves.length, 7)
})
test('nightly accounts count lost deposits once and ignore money held for a running shift', () => {
  const [w, a] = setup()
  a.pos = 'gray'
  run(w, 4)
  assert.equal(a.shift.served, 3)
  assert.deepEqual(recentAccounts(w), {
    days: 1,
    cash: -3,
    paid: 3,
    unpaid: 0,
    watch: 0,
    lost: 0,
    fees: 0,
  })
  run(w, 2)
  command(w, { type: 'rest' })
  run(w, 2)
  assert.deepEqual(recentAccounts(w), {
    days: 2,
    cash: -5,
    paid: 6,
    unpaid: 0,
    watch: 4,
    lost: 3,
    fees: 0,
  })
  run(w, 32)
  assert.equal(w.accounts.length, 8)
  assert.deepEqual(recentAccounts(w), {
    days: 7,
    cash: -21,
    paid: 21,
    unpaid: 0,
    watch: 0,
    lost: 0,
    fees: 0,
  })
})
function run(w, n) {
  for (let i = 0; i < n; i++) tick(w)
}
function setup(n = 3, trips = 1) {
  const w = createWorld(),
    a = w.actors[0]
  w.actors = [a]
  a.cash = 500
  while (a.units.length < n) assert.ok(recruit(a, 'guard'))
  a.pos = post
  w.traffic = Array.from({ length: trips }, (_, id) => ({
    tick: 0,
    pos: post,
    trip: 'cart/' + id,
    guarded: false,
  }))
  command(w, { type: 'watch', to: post, contract: true })
  return [w, a]
}

test('only distinct commercial loads qualify, richer endpoint retains a cash floor, strength limits pay', () => {
  const [w, a] = setup(5, 0)
  assert.equal(contractOffer(w, a, 'gray'), null)
  w.traffic.push({ tick: 0, pos: post, guarded: false })
  assert.ok(contractOffer(w, a, post).reason)
  for (let i = 0; i < 5; i++) w.traffic.push({ tick: 0, pos: post, trip: 'pack/7' })
  assert.equal(contractOffer(w, a, post).terms.pay, 4)
  for (let i = 0; i < 5; i++) w.traffic.push({ tick: 0, pos: post, trip: 'cart/' + i })
  const before = structuredClone(w)
  assert.equal(contractOffer(w, a, post).terms.pay, 6)
  assert.equal(contractOffer(w, a, post).next.pay, 8)
  assert.deepEqual(w, before)
  recruit(a, 'guard')
  recruit(a, 'guard')
  assert.equal(contractOffer(w, a, post).terms.pay, 8)
  w.markets.gray.cash = 0
  w.markets.wheat.cash = 43
  tick(w)
  assert.ok(!a.shift)
  w.markets.wheat.cash = 46
  tick(w)
  assert.equal(a.shift.source, 'wheat')
  assert.equal(a.shift.pay, 6)
  assert.equal(w.markets.wheat.cash, 40)
})

test('entering a post earns no time; only a full shift pays, even when the employer runs out afterwards', () => {
  const [w, a] = setup()
  a.pos = 'gray'
  tick(w)
  assert.ok(!a.shift)
  tick(w)
  assert.equal(a.shift.served, 1)
  assert.equal(a.cash, 500 - bond)
  assert.equal(w.markets.gray.cash, 116)
  w.markets.gray.cash = 0
  const saved = JSON.parse(JSON.stringify(w))
  for (const world of [w, saved]) {
    command(world, { type: 'renew', value: false })
    run(world, 7)
    assert.equal(world.totals.contractPay, 4)
    assert.equal(world.totals.forfeits, 0)
    assert.equal(world.actors[0].cash, 500 + 4 - 6)
    assert.equal(world.actors[0].shift, null)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(w)), saved)
})

test('reissuing an order cannot duplicate escrow; valid reassignment surrenders only one deposit', () => {
  const [w, a] = setup()
  tick(w)
  command(w, { type: 'watch', to: post, contract: true })
  assert.ok(!command(w, { type: 'watch', to: 'gray' }))
  tick(w)
  assert.equal(a.shift.served, 2)
  assert.equal(w.markets.gray.cash, 116)
  command(w, { type: 'patrol' })
  command(w, { type: 'rest' })
  assert.equal(w.markets.gray.cash, 120 + bond)
  assert.equal(a.cash, 500 - bond)
  assert.equal(w.totals.forfeits, bond)
  assert.equal(w.totals.contractPay, 0)
})

test('victory earns its tick, defeat and breaking away immediately fail the shift', () => {
  for (const result of ['win', 'loss', 'escape']) {
    const [w, a] = setup()
    if (result === 'escape') recruit(a, 'scout')
    const b = createCompany('foe', '敌队', post, 'raider')
    Object.assign(b, { mode: 'rest', priority: 1, cooldown: 0 })
    w.actors.push(b)
    command(w, { type: 'stance', value: { win: 'attack', loss: 'guard', escape: 'avoid' }[result] })
    tick(w)
    if (result === 'win') {
      assert.equal(a.shift.served, 1)
      tick(w)
      assert.equal(a.shift.served, 1)
    } else {
      assert.equal(a.shift, null)
      assert.equal(w.totals.forfeits, 3)
    }
  }
})

test('expired shift refunds the town once and never rewards cooldown time', () => {
  const [w, a] = setup()
  tick(w)
  a.cooldown = 8
  run(w, 5)
  assert.equal(w.totals.forfeits, bond)
  assert.equal(w.totals.contractPay, 0)
  assert.ok(!a.shift)
  assert.equal(a.cash, 500 - bond - 3)
})

test('a bankrupt expanded force cannot train or fight with unpaid extra hands', () => {
  const [w, a] = setup(7)
  a.cash = 0
  a.mode = 'rest'
  run(w, 12)
  assert.equal(stats(a).ready, 3)
  assert.equal(stats(a).wounded, 0)
  const b = createCompany('b', '对手', post, 'raider')
  battle(a, b)
  assert.deepEqual(
    a.units.map((u) => u.xp),
    [1, 1, 1, 0, 0, 0, 0],
  )
  a.cash = 7
  upkeep(a, true)
  assert.equal(stats(a).ready, 7)
  assert.equal(a.lastPaid, 7)
})

test('automatic downsizing takes real travel and time, protects cargo, and never counts reserves twice', () => {
  const [w, a] = setup(7, 0)
  const members = a.units.slice()
  a.cash = 10
  assert.ok(command(w, { type: 'reserveDuty', value: true }))
  a.cargo.grain = 1
  tick(w)
  assert.equal(a.pos, post)
  a.cargo.grain = 0
  tick(w)
  assert.equal(a.pos, 'gray')
  assert.equal(a.units.length, 7)
  tick(w)
  assert.equal(a.units.length, 6)
  run(w, 2)
  assert.equal(a.units.length, 4)
  assert.equal(a.reserves.length, 3)
  assert.ok(members.every((u) => a.units.includes(u) || a.reserves.includes(u)))
  run(w, 45)
  assert.equal(a.shortfall, 0)
  assert.equal(a.job.to, post)
  assert.equal(a.mode, 'watch')
  a.cash = 1000
  while (a.units.length + a.reserves.length < maxUnits) assert.ok(recruit(a, 'guard'))
  assert.equal(recruit(a, 'guard'), false)
})

test('manual recall is local; automatic recall on escort duty cannot also take a paid step', () => {
  const w = createWorld(),
    [a, m] = w.actors
  w.actors = [a, m]
  recruit(a, 'guard')
  a.pos = post
  assert.equal(command(w, { type: 'standDown', id: 3 }), false)
  a.pos = m.pos
  assert.ok(command(w, { type: 'standDown', id: 3 }))
  assert.equal(a.reserves.length, 1)
  command(w, { type: 'reserveDuty', value: true })
  command(w, { type: 'escort', id: m.id })
  m.mode = 'move'
  m.goal = post
  m.cargo.grain = 1
  const cash = (a.cash = autoRecallCost(a))
  tick(w)
  assert.equal(a.units.length, 4)
  assert.equal(a.cash, cash - 6)
  assert.equal(w.totals.fees, 0)
  assert.equal(a.pos, 'wheat')
  assert.equal(m.pos, post)
})
