import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { recruit } from '../src/company.js'
import { supplyCheck } from '../src/freight.js'

function run(w, n) {
  while (n-- > 0) tick(w)
}

test('the same supply preview works on all towns and goods, without committing stock', () => {
  const w = createWorld(),
    p = w.actors[0]
  command(w, { type: 'patrol' })
  for (const [to, m] of Object.entries(w.markets)) {
    for (const good of Object.keys(m.stock)) {
      const rule = { to, good, limit: m.target[good] - 1 }
      assert.ok(command(w, { type: 'reserve', ...rule }))
      const before = structuredClone(w)
      const preview = supplyCheck(w, p)
      assert.ok(preview.reason || preview.deal?.to === to)
      assert.deepEqual(w, before)
    }
  }
  command(w, { type: 'reserve', to: 'iron', good: 'grain', limit: 2 })
  p.cash = 10
  assert.equal(supplyCheck(w, p).reason, '先补足薪饷')
  tick(w)
  assert.equal(p.recovering, true)
  assert.ok(!p.errand)
})

test('the delivery turn is not also a paid escort step', () => {
  const w = createWorld(),
    [p, m] = w.actors
  w.actors = [p, m]
  p.pos = m.pos = 'iron'
  p.cargo.grain = 2
  m.cargo.tools = 2
  m.mode = 'move'
  m.goal = 'gray'
  command(w, { type: 'escort', id: m.id })
  p.errand = { phase: 'deliver', from: 'wheat', to: 'iron', good: 'grain', limit: 2 }
  tick(w)
  assert.equal(p.pos, 'iron')
  assert.notEqual(p.pos, m.pos)
  assert.equal(w.totals.supplied, 2)
  assert.equal(w.totals.fees, 0)
  assert.equal(p.mode, 'escort')
  tick(w)
  assert.notEqual(p.pos, 'iron')
})
function guardCase() {
  const w = createWorld()
  const [p, m, , , r] = w.actors
  w.actors = [p, m, r]
  m.pos = p.pos = 'gray'
  m.mode = 'move'
  m.goal = 'fort'
  m.cargo.grain = 2
  r.pos = 'gray-fort-1'
  r.mode = 'rest'
  command(w, { type: 'escort', id: m.id })
  return { w, p, m, r }
}

test('recovery and successful evasion do not protect a merchant or earn fees', () => {
  for (const method of ['cooldown', 'avoid']) {
    const { w, p, m } = guardCase()
    if (method === 'cooldown') p.cooldown = 2
    else {
      recruit(p, 'scout')
      command(w, { type: 'stance', value: 'avoid' })
    }
    const cash = p.cash
    tick(w)
    assert.equal(p.cash, cash)
    assert.equal(m.cash, 82)
    assert.equal(w.totals.fees, 0)
    assert.equal(w.totals.fights, 1)
    assert.equal(m.stall, 2)
    run(w, 2)
    assert.equal(m.pos, 'gray-fort-1')
    assert.equal(p.pos, m.pos)
    assert.equal(w.totals.delays, 2)
    tick(w)
    assert.equal(m.pos, 'gray-fort-2')
  }
})

test('holding the line keeps the cargo moving and transfers one step of pay', () => {
  const { w, p, m, r } = guardCase()
  recruit(p, 'guard')
  const before = p.cash
  tick(w)
  assert.equal(m.cash, 88)
  assert.equal(p.cash, before + 2 + 8)
  assert.equal(r.cash, 28)
  assert.equal(w.totals.fights, 1)
  assert.equal(w.totals.blocks, 1)
  assert.equal(w.totals.fees, 2)
  tick(w)
  assert.equal(m.pos, 'gray-fort-2')
  assert.equal(w.totals.fees, 2)
})

test('failed interception costs time but never robs the same convoy twice', () => {
  const { w, p, m, r } = guardCase()
  p.cargo.herb = 1
  tick(w)
  assert.equal(m.cargo.grain, 2)
  assert.equal(r.cargo.grain, 0)
  assert.equal(r.cargo.herb, 1)
  assert.equal(w.totals.stolen, 1)
  assert.equal(p.cash, 82)
  assert.equal(r.cash, 44)
  assert.equal(m.cash, 90)
  assert.equal(m.stall, 2)
  assert.equal(w.totals.fights, 1)
  assert.equal(w.totals.fees, 0)
})

test('cooldowns expire before scanning, independent of market priority', () => {
  for (const priority of [0, 4]) {
    const { w, p, r } = guardCase()
    w.actors = [p, r]
    p.priority = priority
    r.priority = 4 - priority
    p.mode = 'rest'
    p.cooldown = 1
    p.pos = 'gray-fort-3'
    r.mode = 'raid'
    r.pos = 'gray-fort-2'
    tick(w)
    assert.equal(r.pos, p.pos)
    assert.equal(w.totals.fights, 1)
  }
})

test('starting on the same road position fulfills pursuit before the target can leave', () => {
  const { w, p, r } = guardCase()
  w.actors = [p, r]
  p.pos = r.pos
  r.mode = 'move'
  r.goal = 'gray'
  command(w, { type: 'hunt', id: r.id })
  tick(w)
  assert.equal(p.mode, 'rest')
  assert.equal(w.totals.fights, 1)
})

function supplyRun(backhaul) {
  const w = createWorld()
  w.actors.splice(1)
  command(w, { type: 'work' })
  command(w, { type: 'reserve', to: 'iron', good: 'grain', limit: 2, backhaul })
  return w
}
test('a freight plan keeps its buyer across a closer market, without locking price', () => {
  const w = supplyRun(false),
    p = w.actors[0]
  run(w, 3)
  assert.equal(p.cargo.grain, 4)
  assert.equal(p.freight.to, 'iron')
  w.markets.gray.stock.grain = 0
  run(w, 3)
  assert.equal(p.cargo.grain, 4)
  assert.equal(p.goal, 'iron')
  run(w, 3)
  assert.equal(w.totals.supplied, 4)
  assert.equal(p.mode, 'work')
  assert.equal(p.errand, null)
  assert.equal(p.cargo.grain, 0)
})

test('resupply checks other deliveries again before committing cash and returns to the original order', () => {
  const w = supplyRun(false),
    p = w.actors[0]
  run(w, 2)
  w.markets.iron.stock.grain = 3
  tick(w)
  assert.equal(p.errand, null)
  assert.equal(p.cash, 90)
  assert.equal(p.mode, 'work')
  assert.equal(w.totals.supplied, 0)
})

test('a buyer disappearing after loading leaves the same goods available for resale', () => {
  const w = supplyRun(false),
    p = w.actors[0]
  run(w, 3)
  w.markets.iron.stock.grain = 12
  run(w, 3)
  assert.equal(p.errand.phase, 'resell')
  assert.equal(p.cargo.grain, 4)
  assert.equal(w.totals.supplied, 0)
  run(w, 8)
  assert.equal(p.errand, null)
  assert.equal(p.cargo.grain, 0)
  assert.equal(w.totals.supplied, 0)
})

test('outbound stock takes another tick, disabling future runs leaves this one intact', () => {
  const w = supplyRun(true),
    p = w.actors[0]
  run(w, 9)
  assert.equal(p.errand.phase, 'export')
  assert.equal(p.cargo.tools, 0)
  assert.ok(command(w, { type: 'reserve', limit: null }))
  tick(w)
  assert.equal(p.errand.phase, 'return')
  assert.ok(p.cargo.tools > 0)
  const saved = JSON.parse(JSON.stringify(w))
  run(w, 28)
  run(saved, 28)
  assert.deepEqual(saved, w)
  assert.equal(p.errand, null)
  assert.equal(p.reserve, null)
  assert.equal(w.totals.supplied, 4)
  assert.equal(w.markets.iron.history.length, 7)
})

test('manual movement interrupts a delivery without discarding the current load', () => {
  const w = supplyRun(false),
    p = w.actors[0]
  run(w, 3)
  command(w, { type: 'move', to: 'elm' })
  run(w, 3)
  assert.equal(p.pos, 'elm')
  assert.equal(p.cargo.grain, 4)
  assert.equal(p.errand, null)
  assert.equal(p.mode, 'rest')
})

test('no auto order overwrites a manual delivery or triggers while resting', () => {
  const w = createWorld()
  assert.equal(command(w, { type: 'reserve', to: 'iron', good: 'grain', limit: 8 }), false)
  assert.ok(command(w, { type: 'reserve', to: 'iron', good: 'grain', limit: 2 }))
  tick(w)
  assert.equal(w.actors[0].pos, 'gray')
  command(w, { type: 'supply', to: 'elm', good: 'tools' })
  run(w, 3)
  assert.equal(w.actors[0].pos, 'elm')
  assert.equal(w.totals.supplied, 0)
})
