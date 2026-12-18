import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { configure, createClock, sync } from '../src/clock.js'
import { finishAutomation, syncAutomation } from '../src/automation.js'
import { automationView } from '../src/automation-view.js'

const order = (w, type, options) => assert(command(w, { type, ...options }))
function alone() {
  const w = createWorld()
  w.actors.length = 1
  return w
}

test('night work records gross pay and wages separately, including a partial day', () => {
  const w = alone()
  for (let i = 0; i < 3; i++) tick(w)
  order(w, 'work')
  const run = w.automation.current
  assert.equal(run.cycles, 0)
  assert.match(automationView(w), /下一步/)
  tick(w)
  assert.deepEqual(run.days, [{ day: 1, income: 5, expense: 3, wages: 3, cycles: 1, supplied: 0 }])
  const before = structuredClone(w)
  finishAutomation(w, w.actors[0])
  syncAutomation(w, w.actors[0])
  assert.equal(automationView(w), automationView(before))
  assert.deepEqual(w, before)
  assert.equal(command(w, { type: 'escort', id: 'missing' }), false)
  order(w, 'stance', { value: 'adaptive' })
  assert.equal(w.automation.current, run)
  order(w, 'trade')
  assert.equal(w.automation.previous.income, 5)
  order(w, 'rest')
  assert.equal(w.automation.current, null)
  assert.match(automationView(w), /当地谋生已结束/)
})

test('online and offline use the same seven day window and lifetime totals after a save', () => {
  const w = alone()
  order(w, 'work')
  tick(w)
  const clone = JSON.parse(JSON.stringify(w))
  const clock = createClock(0)
  configure(clock, 0, () => tick(clone), { running: true })
  for (let i = 0; i < 39; i++) tick(w)
  assert.equal(
    sync(clock, 39 * clock.ms, () => tick(clone)),
    39,
  )
  assert.deepEqual(clone.automation, w.automation)
  const run = w.automation.current
  assert.deepEqual(
    run.days.map((d) => d.day),
    [4, 5, 6, 7, 8, 9, 10],
  )
  assert.equal(run.cycles, 10)
  assert.equal(run.income, 50)
  assert.equal(run.wages, 30)
})

test('legacy saves start on the next tick without copying old earnings', () => {
  const w = alone()
  w.actors[0].mode = 'work'
  w.totals.playerSales = 55
  w.totals.playerRewards = 108
  assert.match(automationView(w), /下一刻开始记录/)
  assert.equal(w.automation, undefined)
  tick(w)
  assert.equal(w.automation.current.income, 5)
  assert.equal(w.automation.current.sold, 0)
  const absent = createWorld()
  absent.actors.shift()
  tick(absent)
  assert.equal(automationView(absent), '')
  assert.equal(absent.automation, undefined)
})

test('a purchase, partial delivery and last-crate theft never make a completed trade', () => {
  const w = alone(),
    a = w.actors[0]
  order(w, 'trade')
  const run = w.automation.current
  for (let i = 0; i < 12 && !a.freight; i++) tick(w)
  assert(a.freight && run.batch)
  assert.equal(run.cycles, 0)
  assert(run.expense > 0)
  const { good } = a.freight
  assert(a.cargo[good] > 1)
  w.tick++
  a.cargo[good]--
  w.totals.playerSales++
  a.cash += 9
  finishAutomation(w, a)
  assert.equal(run.cycles, 0)
  w.tick++
  w.totals.playerStolen += a.cargo[good]
  a.cargo[good] = 0
  a.freight = null
  finishAutomation(w, a)
  assert.equal(run.cycles, 0)
  assert.equal(run.sold, 1)
})

test('a full trade completes on sale and keeps the result when switching orders', () => {
  const w = alone()
  order(w, 'trade')
  for (let i = 0; i < 30 && !w.totals.playerSales; i++) tick(w)
  assert.equal(w.automation.current.cycles, 1)
  assert.equal(w.automation.current.sold, w.totals.playerSales)
  order(w, 'patrol')
  const { previous } = w.automation
  assert.equal(previous.cycles, 1)
  assert.equal(previous.income - previous.expense, w.actors[0].cash - 90)
})

test('a bond is not income, a cancelled shift is charged once and an unfinished shift earns nothing', () => {
  const w = alone(),
    a = w.actors[0]
  const to = 'gray-wheat-1'
  a.pos = to
  w.traffic = [{ tick: 0, pos: to, trip: 'cart/0', guarded: false }]
  order(w, 'watch', { to, contract: true })
  tick(w)
  const run = w.automation.current
  assert(a.shift)
  assert.equal(run.expense, 0)
  assert.equal(run.cycles, 0)
  for (let i = 0; i < 3; i++) tick(w)
  assert.equal(run.cycles, 1)
  assert.equal(run.income, 4)
  tick(w)
  assert(a.shift)
  order(w, 'rest')
  assert.equal(w.automation.previous.cycles, 1)
  assert.equal(w.automation.previous.expense, 6)
})

test('automatic depot collection is a transfer, not earnings', () => {
  const w = alone(),
    a = w.actors[0]
  order(w, 'depot', { action: 'open', to: 'gray', good: 'grain' })
  tick(w)
  order(w, 'depot', { action: 'fund', to: 'gray' })
  tick(w)
  w.depots.gray.keep = 20
  order(w, 'work')
  const cash = a.cash
  tick(w)
  tick(w)
  const run = w.automation.current
  assert.equal(run.collected, 20)
  assert.equal(run.income, 5)
  assert.equal(a.cash - cash, run.income - run.expense + run.collected)
})

test('patrol requires a return to the first town and escort credits only paid steps', () => {
  const w = alone()
  order(w, 'patrol')
  for (let i = 0; i < 16; i++) tick(w)
  assert.equal(w.automation.current.cycles, 0)
  for (let i = 0; i < 8 && !w.automation.current.cycles; i++) tick(w)
  assert.equal(w.actors[0].pos, 'gray')
  assert.equal(w.automation.current.cycles, 1)
  const escort = createWorld()
  order(escort, 'escort', { id: 'cart' })
  order(escort, 'reserve', { policy: 'needs', good: 'all' })
  for (let i = 0; i < 336; i++) tick(escort)
  const run = escort.automation.current
  assert(run.cycles > 0 && run.supplied > 0)
  assert.equal(run.cycles * 2, escort.totals.fees)
  assert.equal(run.supplied, escort.totals.supplied)
  assert.equal(run.income - run.expense, escort.actors[0].cash - 90)
  order(escort, 'escort', { id: 'pack' })
  assert.equal(escort.automation.previous.target, 'cart')
  assert.equal(escort.automation.current.cycles, 0)
})
