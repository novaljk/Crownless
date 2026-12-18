import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { ambushPoint, trafficAt, onDuty } from '../src/traffic.js'
import { towns } from '../src/map.js'
import { scoutsSee } from '../src/routing.js'

const post = 'gray-wheat-1'
function setup(...ids) {
  const w = createWorld()
  w.actors = w.actors.filter((a) => ids.includes(a.id))
  return [w, ...ids.map((id) => w.actors.find((a) => a.id === id))]
}
function until(w, condition, limit = 80) {
  for (let i = 0; i < limit && !condition(); i++) tick(w)
  assert.ok(condition())
}

test('loaded traffic counts road arrivals once, then decays after 28 ticks', () => {
  const [w, m] = setup('cart')
  m.mode = 'move'
  m.goal = post
  m.cargo.grain = 1
  tick(w)
  for (let i = 0; i < 27; i++) tick(w)
  assert.deepEqual(trafficAt(w, post), { loads: 1, guarded: 0 })
  tick(w)
  assert.deepEqual(trafficAt(w, post), { loads: 0, guarded: 0 })
  m.cargo.grain = 0
  m.mode = 'move'
  m.goal = 'gray'
  tick(w)
  m.mode = 'move'
  m.goal = post
  tick(w)
  assert.deepEqual(w.traffic, [])
})

test('a watch covers a passing cart even if the cart is listed first, unless the watch is resting', () => {
  for (const cooldown of [0, 2]) {
    const [w, a, m, b] = setup('us', 'cart', 'outlaws')
    w.actors.reverse()
    a.cooldown = cooldown
    a.pos = b.pos = post
    b.mode = 'rest'
    m.mode = 'move'
    m.goal = post
    m.cargo.grain = 2
    command(w, { type: 'stance', value: 'adaptive' })
    assert.ok(command(w, { type: 'watch', to: post }))
    tick(w)
    assert.equal(w.totals.fights, 1)
    assert.equal(w.totals.playerWins, cooldown ? 0 : 1)
    assert.equal(m.stall ?? 0, cooldown ? 2 : 0)
    assert.deepEqual(trafficAt(w, post), { loads: 1, guarded: cooldown ? 0 : 1 })
    assert.equal(w.totals.fees, 0)
  }
})

test('an actual watch displaces an ambush, a remote order cannot protect the road', () => {
  const [w, a, b] = setup('us', 'outlaws')
  b.pos = 'gray'
  w.traffic = [
    { tick: 0, pos: post, guarded: false },
    { tick: 0, pos: 'gray-iron-1', guarded: false },
    { tick: 0, pos: post, guarded: false },
  ]
  assert.equal(command(w, { type: 'watch', to: 'gray' }), false)
  assert.equal(command(w, { type: 'watch', to: 'missing' }), false)
  command(w, { type: 'watch', to: post })
  assert.equal(ambushPoint(w, b), post)
  a.pos = post
  assert.ok(onDuty(a))
  assert.equal(ambushPoint(w, b), 'gray-iron-1')
  a.recovering = true
  assert.equal(ambushPoint(w, b), post)
  w.traffic = [
    { tick: 0, pos: post, guarded: false },
    { tick: 0, pos: post, guarded: true },
  ]
  assert.equal(ambushPoint(w, b), null)
})

test('raiders use the previous traffic before the next cart moves', () => {
  const [w, m, b] = setup('cart', 'outlaws')
  b.pos = 'gray'
  m.mode = 'move'
  m.goal = 'gray'
  m.cargo.grain = 1
  tick(w)
  assert.equal(b.ambush, null)
  b.pos = 'gray'
  m.cash = 0
  // The wagon has unloaded. A cashless wagon with goods is still worth chasing.
  m.cargo.grain = 0
  tick(w)
  assert.equal(b.intent, null)
  assert.equal(b.ambush, post)
  assert.equal(b.pos, post)
})

test('a watch can leave for paid work, save mid-trip and resume the same assignment', () => {
  const [w, a] = setup('us')
  a.cash = 8
  a.pos = post
  command(w, { type: 'watch', to: post })
  tick(w)
  assert.equal(a.pos, 'gray')
  assert.ok(a.recovering)
  const saved = JSON.parse(JSON.stringify(w))
  until(w, () => onDuty(a))
  assert.equal(a.pos, post)
  while (saved.tick < w.tick) tick(saved)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), saved)
})

test('a retreating enemy is safe to pass but remains a valid pursuit target', () => {
  for (const hunt of [false, true]) {
    const [w, a, b] = setup('us', 'outlaws')
    a.pos = 'gray-fort-1'
    b.recovering = true
    b.cash = 0
    assert.deepEqual(scoutsSee(w, a), [])
    command(w, hunt ? { type: 'hunt', id: b.id } : { type: 'move', to: b.pos })
    tick(w)
    assert.equal(b.pos, 'gray-fort-1')
    assert.equal(w.totals.fights, hunt ? 1 : 0)
    assert.equal(b.intent, null)
  }
})

test('unpaid enemies actually stand down, regain their own veterans in town, and return', () => {
  const [w, b] = setup('outlaws')
  const initial = b.units.slice()
  b.cash = 0
  b.units.forEach((u) => (u.wounded = 10))
  until(w, () => b.reserves?.length > 0)
  assert.ok(b.recovering)
  assert.ok(b.shortfall)
  assert.equal(b.units.length, 2)
  until(w, () => !b.reserves.length)
  assert.ok(towns[b.pos])
  assert.equal(b.cash >= 9, true)
  assert.ok(initial.every((u) => b.units.includes(u)))
  until(w, () => !b.recovering)
  assert.ok(!towns[b.pos])
  assert.ok(b.cash >= 12)
})
