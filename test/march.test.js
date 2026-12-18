import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick, proposal } from '../src/world.js'
import { recruit } from '../src/company.js'
import { travelView } from '../src/road-view.js'
import { createClock, sync } from '../src/clock.js'
import { quote } from '../src/market.js'
function road({ to = 'wheat', enemy = 'gray-wheat-1', policy = 'detour' } = {}) {
  const w = createWorld()
  const [a, , , , r] = w.actors
  w.actors = [a, r]
  r.pos = enemy
  r.mode = 'rest'
  command(w, { type: 'move', to })
  command(w, { type: 'routing', value: policy })
  return { w, a, r }
}
function run(w, n) {
  while (n-- > 0) tick(w)
}

test('total incapacity preserves the destination and resumes after recovery', () => {
  const { w, a } = road()
  for (const u of a.units) u.wounded = 2
  run(w, 4)
  assert.equal(a.pos, 'gray')
  assert.equal(a.goal, 'wheat')
  run(w, 3)
  assert.equal(a.pos, 'wheat')
  assert.equal(a.mode, 'rest')
})

test('the detour shown on the map is taken one edge at a time and committed through a save', () => {
  const { w, a, r } = road()
  const before = structuredClone(w)
  const view = travelView(w, a)
  assert.deepEqual(view.leg.path, ['elm', 'elm-wheat-1', 'wheat'])
  assert.deepEqual(w, before)
  tick(w)
  assert.equal(a.goal, 'wheat')
  assert.equal(a.pos, 'elm')
  r.cooldown = 5
  const restored = JSON.parse(JSON.stringify(w))
  run(w, 2)
  run(restored, 2)
  assert.deepEqual(w, restored)
  assert.equal(w.totals.detours, 1)
  assert.equal(w.totals.fights, 0)
  assert.equal(a.pos, 'wheat')
  assert.equal(a.mode, 'rest')
})

test('a cautious order waits twice at most, then moves and actually takes the risk', () => {
  const { w, a } = road({ to: 'fort', enemy: 'gray-fort-2', policy: 'cautious' })
  run(w, 2)
  assert.equal(w.totals.waits, 2)
  assert.equal(a.pos, 'gray')
  assert.ok(travelView(w, a).leg.forced)
  tick(w)
  assert.equal(a.pos, 'gray-fort-1')
  tick(w)
  assert.equal(a.pos, 'gray-fort-2')
  assert.equal(w.totals.injuries, 1)
  assert.equal(w.totals.losses, 1)
  run(w, 2)
  assert.equal(a.pos, 'fort')
  assert.equal(w.totals.waits, 2)
})

test('hazards are recalculated after the enemy leaves, without spending both waits', () => {
  const { w, a, r } = road({ to: 'fort', enemy: 'gray-fort-2', policy: 'cautious' })
  tick(w)
  r.pos = 'pine'
  tick(w)
  assert.equal(a.pos, 'gray-fort-1')
  assert.equal(w.totals.waits, 1)
})

test('a threat from an enemy leaving cooldown uses the same snapshot in preview and movement', () => {
  for (const n of [1, 2]) {
    const { w, a, r } = road()
    r.cooldown = n
    const leg = travelView(w, a).leg
    tick(w)
    assert.equal(a.pos, leg.path[0])
    assert.equal(a.pos, n === 1 ? 'elm' : 'gray-wheat-1')
  }
})

test('loss-only still avoids the cost of a forced victory, but accepts an unhurt win', () => {
  for (const guarded of [false, true]) {
    const { w, a } = road()
    if (guarded) recruit(a, 'guard')
    command(w, { type: 'stance', value: 'adaptive' })
    command(w, { type: 'lossOnly', value: true })
    tick(w)
    assert.equal(w.totals.playerWins, guarded ? 1 : 0)
    assert.equal(w.totals.detours, guarded ? 0 : 1)
    assert.equal(w.totals.injuries, 0)
  }
})

test('adaptive uses strength only when needed and escape costs an actual turn', () => {
  const { w, a, r } = road({ policy: 'fast' })
  command(w, { type: 'stance', value: 'adaptive' })
  recruit(a, 'scout')
  recruit(r, 'guard')
  tick(w)
  assert.equal(w.totals.escapes, 1)
  assert.equal(a.pos, 'gray-wheat-1')
  assert.equal(w.totals.fights, 0)
  tick(w)
  assert.equal(a.pos, 'gray-wheat-1')
  tick(w)
  assert.equal(a.pos, 'wheat')
  const b = road({ policy: 'fast' })
  command(b.w, { type: 'stance', value: 'adaptive' })
  tick(b.w)
  assert.equal(b.w.totals.injuries, 1)
  assert.equal(b.w.totals.playerWins, 1)
})

test('scouting a delay reserves additional wages before any cargo is bought', () => {
  const { w, a } = road({ to: 'fort', enemy: 'gray-fort-2', policy: 'fast' })
  // Gray → Fort → Wheat and both handling ticks take 12 ticks, with no slack.
  const req = { to: 'wheat', good: 'herb', from: 'fort' }
  w.markets.fort.stock.herb = 10
  w.markets.wheat.stock.herb = 0
  const base = proposal(w, a, req)
  command(w, { type: 'routing', value: 'cautious' })
  const warned = proposal(w, a, req)
  assert.equal(warned.length, base.length + 2)
  assert.equal(warned.allowance, 2)
  const ask = quote(w.markets.fort, 'herb').buy
  a.cash = ask + Math.ceil(base.length / 4) * 3
  assert.equal(proposal(w, a, req), null)
  command(w, { type: 'routing', value: 'fast' })
  assert.equal(proposal(w, a, req).count, 1)
})

test('patrol and pursuit may intercept instead of evading; a hired escort stays with the employer', () => {
  const { w, a, r } = road({ policy: 'cautious' })
  command(w, { type: 'hunt', id: r.id })
  tick(w)
  assert.equal(a.pos, r.pos)
  assert.equal(w.totals.fights, 1)
  const c = road({ policy: 'cautious' })
  const m = createWorld().actors[1]
  m.pos = 'gray'
  m.mode = 'move'
  m.goal = 'wheat'
  c.w.actors.push(m)
  command(c.w, { type: 'escort', id: m.id })
  tick(c.w)
  assert.equal(c.a.pos, m.pos)
  assert.equal(c.w.totals.detours, 0)
})

test('paused, incremental and catch-up play can all restore a cautious supply trip', () => {
  const w = createWorld()
  command(w, { type: 'routing', value: 'cautious' })
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'reserve', to: 'iron', good: 'grain', limit: 2, backhaul: true })
  command(w, { type: 'escort', id: 'cart' })
  const copy = JSON.parse(JSON.stringify(w))
  const c = createClock(0)
  c.running = true
  run(w, 336)
  sync(c, 336 * c.ms, () => tick(copy))
  assert.deepEqual(w, copy)
  assert.ok(w.totals.supplied > 0)
})
