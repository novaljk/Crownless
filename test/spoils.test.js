import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, proposal, tick } from '../src/world.js'
import { recruit } from '../src/company.js'
import { trade } from '../src/market.js'
import { forecast } from '../src/road-view.js'
import { raidTarget } from '../src/raids.js'

const road = 'gray-wheat-1'
function caravan(n = 2) {
  const w = createWorld()
  const [p, m, , , r] = w.actors
  w.actors = [p, m, r]
  r.mode = 'rest'
  r.pos = road
  m.freight = { from: 'wheat', to: 'gray', good: 'grain', loadedAt: 0 }
  m.cargo.grain = n
  return { w, p, m, r }
}

test('a cashless load can draw an attack and leave a report even on a crossing', () => {
  const { w, m, r } = caravan(3)
  m.pos = road
  m.cash = 0
  m.goal = 'gray'
  r.pos = 'gray'
  r.mode = 'move'
  r.goal = road
  assert.equal(raidTarget(w, r)?.id, m.id)
  tick(w)
  assert.equal(m.pos, 'gray')
  assert.equal(r.pos, road)
  assert.equal(w.raids[road].name, m.name)
  assert.equal(m.cargo.grain, 1)
  assert.equal(m.freight.to, 'gray')
  assert.equal(m.stall, 2)
  assert.equal(r.cargo.grain, 2)
  assert.equal(w.totals.sold, 0)
})

test('loss of the last item stops a one-off shipment or aborts an automatic delivery', () => {
  for (const supply of [false, true]) {
    const { w, p, r } = caravan()
    w.actors = [p, r]
    p.pos = 'wheat'
    if (supply) command(w, { type: 'supply', to: 'gray', good: 'grain' })
    else {
      command(w, { type: 'patrol' })
      p.errand = { phase: 'deliver', from: 'wheat', to: 'gray', good: 'grain', backhaul: true }
    }
    p.freight = { from: 'wheat', to: 'gray', good: 'grain' }
    p.cargo.grain = 2
    tick(w)
    assert.equal(p.mode, supply ? 'rest' : 'patrol')
    assert.ok(!p.errand && !p.goal && !p.freight)
    if (!supply) assert.equal(p.reserveAfter, 6)
    assert.equal(p.stall, 2)
    assert.equal(w.totals.playerStolen, 2)
    assert.equal(w.totals.supplied, 0)
  }
})

test('a pursuit waits next to the captured cargo and takes it on the third tick', () => {
  const { w, p, r } = caravan()
  recruit(p, 'guard')
  tick(w)
  assert.equal(r.sorting, 3)
  assert.match(forecast(p, r), /可夺回粮食 × 2/)
  command(w, { type: 'hunt', id: r.id })
  for (const left of [2, 1]) {
    tick(w)
    assert.equal(p.pos, r.pos)
    assert.equal(p.mode, 'hunt')
    assert.equal(r.sorting, left)
    assert.equal(w.totals.fights, 1)
  }
  tick(w)
  assert.equal(w.totals.fights, 2)
  assert.equal(p.mode, 'rest')
  assert.equal(w.totals.playerRecovered, 2)
  assert.equal(p.cargo.grain, 2)
  assert.ok(!p.salvage)
  assert.equal(r.cargo.grain, 0)
})

test('pre-move ambush always leaves three full ticks before a sale, in either actor order', () => {
  for (const reverse of [false, true]) {
    const { w, p, r } = caravan()
    w.actors = reverse ? [r, p] : [p, r]
    p.pos = r.pos = road
    p.cargo.grain = 2
    r.mode = 'raid'
    command(w, { type: 'hunt', id: r.id })
    tick(w)
    for (let left = 3; left >= 0; left--) {
      assert.equal(r.sorting, left)
      assert.equal(r.pos, road)
      assert.equal(w.totals.fenced, 0)
      tick(w)
    }
    assert.equal(r.pos, 'gray')
    const before = r.cash
    const save = JSON.parse(JSON.stringify(w))
    tick(w)
    assert.equal(w.totals.fenced, 2)
    assert.equal(r.cash - before, w.totals.fenceIncome)
    assert.equal(w.markets.gray.stock.grain, 5)
    tick(w)
    tick(tick(save))
    assert.deepEqual(JSON.parse(JSON.stringify(w)), save)
    assert.equal(w.totals.fenced, 2)
  }
})

test('a patrol sells only the recovered share and resumes its post', () => {
  const { w, p, r } = caravan()
  recruit(p, 'guard')
  p.cargo.grain = 1
  tick(w)
  command(w, { type: 'watch', to: road })
  tick(tick(tick(w)))
  assert.equal(p.cargo.grain, 3)
  assert.equal(p.salvage.grain, 2)
  tick(w)
  assert.equal(p.haul.to, 'gray')
  tick(w)
  assert.equal(p.cargo.grain, 1)
  assert.equal(w.totals.playerSales, 2)
  tick(w)
  assert.equal(p.pos, road)
})

test('risk estimates use the loaded route, seven days of news and one extra tick of wages', () => {
  const { w, p, r } = caravan()
  const job = { from: 'wheat', to: 'gray', good: 'grain' }
  p.pos = 'wheat'
  w.actors = [p]
  command(w, { type: 'secure', value: 'risk' })
  const base = proposal(w, p, job)
  assert.equal(base.packing, 0)
  w.raids = { 'gray-fort-1': { tick: 0 } }
  assert.equal(proposal(w, p, job).packing, 0)
  w.raids[road] = { tick: 0 }
  w.tick = 27
  assert.equal(proposal(w, p, job).length, base.length + 1)
  p.cash = base.cost + 3
  assert.ok(proposal(w, p, job).count < base.count)
  w.tick = 28
  assert.equal(proposal(w, p, job).count, base.count)
  w.actors.push(r)
  assert.equal(proposal(w, p, job).packing, 1)
})

test('packing occupies a full tick, survives reassignment and expires with the physical goods', () => {
  const { w, p, r } = caravan()
  w.actors = [p, r]
  p.pos = 'wheat'
  command(w, { type: 'secure', value: true })
  command(w, { type: 'supply', to: 'gray', good: 'grain' })
  tick(w)
  assert.equal(p.packing, 4)
  assert.ok(!p.secured)
  tick(w)
  assert.equal(p.pos, 'wheat')
  assert.equal(w.totals.packed, 1)
  command(w, { type: 'move', to: 'gray' })
  tick(w)
  assert.equal(p.stall, 2)
  assert.equal(p.cargo.grain, 4)
  assert.equal(w.totals.stolen, 0)
  assert.equal(w.totals.losses, 1)
  tick(tick(tick(w)))
  assert.equal(p.pos, 'gray')
  for (let i = 0; i < 4; i++) assert.ok(trade(w.markets.gray, p, 'grain', 'sell'))
  assert.ok(!p.secured)
})
