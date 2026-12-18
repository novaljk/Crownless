import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick, command } from '../src/world.js'
import { rankPosts, contractOffer } from '../src/contracts.js'
import { createClock, sync } from '../src/clock.js'
import { trafficAt } from '../src/traffic.js'

const iron = 'gray-iron-1',
  far = 'gray-iron-2',
  wheat = 'gray-wheat-1'
function setup() {
  const w = createWorld()
  const [a, m, , g] = w.actors
  w.actors = [a, g]
  w.traffic = [iron, far, wheat].map((pos) => ({ tick: 0, pos, trip: 'cart/0', guarded: false }))
  return { w, a, m, g }
}

test('two posts on the same road compete for just one escrow, without extending actual protection', () => {
  const { w, a, m, g } = setup()
  a.pos = iron
  g.pos = far
  g.mode = 'watch'
  g.job = { to: far, contract: true }
  command(w, { type: 'watch', to: iron, contract: true })
  tick(w)
  assert.equal(w.totals.contests, 1)
  assert.equal(w.actors.filter((b) => b.shift).length, 1)
  assert.equal(w.markets.gray.cash, 116)
  const hired = a.shift ? a : g,
    other = hired === a ? g : a
  assert.equal(contractOffer(w, other, other.pos).holder, hired.id)
  const vacant = other.pos
  other.mode = 'rest'
  w.actors.push(m)
  m.pos = vacant === iron ? 'gray' : 'iron'
  m.mode = 'move'
  m.goal = vacant
  m.cargo.grain = 1
  tick(w)
  assert.equal(m.pos, vacant)
  assert.equal(trafficAt(w, vacant).guarded, 0)
  assert.equal(hired.shift.served, 2)
})

test('a market funding two roads respects its cash floor after the first award', () => {
  const { w, a, g } = setup()
  a.pos = iron
  g.pos = wheat
  g.mode = 'watch'
  g.job = { to: wheat, contract: true }
  command(w, { type: 'watch', to: iron, contract: true })
  w.markets.gray.cash = 47
  w.markets.iron.cash = w.markets.wheat.cash = 39
  tick(w)
  assert.equal(w.markets.gray.cash, 43)
  assert.equal(w.actors.filter((b) => b.shift).length, 1)
  assert.equal(w.totals.contests, 0)
})

test('expiring observations are usable on site but cannot justify a wasted outbound trip', () => {
  const { w, a } = setup()
  w.actors = [a]
  w.tick = 28
  w.traffic = [{ tick: 1, pos: far, trip: 'cart/1', guarded: false }]
  assert.equal(contractOffer(w, a, far).terms.pay, 4)
  assert.deepEqual(rankPosts(w, a), [])
  command(w, { type: 'contract' })
  tick(w)
  assert.equal(a.pos, 'gray')
  assert.equal(a.cash, 95)
  assert.equal(a.shift, undefined)
})

test('handover estimates depend on travel and never reserve or displace another watch', () => {
  const { w, a, g } = setup()
  g.mode = 'watch'
  g.pos = iron
  g.job = { to: iron, contract: true }
  tick(w)
  assert.ok(!rankPosts(w, a).some((row) => row.pos === far))
  tick(w)
  const future = rankPosts(w, a).find((row) => row.pos === far)
  assert.equal(future.offer.holder, g.id)
  assert.equal(future.steps, 2)
  assert.ok(!rankPosts(w, a).some((row) => row.pos === iron))
  assert.equal(g.shift.served, 2)
  assert.ok(!a.shift)
})

test('automatic coverage reads actual loaded freight, filters unreachable crossings and allows changes after a shift', () => {
  const { w, a, m } = setup()
  w.actors = [a, m]
  a.pos = iron
  m.pos = 'gray'
  m.freight = { from: 'gray', to: 'wheat', good: 'grain', loadedAt: 0 }
  m.mode = 'move'
  m.goal = 'wheat'
  command(w, { type: 'contract' })
  command(w, { type: 'coverGaps', value: true })
  assert.equal(rankPosts(w, a)[0].pos, iron)
  m.cargo.grain = 1
  assert.equal(rankPosts(w, a).find((e) => e.pos === wheat).incoming, 0)
  m.stall = 1
  assert.equal(rankPosts(w, a)[0].pos, wheat)
  command(w, { type: 'coverGaps', value: false })
  assert.equal(rankPosts(w, a)[0].pos, iron)
  tick(w)
  assert.equal(a.shift.served, 1)
  assert.ok(command(w, { type: 'coverGaps', value: true }))
  assert.ok(command(w, { type: 'renew', value: false }))
  assert.equal(a.mode, 'watch')
  assert.equal(a.job.to, iron)
  for (let i = 0; i < 6; i++) tick(w)
  assert.equal(w.totals.contractPay, 4)
  assert.equal(w.totals.forfeits, 0)
  assert.equal(a.shift, null)
})

test('live and offline mobile watches reach the same jobs over a year without sharing a payout', () => {
  const w = createWorld()
  for (let i = 0; i < 2; i++) {
    command(w, { type: 'recruit', role: 'guard' })
    tick(w)
  }
  for (const cmd of [
    { type: 'stance', value: 'adaptive' },
    { type: 'reserveDuty', value: true },
    { type: 'contract' },
    { type: 'coverGaps', value: true },
  ])
    assert.ok(command(w, cmd))
  for (let i = 0; i < 9; i++) tick(w)
  const saved = JSON.parse(JSON.stringify(w))
  const clock = createClock(0)
  clock.running = true
  const ticks = 4 * 365
  sync(clock, ticks * clock.ms, () => tick(saved))
  for (let i = 0; i < ticks; i++) tick(w)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(saved)))
  assert.ok(w.totals.contests > 0)
  assert.ok(w.totals.guardPay > 0 && w.totals.contractPay > 0)
})
