import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld } from '../src/world.js'
import { bond } from '../src/contracts.js'
import { recruit } from '../src/company.js'
import { guardPost } from '../src/guard.js'

const near = 'gray-wheat-1'
const far = 'gray-iron-2'

function setup() {
  const w = createWorld()
  const a = w.actors.find((b) => b.kind === 'guard')
  const r = w.actors.find((b) => b.kind === 'raider')
  w.actors = [a, r]
  w.tick = 30
  a.pos = 'gray'
  r.pos = 'pine'
  w.traffic = [{ pos: near, trip: 'cart/26', tick: 29 }]
  return { w, a, r }
}

test('a short funded post can be renewed without reserving it in the preview', () => {
  const { w, a } = setup()
  const before = structuredClone(w)
  assert.equal(guardPost(w, a).pos, near)
  assert.deepEqual(w, before)
  a.pos = near
  a.mode = 'watch'
  a.job = { to: near, contract: true }
  assert.equal(guardPost(w, a).pos, near)
  a.shift = { pos: near }
  assert.equal(guardPost(w, a), null)
})

test('a two-step trip needs stronger demand, not duplicate records or private traffic', () => {
  const { w, a } = setup()
  w.traffic = [
    { pos: far, tick: 27, trip: 'cart/22' },
    { pos: far, tick: 28, trip: 'cart/22' },
    { pos: far, tick: 29, trip: null },
  ]
  assert.equal(guardPost(w, a), null)
  w.traffic.push({ pos: far, tick: 29, trip: 'pack/25' })
  assert.equal(guardPost(w, a).pos, far)
  w.traffic.push({ pos: near, tick: 29, trip: 'cart/22' })
  assert.equal(guardPost(w, a).pos, near)
  w.traffic.reverse()
  assert.equal(guardPost(w, a).pos, near)
  a.pos = 'fort'
  assert.equal(guardPost(w, a), null)
})

test('an expiring last record, an empty treasury or a short payroll rules out a bid', () => {
  const { w, a } = setup()
  w.traffic[0].tick = 2
  assert.equal(guardPost(w, a), null)
  w.traffic[0].tick = 3
  // Depart on 30. Payday 32 precedes even the latest possible payment on 36.
  a.cash = bond + 2 * a.units.length
  assert.equal(guardPost(w, a).pos, near)
  a.cash--
  assert.equal(guardPost(w, a), null)
  a.cash = 60
  w.markets.gray.cash = w.markets.wheat.cash = 40
  assert.equal(guardPost(w, a), null)
})

test('a winnable bounty takes priority and superior enemies deter a bid', () => {
  const { w, a, r } = setup()
  r.pos = near
  assert.equal(guardPost(w, a).pos, near)
  w.bounties[r.id] = { amount: 18 }
  assert.equal(guardPost(w, a), null)
  delete w.bounties[r.id]
  recruit(r, 'guard')
  assert.equal(guardPost(w, a), null)
  r.cooldown = 2
  assert.equal(guardPost(w, a).pos, near)
  a.recovering = true
  assert.equal(guardPost(w, a), null)
})
