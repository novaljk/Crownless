import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany } from '../src/company.js'
import { rankNeeds, assessNeed } from '../src/dispatch.js'
import { createMarkets } from '../src/market.js'

function setup() {
  const a = createCompany('us', '战团', 'gray', 'player')
  const w = { tick: 0, markets: createMarkets(), actors: [a] }
  return { w, a }
}

test('saving more resident nights per tick beats raw profit, ties favor earlier need', () => {
  const { w, a } = setup()
  const before = structuredClone(w)
  const rows = rankNeeds(w, a)
  assert.deepEqual(
    rows.map(({ to, arrival, saved, wages, net }) => [to, arrival, saved, wages, net]),
    [
      ['elm', 3, 2, 3, 5],
      ['fort', 8, 4, 6, 8],
      ['gray', 6, 3, 6, 8],
      ['iron', null, 0, 0, 0],
    ],
  )
  assert.match(rows[3].reason, /炉料/)
  assert.deepEqual(rankNeeds(w, a, 'grain'), rows.slice(1))
  assert.deepEqual(w, before)
  w.tick = 1
  assert.deepEqual(rankNeeds(w, a, 'all', w.tick), rows)
})

test('credit incoming units against earliest misses before testing arrival, including that night', () => {
  const { w, a } = setup()
  const [need] = rankNeeds(w, a, 'grain')
  const deal = { ...need.deal, length: 4 }
  const row = { ...need, incoming: 1 }
  assert.equal(assessNeed(row, deal, 17, a).saved, 3) // arrives tick 20
  assert.equal(assessNeed(row, deal, 18, a).saved, 2)
  assert.equal(assessNeed(row, { ...deal, count: 1 }, 18, a).saved, 1)
  assert.equal(assessNeed(row, deal, 25, a).saved, 1)
  assert.match(assessNeed(row, deal, 26, a).reason, /赶不上/)
})

test('allocated warehouse goods neither cover a public need nor inflate the quote', () => {
  const { w, a } = setup()
  const [initial] = rankNeeds(w, a)
  const m = createCompany('cart', '商队', 'iron', 'merchant')
  m.cargo.tools = 3
  m.freight = { to: 'elm', good: 'tools', allocations: { other: 2 }, depot: true }
  w.actors.push(m)
  w.rivals = {
    other: {
      to: 'elm',
      owner: 'other',
      good: 'tools',
      cash: 240,
      capacity: 8,
      bid: 24,
      cargo: { tools: 0 },
    },
  }
  const [partial] = rankNeeds(w, a, 'tools')
  assert.deepEqual(partial.deal, initial.deal)
  assert.equal(partial.saved, 1)
  assert.equal(rankNeeds(w, a)[0].to, 'fort')
  m.freight.allocations.other = 1
  const [covered] = rankNeeds(w, a, 'tools')
  assert.equal(covered.saved, 0)
  assert.match(covered.reason, /在途/)
})

test('packing and another wage day can change affordability, zero net remains eligible', () => {
  const { w, a } = setup()
  const [need] = rankNeeds(w, a, 'tools')
  a.secure = true
  assert.equal(rankNeeds(w, a, 'tools')[0].arrival, need.arrival + 1)
  const deal = { ...need.deal, length: 5, revenue: need.deal.cost + 6 }
  const even = assessNeed(need, deal, 1, a)
  assert.equal(even.net, 0)
  assert.equal(even.reason, '')
  deal.revenue--
  assert.match(assessNeed(need, deal, 1, a).reason, /路薪/)
  a.cash = 0
  assert.ok(rankNeeds(w, a).every((r) => r.reason && !r.deal))
})

test('new work requires an empty free hold but an existing job may recheck before loading', () => {
  const { w, a } = setup()
  const [need] = rankNeeds(w, a)
  a.errand = { to: need.to, good: need.good, phase: 'deliver' }
  assert.ok(rankNeeds(w, a).every((r) => r.reason))
  assert.deepEqual(assessNeed(need, need.deal, 1, a), need)
  delete a.errand
  a.pending = { type: 'buy', good: 'coal' }
  assert.ok(rankNeeds(w, a).every((r) => r.reason))
  delete a.pending
  a.cargo.tools = 1
  assert.ok(rankNeeds(w, a).every((r) => r.reason && !r.deal))
})
