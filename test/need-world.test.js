import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick, command } from '../src/world.js'
import { supplyCheck } from '../src/freight.js'
const tools = { type: 'aid', to: 'elm', from: 'gray', good: 'tools' }
const automatic = { type: 'reserve', policy: 'needs', good: 'all', gap: 3 }
function run(w, n) {
  for (let i = 0; i < n; i++) tick(w)
}
test('全境救急按可补数量选取实际公售单，保留原护卫和约定间隔', () => {
  const w = createWorld(),
    [a] = w.actors
  assert.ok(command(w, { type: 'escort', id: 'cart' }))
  assert.ok(command(w, automatic))
  const { deal, row } = supplyCheck(w, a)
  assert.equal(row.saved, 2)
  assert.equal(deal.to, 'elm')
  tick(w)
  assert.equal(a.cash, 61)
  assert.equal(a.cargo.tools, 2)
  assert.equal(a.errand.from, 'gray')
  assert.equal(a.errand.gap, 3)
  command(w, { type: 'reserve', limit: null })
  run(w, 2)
  assert.equal(a.mode, 'escort')
  assert.equal(a.job.id, 'cart')
  assert.equal(w.totals.supplied, 2)
  assert.equal(w.totals.fees, 0)
  assert.equal(w.totals.supplyTicks, 3)
  assert.equal(a.cash, 98)
  assert.equal(a.errand, null)
  assert.equal(a.reserveAfter, 16)
  assert.equal(a.reserve, null)
  command(w, { ...automatic, gap: 1 })
  assert.match(supplyCheck(w, a).reason, /12 刻/)
  run(w, 12)
  assert.equal(w.totals.supplyTicks, 3)
})
test('临时救急可从休整出发，改派保留现货且不产生保供收入', () => {
  const w = createWorld(),
    [a] = w.actors
  assert.ok(command(w, automatic))
  tick(w)
  assert.equal(a.mode, 'rest')
  assert.ok(!a.errand)
  assert.ok(command(w, tools))
  assert.equal(a.cash, 90)
  assert.equal(a.cargo.tools, 0)
  assert.equal(a.mode, 'rest')
  assert.ok(!command(w, tools))
  tick(w)
  assert.equal(a.cargo.tools, 2)
  command(w, { type: 'move', to: 'elm' })
  tick(w)
  assert.ok(!a.errand)
  assert.equal(a.reserve.policy, 'needs')
  assert.equal(a.cargo.tools, 2)
  assert.equal(w.totals.supplied, 0)
})
test('没有公售需求、指定货源已变、履约中或手动旅行时拒绝改派', () => {
  const w = createWorld(),
    [a] = w.actors
  const rejected = (cmd) => {
    const before = structuredClone(w)
    assert.equal(command(w, cmd), false)
    assert.deepEqual(w, before)
  }
  for (const bad of [
    { gap: 0 },
    { gap: 2 },
    { gap: '7' },
    { policy: 'other' },
    { good: 'constructor' },
    { good: ['grain'] },
    { backhaul: true },
  ])
    rejected({ ...automatic, ...bad })
  rejected({ ...tools, from: 'wheat' })
  rejected({ ...tools, to: 'iron', good: 'grain', from: 'wheat' })
  command(w, { type: 'move', to: 'wheat' })
  rejected(tools)
  command(w, { type: 'patrol' })
  a.shift = { pos: 'gray-fort-1' }
  rejected(tools)
  delete a.shift
  a.breakaway = 1
  rejected(tools)
  a.breakaway = 0
  a.cargo.grain = 1
  rejected(tools)
})
test('同行补上居民所需时停止空驶；哪怕当日市场仍有收购空间也不抢卖', () => {
  const w = createWorld(),
    [a] = w.actors
  w.actors = [a]
  command(w, { type: 'work' })
  command(w, { ...automatic, good: 'grain' })
  tick(w)
  assert.equal(a.errand.to, 'fort')
  assert.equal(a.errand.from, 'bell')
  assert.equal(a.pos, 'gray-fort-1')
  run(w, 2)
  const early = structuredClone(w)
  tick(w)
  early.markets.fort.stock.grain = 7
  run(early, 2)
  assert.equal(early.markets.fort.stock.grain, 6)
  assert.equal(early.actors[0].pos, 'bell')
  assert.equal(early.actors[0].errand.to, 'fort')
  w.markets.fort.stock.grain = 7
  tick(w)
  assert.equal(a.pos, 'fort')
  assert.equal(a.errand, null)
  assert.equal(w.totals.supplied, 0)
  assert.equal(a.cargo.grain, 0)
  assert.equal(a.cash, 87)
  assert.equal(a.reserveAfter, w.tick + 13)
})
test('装货后买家变卦就保留余货另售，绝不把改卖当作救急', () => {
  const w = createWorld(),
    [a] = w.actors
  w.actors = [a]
  command(w, { type: 'patrol' })
  command(w, automatic)
  tick(w)
  w.markets.elm.stock.tools = 7
  command(w, { ...automatic, good: 'grain', gap: 7 })
  tick(w)
  assert.equal(a.errand.phase, 'resell')
  assert.equal(a.cargo.tools, 2)
  assert.equal(a.errand.gap, 3)
  run(w, 10)
  assert.equal(w.totals.supplied, 0)
  assert.equal(a.cargo.tools, 0)
  assert.equal(a.errand, null)
  assert.equal(a.reserve.gap, 7)
})
test('最后一件被劫也保留原令间隔，旧存档按四刻恢复', () => {
  for (const policy of ['needs', 'fixed']) {
    const w = createWorld(),
      [a, , , , b] = w.actors
    w.actors = [a, b]
    b.mode = 'rest'
    b.pos = 'gray-fort-1'
    a.cargo.grain = 2
    a.freight = { to: 'fort', from: 'gray', good: 'grain', loadedAt: 0 }
    a.errand = {
      phase: 'deliver',
      to: 'fort',
      good: 'grain',
      from: 'gray',
      ...(policy === 'needs' ? { policy, gap: 7 } : { limit: 4 }),
    }
    a.mode = 'patrol'
    delete w.totals.supplyTicks
    tick(w)
    assert.equal(a.cargo.grain, 0)
    assert.equal(a.errand, null)
    assert.equal(a.reserveAfter, policy === 'needs' ? 30 : 6)
    assert.equal(w.totals.supplyTicks, 1)
    assert.equal(w.totals.supplied, 0)
  }
})
