import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, proposal, tick } from '../src/world.js'
import { createClock, configure, sync } from '../src/clock.js'
import { points } from '../src/map.js'
import { goods } from '../src/market.js'

function run(w, n) {
  for (let i = 0; i < n; i++) tick(w)
}
const sum = (xs) => xs.reduce((x, y) => x + y, 0)
const qty = (w, g) =>
  sum(
    [...w.actors, ...Object.values(w.depots ?? {}), ...Object.values(w.rivals ?? {})].map(
      (a) => a.cargo[g],
    ),
  ) + sum(Object.values(w.markets).map((m) => m.stock[g]))
const money = (w) =>
  sum(
    [
      ...w.actors,
      ...Object.values(w.markets),
      ...Object.values(w.depots ?? {}),
      ...Object.values(w.rivals ?? {}),
    ].map((a) => a.cash),
  ) + sum(Object.values(w.bounties).map((b) => b.amount))

test('absence and no orders leave exactly the same economy and autonomous parties', () => {
  const idle = createWorld(),
    absent = createWorld()
  absent.actors.shift()
  run(idle, 336)
  run(absent, 336)
  assert.deepEqual(idle.markets, absent.markets)
  assert.deepEqual(idle.actors.slice(1), absent.actors)
  assert.deepEqual(idle.rivals, absent.rivals)
  assert.deepEqual(idle.totals, absent.totals)
  assert.ok(idle.totals.fights > 0 && idle.totals.sold > 0 && idle.totals.forged > 0)
})

test('a live delivery changes stock and settles after actual travel', () => {
  const w = createWorld(),
    a = w.actors[0]
  const before = structuredClone(w)
  const deal = proposal(w, a)
  assert.deepEqual(w, before)
  assert.equal(deal.to, 'elm')
  assert.ok(command(w, { type: 'supply', to: 'elm', good: 'tools' }))
  tick(w)
  assert.equal(a.cash, 61)
  assert.equal(a.cargo.tools, 2)
  assert.equal(a.pos, 'gray')
  tick(w)
  assert.equal(a.pos, 'elm')
  tick(w)
  assert.equal(a.cash, 98)
  assert.equal(w.markets.elm.stock.tools, 3)
  assert.equal(a.mode, 'rest')
  tick(w)
  assert.equal(a.cash, 95)
})

test('filled demand en route keeps unsold cargo, no virtual payout', () => {
  const w = createWorld(),
    a = w.actors[0]
  command(w, { type: 'supply', to: 'elm', good: 'tools' })
  run(w, 2)
  w.markets.elm.stock.tools = w.markets.elm.target.tools
  tick(w)
  assert.equal(a.cash, 61)
  assert.equal(a.cargo.tools, 2)
  assert.equal(a.mode, 'rest')
})

test('escort pay transfers only on loaded travel, not while loading', () => {
  const w = createWorld(),
    [a, m] = w.actors
  a.pos = m.pos
  command(w, { type: 'escort', id: 'cart' })
  tick(w)
  assert.equal(a.cash, 90)
  const before = m.cash
  tick(w)
  assert.equal(a.cash, 92)
  assert.equal(m.cash, before - 2)
  assert.equal(a.pos, m.pos)
})

test('the sole victim recovers spoils but the bounty is returned to the market', () => {
  const w = createWorld()
  const [a, , , , r] = w.actors
  w.actors = [a, r]
  r.mode = 'rest'
  a.pos = r.pos
  const initial = money(w)
  tick(w)
  assert.equal(w.bounties[r.id].amount, 18)
  assert.equal(money(w), initial)
  tick(w)
  assert.equal(w.totals.fights, 1)
  a.cooldown = r.cooldown = 0
  for (const u of a.units) u.wounded = 0
  command(w, { type: 'stance', value: 'attack' })
  tick(w)
  assert.equal(w.bounties[r.id], undefined)
  assert.equal(w.totals.rewards, 0)
  assert.equal(w.totals.bountyReturned, 18)
  assert.equal(money(w), initial)
})

test('recruitment and dismissal cannot delete goods or dismiss leader', () => {
  const w = createWorld(),
    a = w.actors[0]
  command(w, { type: 'recruit', role: 'porter' })
  tick(w)
  assert.equal(a.capacity, 8)
  a.cargo.grain = 5
  assert.equal(command(w, { type: 'dismiss', id: 3 }), false)
  assert.equal(command(w, { type: 'dismiss', id: 0 }), false)
  a.cargo.grain = 4
  assert.equal(command(w, { type: 'dismiss', id: 3 }), true)
  assert.equal(a.capacity, 4)
  assert.equal(a.cash, 78)
})

test('reloaded partial tick and offline advance equal uninterrupted active play', () => {
  const w = createWorld(),
    clock = createClock(0)
  command(w, { type: 'trade' })
  configure(clock, 0, () => tick(w), { running: true, ms: 150000 })
  sync(clock, 425000, () => tick(w))
  const snapshot = JSON.parse(JSON.stringify({ w, clock }))
  const end = 8 * 3600 * 1000
  for (let i = 450000; i <= end; i += 150000) sync(clock, i, () => tick(w))
  sync(snapshot.clock, end, () => tick(snapshot.w))
  assert.equal(snapshot.w.tick, 192)
  assert.deepEqual(snapshot.w, w)
  assert.equal(
    sync(snapshot.clock, end, () => tick(snapshot.w)),
    0,
  )
})

test('one year of autonomous trading conserves every good across markets and actors', () => {
  const w = createWorld()
  command(w, { type: 'trade' })
  const expected = Object.fromEntries(Object.keys(goods).map((g) => [g, qty(w, g)]))
  for (let i = 1; i <= 365 * 4; i++) {
    tick(w)
    for (const a of w.actors) {
      assert.ok(points[a.pos] && a.cash >= 0)
      assert.ok(sum(Object.values(a.cargo)) <= a.capacity)
    }
    for (const g in goods) {
      if (i % 4 === 0)
        for (const m of Object.values(w.markets)) {
          assert.ok(m.cash >= 0 && m.stock[g] >= 0)
          expected[g] += m.last.produced[g] - m.last.consumed[g]
        }
      assert.equal(qty(w, g), expected[g])
    }
  }
  assert.ok(w.log.length <= 60)
  assert.ok(w.totals.playerSales > 0)
})
