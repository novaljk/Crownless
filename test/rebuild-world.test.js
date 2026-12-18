import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { recruit, roles } from '../src/company.js'

const rebuild = (w, role = 'guard') => command(w, { type: 'rebuild', role })
const copy = (w) => JSON.parse(JSON.stringify(w))
const post = 'gray-wheat-1'

test('首战失利后返城、招人各花一刻，保留原巡路与实战记录，读档不重复收费', () => {
  const w = createWorld()
  const [a] = w.actors
  assert.ok(command(w, { type: 'patrol' }))
  tick(w)
  assert.equal(w.totals.losses, 1)
  const veteran = a.units.find((u) => u.wounded)
  const cash = a.cash
  const start = w.tick
  assert.ok(rebuild(w))
  assert.equal(w.tick, start)
  assert.equal(a.rebuild.started, start)
  assert.equal(a.rebuild.role, 'guard')
  assert.equal(a.cash, cash)
  tick(w)
  assert.equal(a.pos, 'gray')
  assert.equal(a.units.length, 3)
  const restored = copy(w)
  for (const game of [w, restored]) {
    const [party] = game.actors
    tick(game)
    assert.equal(party.units.length, 4)
    assert.equal(party.units.at(-1).role, 'guard')
    assert.equal(party.units.at(-1).xp, 0)
    assert.equal(party.cash, cash - roles.guard.price)
    assert.equal(party.pos, 'gray')
    assert.equal(party.mode, 'patrol')
    assert.ok(!party.rebuild)
    assert.equal(game.lastRebuild.tick, game.tick)
    assert.equal(game.lastRebuild.role, 'guard')
    assert.equal(game.lastRebuild.started, start)
    assert.equal(game.lastRebuild.price, roles.guard.price)
    assert.equal(game.totals.rebuildTicks, 2)
    assert.equal(game.automation.current.start, 0)
    assert.equal(game.automation.current.losses, 1)
    for (let i = 0; i < 16; i++) tick(game)
    assert.equal(game.totals.rebuildHires, 1)
    assert.equal(game.totals.rebuildSpent, roles.guard.price)
    assert.equal(game.totals.rebuildTicks, 2)
  }
  assert.ok(a.units.includes(veteran))
  assert.deepEqual(copy(w), copy(restored))
})

test('钱少一金先理货，够招募费和六日新军饷才花下一刻招人', () => {
  const w = createWorld()
  const [a] = w.actors
  const threshold = roles.scout.price + 6 * (a.units.length + 1)
  a.cash = threshold - 1
  const market = w.markets.gray
  const before = market.cash
  assert.ok(command(w, { type: 'watch', to: post, contract: true }))
  assert.ok(rebuild(w, 'scout'))
  tick(w)
  assert.equal(a.cash, threshold - 1 + 5)
  assert.equal(market.cash, before - 5)
  assert.equal(a.units.length, 3)
  assert.equal(w.totals.rebuildHires, 0)
  tick(w)
  assert.equal(a.units.at(-1).role, 'scout')
  assert.equal(a.cash, 6 * 4 + 4)
  assert.equal(w.automation.current.income, 5)
  assert.equal(w.automation.current.expense, roles.scout.price)
  assert.equal(a.mode, 'watch')
  assert.deepEqual(a.job, { to: post, contract: true })
  assert.equal(a.pos, 'gray')
  tick(w)
  assert.equal(a.pos, post)
})

test('恰好达标可以招第五人，自动寻约同刻不兼做理货，满五人拒绝再招', () => {
  const w = createWorld()
  const [a] = w.actors
  assert.ok(recruit(a, 'guard'))
  assert.ok(command(w, { type: 'contract' }))
  a.cash = roles.guard.price + 6 * 5
  assert.ok(rebuild(w))
  tick(w)
  assert.equal(a.units.length, 5)
  assert.equal(a.cash, 30)
  assert.equal(a.mode, 'contract')
  assert.ok(!a.shift && !a.bid)
  assert.equal(rebuild(w), false)
})

test('银秤在招募刻出发，战团留城不得随车收费，下一刻再追', () => {
  const w = createWorld()
  const [a, cart] = w.actors
  a.pos = cart.pos
  assert.ok(command(w, { type: 'escort', id: cart.id }))
  tick(w)
  assert.ok(cart.freight)
  assert.ok(rebuild(w))
  tick(w)
  assert.equal(cart.pos, post)
  assert.equal(a.pos, 'wheat')
  assert.equal(a.mode, 'escort')
  assert.equal(a.job.id, cart.id)
  assert.equal(w.totals.fees, 0)
  assert.equal(a.units.length, 4)
  tick(w)
  assert.equal(a.pos, post)
  assert.equal(w.totals.fees, 0)
})

test('野外返程仍会遭遇，取消保留原任务，改派不残留招募', () => {
  const w = createWorld()
  const [a, , , , enemy] = w.actors
  a.pos = 'gray-fort-2'
  enemy.pos = 'gray-fort-1'
  enemy.sorting = 1
  assert.ok(command(w, { type: 'watch', to: post }))
  assert.ok(rebuild(w))
  tick(w)
  assert.equal(w.totals.losses, 1)
  assert.ok(a.units.some((u) => u.wounded))
  assert.ok(rebuild(w, null))
  assert.ok(!a.rebuild)
  assert.equal(a.mode, 'watch')
  assert.equal(a.job.to, post)
  assert.ok(rebuild(w))
  assert.ok(command(w, { type: 'move', to: 'gray' }))
  assert.ok(!a.rebuild)
  tick(w)
  tick(w)
  assert.equal(w.totals.rebuildHires, 0)
  assert.equal(a.units.length, 3)
})

test('拒绝无任务、非法兵种、已载货、满后备和未完成的交易', () => {
  const w = createWorld()
  const [a] = w.actors
  assert.equal(rebuild(w), false)
  assert.ok(command(w, { type: 'patrol' }))
  for (const role of ['porter', 'leader', 'bogus', '__proto__']) assert.equal(rebuild(w, role), false)
  for (const patch of [
    { cargo: { ...a.cargo, grain: 1 } },
    { reserves: Array.from({ length: 9 }, () => ({ ...a.units[1] })) },
    { freight: { good: 'grain', to: 'fort' } },
    { errand: { phase: 'deliver', good: 'grain', to: 'fort' } },
  ]) {
    const game = copy(w)
    Object.assign(game.actors[0], patch)
    assert.equal(rebuild(game), false)
    assert.ok(!game.actors[0].rebuild)
  }
  assert.ok(command(w, { type: 'buy', good: 'grain' }))
  assert.equal(rebuild(w), false)
  tick(w)
  assert.equal(a.cargo.grain, 1)
})

test('已经交押金的守班不能被补员覆盖', () => {
  const w = createWorld()
  const [a] = w.actors
  a.pos = post
  w.traffic = [{ tick: 0, pos: post, trip: 'cart/0' }]
  assert.ok(command(w, { type: 'watch', to: post, contract: true }))
  tick(w)
  assert.ok(a.shift)
  const before = structuredClone(a.shift)
  const cash = a.cash
  assert.equal(rebuild(w), false)
  assert.deepEqual(a.shift, before)
  assert.equal(a.cash, cash)
})

test('贫困四人队可持续筹饷至第五人，不会招两次或越过编制上限', () => {
  const w = createWorld()
  const [a] = w.actors
  assert.ok(recruit(a, 'scout'))
  a.reserves = Array.from({ length: 7 }, () => ({ ...a.units[1] }))
  a.cash = 0
  assert.ok(command(w, { type: 'patrol' }))
  assert.ok(rebuild(w))
  while (a.rebuild && w.tick < 4 * 84) tick(w)
  assert.ok(!a.rebuild)
  assert.equal(a.units.length + a.reserves.length, 12)
  assert.equal(a.units.length, 5)
  assert.equal(w.totals.rebuildHires, 1)
  assert.ok(w.totals.workDays > 0)
  assert.ok(w.totals.rebuildTicks > 1)
  assert.equal(w.automation.current.start, 0)
  assert.equal(a.mode, 'patrol')
})

test('预批首败补员不提前离岗，当次真败消耗授权，休战中回城办结', () => {
  const w = createWorld()
  const [a] = w.actors
  assert.ok(command(w, { type: 'escort', id: 'cart' }))
  assert.ok(command(w, { type: 'rebuild', role: 'guard', afterLoss: true }))
  tick(w)
  assert.equal(a.pos, post)
  assert.equal(a.afterLoss, 'guard')
  assert.ok(!a.rebuild)
  tick(w)
  tick(w)
  assert.equal(w.totals.losses, 1)
  assert.equal(a.rebuild.started, w.tick)
  assert.ok(!a.afterLoss)
  assert.equal(w.totals.rebuildTicks, 0)
  tick(w)
  tick(w)
  assert.ok(!a.rebuild && !a.afterLoss)
  assert.equal(w.totals.rebuildHires, 1)
  assert.ok(a.cooldown > 0)
  assert.equal(a.mode, 'escort')
  assert.equal(a.job.id, 'cart')
})

test('预批后取消或主动改派不会因下一战失利重新招募', () => {
  for (const next of [{ type: 'rebuild', role: null }, { type: 'patrol' }]) {
    const w = createWorld()
    const [a] = w.actors
    assert.ok(command(w, { type: next.type === 'patrol' ? 'contract' : 'patrol' }))
    assert.ok(command(w, { type: 'rebuild', role: 'scout', afterLoss: true }))
    assert.ok(command(w, next))
    tick(w)
    assert.equal(w.totals.losses, 1)
    assert.ok(!a.afterLoss && !a.rebuild)
  }
})
