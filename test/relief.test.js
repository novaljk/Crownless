import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { advance } from '../src/map.js'
import { rankRelief } from '../src/relief.js'

const one = 'gray-fort-1'
const two = 'gray-fort-2'
const three = 'gray-fort-3'

function setup() {
  const a = createCompany('us', '战团', one, 'player')
  a.stance = 'guard'
  recruit(a, 'guard')
  const m = createCompany('cart', '商车', two, 'merchant')
  m.freight = { good: 'coal', to: 'fort', loadedAt: 1 }
  m.cargo.coal = 5
  m.stance = 'avoid'
  const b = createCompany('band', '匪队', three, 'raider')
  const w = { tick: 3, actors: [a, m, b] }
  return { a, m, b, w }
}

test('a swap calls for the enemy landing, not the wagon landing', () => {
  const { a, w } = setup()
  const [row] = rankRelief(w, a)
  assert.deepEqual(row, {
    merchant: 'cart', enemy: 'band', from: two, to: three, pos: two,
    steps: 1, eta: 1, crossing: true, reason: '',
  })
  const moves = { cart: three, band: two, us: row.pos }
  assert.deepEqual(advance(structuredClone(w.actors), moves), [['us', 'band'], ['cart', 'band']])
  a.pos = 'fort'
  assert.match(rankRelief(w, a)[0].reason, /赶不到/)
  assert.deepEqual(advance(w.actors, { ...moves, us: three }), [['us', 'cart'], ['cart', 'band']])
})

test('leaving town against an incoming raider requires crossing the same edge', () => {
  const { a, m, b, w } = setup()
  a.pos = m.pos = 'gray'
  b.pos = one
  const [exit] = rankRelief(w, a)
  assert.equal(exit.pos, one)
  assert.equal(exit.reason, '')
  assert.equal(exit.crossing, true)
  a.pos = one
  assert.match(rankRelief(w, a)[0].reason, /同步出镇/)
  m.pos = three
  b.pos = 'fort'
  assert.equal(rankRelief(w, a)[0].pos, three)
  m.pos = 'bell'
  assert.deepEqual(rankRelief(w, a), [])
})

test('a stopped raider can fight on its last sorting tick, but cannot reach another point', () => {
  const { a, b, w } = setup()
  a.pos = two
  b.sorting = 3
  b.cooldown = 1
  const [row] = rankRelief(w, a)
  assert.equal(row.pos, three)
  assert.equal(row.crossing, false)
  assert.equal(row.reason, '')
  b.pos = 'fort'
  assert.deepEqual(rankRelief(w, a), [])
  b.pos = three
  b.cooldown = 3
  assert.deepEqual(rankRelief(w, a), [])
})

test('overlapping delays precede packing, cooldown only gates combat, horizon ends on tick three', () => {
  const { a, m, b, w } = setup()
  m.pos = a.pos = 'gray'
  m.stall = m.breakaway = 1
  m.packing = 5
  b.sorting = b.cooldown = m.cooldown = a.cooldown = 3
  b.pos = one
  assert.equal(rankRelief(w, a)[0].eta, 3)
  assert.equal(rankRelief(w, a)[0].reason, '')
  a.cooldown = 4
  assert.match(rankRelief(w, a)[0].reason, /休战/)
  m.stall = 2
  assert.deepEqual(rankRelief(w, a), [])
})

test('stalled wagons are still vulnerable in the field, guarded shifts can cover them', () => {
  const { a, m, w } = setup()
  m.stall = 1
  const [row] = rankRelief(w, a)
  assert.equal(row.from, row.to)
  assert.equal(row.reason, '')
  const guard = createCompany('watch', '巡卫', two, 'guard')
  guard.shift = { pos: two, served: 3, through: 4 }
  w.actors.push(guard)
  assert.match(rankRelief(w, a)[0].reason, /已有守军/)
  guard.cooldown = 2
  assert.equal(rankRelief(w, a)[0].reason, '')
  a.shift = { pos: one }
  assert.match(rankRelief(w, a)[0].reason, /正在值守/)
})

test('the wagon must have physical cargo, an announced destination and face a likely defeat', () => {
  const { a, m, b, w } = setup()
  m.cargo.coal = 0
  assert.deepEqual(rankRelief(w, a), [])
  m.cargo.coal = 1
  m.freight.to = null
  assert.deepEqual(rankRelief(w, a), [])
  m.freight.to = 'fort'
  b.recovering = true
  assert.deepEqual(rankRelief(w, a), [])
  b.recovering = false
  recruit(m, 'scout')
  assert.deepEqual(rankRelief(w, a), [])
})

test('terrain, readiness and stance matter, an escape does not count as a rescue', () => {
  const { a, w } = setup()
  a.units.pop()
  assert.match(rankRelief(w, a)[0].reason, /无法取胜/)
  a.kit = 1
  a.tactic = 'line'
  assert.equal(rankRelief(w, a)[0].reason, '')
  a.stance = 'avoid'
  recruit(a, 'scout')
  assert.match(rankRelief(w, a)[0].reason, /无法取胜/)
  for (const unit of a.units) unit.wounded = 1
  assert.match(rankRelief(w, a)[0].reason, /无人可战/)
})

test('nearer deadlines come first, without reading orders or changing the world', () => {
  const { a, m, b, w } = setup()
  a.pos = two
  const other = createCompany('other', '另一队', 'bell', 'raider')
  w.actors.push(other)
  const rows = rankRelief(w, a)
  assert.deepEqual(rows.map((r) => [r.enemy, r.eta]), [['band', 1], ['other', 2]])
  w.actors.reverse()
  b.intent = { id: 'us' }
  m.goal = b.goal = other.ambush = 'reed'
  const before = structuredClone(w)
  assert.deepEqual(rankRelief(w, a), rows)
  assert.deepEqual(w, before)
})
