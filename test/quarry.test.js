import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { bestBounty, rankBounties } from '../src/quarry.js'

function setup() {
  const a = createCompany('us', '战团', 'gray', 'player')
  recruit(a, 'guard')
  a.mode = 'patrol'
  a.stance = 'guard'
  const b = createCompany('band', '山寇', 'gray-fort-1', 'raider')
  b.mode = 'raid'
  const order = {
    source: 'gray',
    amount: 18,
    issuedAt: 1,
    through: 29,
    victim: 'cart',
    second: null,
    pos: 'gray-iron-1',
  }
  const w = { tick: 3, actors: [a, b], bounties: { band: order } }
  return { w, a, b, order }
}

function another(w, pos) {
  const other = createCompany('other', '散兵', pos, 'raider')
  w.actors.push(other)
  w.bounties.other = { ...w.bounties.band }
  return other
}

test('a reachable sorting window outranks a better immediate score, including its final tick', () => {
  const { w, a, b, order } = setup()
  another(w, 'gray-wheat-1')
  b.pos = 'gray-fort-3'
  b.cooldown = b.sorting = 3
  b.cargo.grain = 2
  order.through = 6
  const before = structuredClone(w)
  const [urgent, close] = rankBounties(w, a)
  assert.deepEqual(urgent, {
    id: 'band',
    pos: 'gray-fort-3',
    steps: 3,
    eta: 6,
    net: 14,
    reason: '',
    amount: 18,
    through: 6,
    score: 14 / 3,
  })
  assert.equal(close.score, 14)
  assert.deepEqual(bestBounty(w, a), urgent)
  assert.deepEqual(w, before)

  // In the planner the last sorting tick has already decremented to zero.
  a.pos = 'gray-fort-2'
  b.cooldown = b.sorting = 0
  w.tick = b.sortingAt = 6
  w.bounties.other.amount = 100
  assert.equal(bestBounty(w, a, w.tick).id, b.id)
  assert.equal(bestBounty(w, a).id, 'other')
})

test('the next-tick preview and the planner agree about both cooldowns', () => {
  const { w, a, b } = setup()
  a.cooldown = 2
  b.cooldown = b.sorting = 3
  const next = bestBounty(w, a)
  assert.equal(next.eta, 6)
  w.tick++
  a.cooldown--
  b.cooldown--
  b.sorting--
  assert.deepEqual(bestBounty(w, a, w.tick), next)
  a.pos = b.pos
  b.sorting = 0
  assert.equal(bestBounty(w, a, w.tick), null)
  b.cooldown = a.cooldown = 0
  assert.equal(bestBounty(w, a, w.tick).steps, 0)
  assert.equal(bestBounty(w, a, w.tick).eta, w.tick)
})

test('the same victim cannot claim until another victim opens the award', () => {
  const { w, a, order } = setup()
  order.victim = a.id
  assert.equal(bestBounty(w, a), null)
  assert.equal(rankBounties(w, a)[0].amount, 0)
  order.second = 'pack'
  assert.equal(bestBounty(w, a).amount, 18)
  w.bounties.band = { source: 'gray', amount: 18 }
  assert.equal(bestBounty(w, a).through, w.tick + 1 + 28)
  assert.equal(w.bounties.band.through, undefined)
})

test('unreachable, expired, unsafe and unprofitable orders stay on the board', () => {
  const { w, a, b, order } = setup()
  const rejected = () => {
    assert.equal(bestBounty(w, a), null)
    assert.ok(rankBounties(w, a)[0].reason)
  }
  b.pos = 'gray'
  rejected()
  b.pos = 'pine-bell-1'
  order.through = 8
  rejected()
  order.through = 3
  rejected()
  order.through = 29
  order.amount = 8
  assert.equal(rankBounties(w, a)[0].net, 0)
  rejected()
  order.amount = 18
  assert.equal(bestBounty(w, a).net, 10)
  recruit(b, 'guard')
  rejected()
  b.units.forEach((u) => (u.wounded = 2))
  rejected()
  w.actors.pop()
  rejected()
})

test('adjacent forced flanking accounts for the detached guard, without reading enemy orders', () => {
  const { w, a, b } = setup()
  a.flank = 'always'
  assert.match(rankBounties(w, a)[0].reason, /包抄/)
  b.goal = 'fort'
  assert.equal(bestBounty(w, a), null)
  a.flank = 'safe'
  assert.equal(bestBounty(w, a).id, b.id)
  a.flank = 'always'
  b.withdrawUntil = 4
  assert.equal(bestBounty(w, a).id, b.id)
})

test('ordinary awards compare net pay per tick, stable across array and save ordering', () => {
  const { w, a } = setup()
  another(w, 'gray-iron-2')
  w.bounties.other.amount = 24
  assert.equal(bestBounty(w, a).id, 'band')
  w.bounties.other.amount = 34
  assert.equal(bestBounty(w, a).id, 'other')
  const expected = rankBounties(w, a)
  w.actors.reverse()
  w.bounties = Object.fromEntries(Object.entries(w.bounties).reverse())
  assert.deepEqual(rankBounties(JSON.parse(JSON.stringify(w)), a), expected)
})
