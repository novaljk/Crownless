import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany } from '../src/company.js'
import { createMarkets } from '../src/market.js'
import { careCaps, carePolicies, carePlan, treatmentQuote, treat } from '../src/care.js'

const note = () => {}
function setup() {
  const a = createCompany('us', '战团', 'gray', 'player')
  const w = {
    tick: 5,
    markets: createMarkets(),
    totals: { careTicks: 0, treatments: 0, herbSpent: 0 },
  }
  a.mode = 'patrol'
  a.busy = false
  a.units[1].wounded = 2
  a.units[1].hurtDay = 1
  return { a, w, market: w.markets.gray }
}

test('old saves keep moving; local rest and return orders never overwrite the original job', () => {
  const { a, w } = setup()
  assert.deepEqual(careCaps, [0, 10, 14, 18])
  assert.equal(carePolicies.continue, '照常行动')
  a.pos = 'gray-iron-2'
  a.mode = 'watch'
  a.job = { to: 'gray-wheat-1', contract: true }
  assert.equal(carePlan(w, a, note), null)
  a.care = 'continue'
  assert.equal(carePlan(w, a, note), null)
  a.care = 'town'
  assert.deepEqual(carePlan(w, a, note), { goal: 'iron' })
  assert.equal(a.tending, true)
  assert.equal(a.pos, 'gray-iron-2')
  assert.equal(a.busy, false)
  a.care = 'camp'
  a.careMax = 18
  assert.deepEqual(carePlan(w, a, note), { goal: null })
  assert.equal(a.busy, false)
  assert.equal(a.mode, 'watch')
  assert.equal(a.job.to, 'gray-wheat-1')
  assert.deepEqual(w.totals, { careTicks: 2, treatments: 0, herbSpent: 0 })
})

test('care respects freight, commitments, active recovery and one-off commands', () => {
  const { a, w } = setup()
  a.care = 'town'
  a.careMax = 18
  for (const key of ['errand', 'shift', 'recovering', 'haul', 'salvage', 'pending', 'freight']) {
    assert.equal(carePlan(w, { ...a, [key]: true }, note), null)
  }
  for (const mode of ['move', 'hunt', 'work', 'rest', 'supply']) {
    assert.equal(carePlan(w, { ...a, mode }, note), null)
  }
  assert.equal(carePlan(w, { ...a, kind: 'merchant' }, note), null)
  a.cargo.grain = 1
  assert.equal(carePlan(w, a, note), null)
  a.cargo.grain = 0
  a.units[1].wounded = 0
  assert.equal(carePlan(w, a, note), null)
  assert.deepEqual(w.totals, { careTicks: 0, treatments: 0, herbSpent: 0 })
})

test('automatic purchases require an affordable, stocked market and six days of wages', () => {
  for (const [cap, cash, stock] of [[0, 90, 2], [14, 90, 2], [18, 33, 2], [18, 90, 0]]) {
    const { a, w, market } = setup()
    a.care = 'town'
    a.careMax = cap
    a.cash = cash
    market.stock.herb = stock
    assert.deepEqual(carePlan(w, a, note), { goal: null })
    assert.equal(a.busy, false)
    assert.equal(a.cash, cash)
    assert.equal(market.stock.herb, stock)
    assert.equal(a.units[1].wounded, 2)
    assert.equal(w.totals.careTicks, 1)
  }
  for (const mode of ['trade', 'patrol', 'watch', 'contract', 'escort']) {
    const { a, w, market } = setup()
    a.mode = mode
    a.care = mode === 'trade' ? 'camp' : 'town'
    a.careMax = 18
    a.cash = 34
    assert.deepEqual(carePlan(w, a, note), { goal: null })
    assert.equal(a.cash, 18)
    assert.equal(market.cash, 136)
    assert.equal(market.stock.herb, 1)
    assert.equal(a.units[1].wounded, 0)
    assert.equal(a.busy, true)
    assert.deepEqual(w.totals, { careTicks: 1, treatments: 1, herbSpent: 16 })
  }
})

test('manual treatment buys one fresh herb for the longest injury even when fully loaded', () => {
  const { a, w, market } = setup()
  a.units[0].wounded = 1
  a.cargo.herb = a.capacity
  a.secured = { good: 'herb', count: 4 }
  a.cash = 16
  const before = structuredClone({ a, w })
  assert.deepEqual(treatmentQuote(w, a), { price: 16, reason: '' })
  assert.deepEqual({ a, w }, before)
  assert.ok(treat(w, a, note, false, 16))
  assert.equal(a.cash, 0)
  assert.equal(market.stock.herb, 1)
  assert.deepEqual(a.cargo, before.a.cargo)
  assert.deepEqual(a.secured, before.a.secured)
  assert.deepEqual(a.units.map((u) => u.wounded), [1, 0, 0])
  assert.equal(a.units[1].hurtDay, undefined)
  assert.deepEqual(w.totals, { careTicks: 0, treatments: 1, herbSpent: 16 })
})

test('equal injuries use roster order and a stale price limit cannot overspend', () => {
  const { a, w, market } = setup()
  a.units[0].wounded = 2
  const { price } = treatmentQuote(w, a)
  market.stock.herb--
  assert.equal(treat(w, a, note, false, price), false)
  assert.equal(a.busy, false)
  assert.equal(market.cash, 120)
  assert.equal(a.cash, 90)
  assert.equal(treat(w, a, note), true)
  assert.deepEqual(a.units.map((u) => u.wounded), [0, 2, 0])
  assert.equal(w.totals.herbSpent, 17)
})

test('skip automatic medicine only if this night will heal the chosen patient', () => {
  const { a, w } = setup()
  a.care = 'camp'
  a.careMax = 18
  w.tick = 8
  assert.ok(treatmentQuote(w, a, true).reason)
  assert.deepEqual(carePlan(w, a, note), { goal: null })
  assert.equal(a.busy, false)
  assert.equal(treatmentQuote(w, a).reason, '')
  a.busy = true
  assert.equal(treatmentQuote(w, a, true).reason, '')
  a.units[1].wounded = 1
  assert.ok(treatmentQuote(w, a, true).reason)
  a.units[1].hurtDay = 2
  assert.equal(treatmentQuote(w, a, true).reason, '')
  assert.equal(treat(w, a, note, true), true)
})

test('no purchase outside town or without a ready member', () => {
  const { a, w } = setup()
  a.pos = 'gray-fort-1'
  assert.equal(treatmentQuote(w, a).price, null)
  assert.equal(treat(w, a, note), false)
  a.pos = 'gray'
  for (const u of a.units) u.wounded = 1
  assert.equal(treat(w, a, note), false)
  assert.equal(a.cash, 90)
  assert.equal(w.totals.treatments, 0)
})
