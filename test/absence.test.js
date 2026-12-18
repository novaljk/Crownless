import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'

function advance(w, data, ticks) {
  for (let i = 0; i < ticks; i++) {
    tick(w)
    recordAbsence(data, w)
    const change = Object.values(data.flows).reduce((n, amount) => n + amount, 0)
    assert.equal(change, w.actors[0].cash - data.start.cash)
  }
  return absenceView(data, w)
}

test('five ticks of trade distinguish bought, stolen and still unsold cargo', () => {
  const w = createWorld()
  command(w, { type: 'trade' })
  for (let i = 0; i < 4; i++) tick(w)
  const data = openAbsence(w)
  assert.equal(advance(w, data, 0), '')
  const text = advance(w, data, 5)
  assert.deepEqual(data.flows, { 进货: -20, 军饷: -3, 战败失金: -8 })
  assert.match(text, /95 → 64 G（-31 G）/)
  assert.match(text, /卫士.*被劫 2 件/)
  assert.match(text, /未售 粮食 × 2/)
  assert.match(text, /0 胜 1 负/)
  recordAbsence(data, w)
  assert.equal(absenceView(data, w), text)
  const next = openAbsence(w)
  advance(w, next, 10)
  assert.equal(absenceView(data, w), text)
  assert.equal(next.start.cash, 64)
})

test('old counters, repeated rendering and a new level are safe across catch-up batches', () => {
  const w = createWorld()
  w.actors.length = 1
  command(w, { type: 'work' })
  delete w.totals.workDays
  delete w.totals.spoilsIncome
  delete w.totals.capturedGold
  const data = openAbsence(w)
  advance(w, data, 9)
  const resumed = JSON.parse(JSON.stringify(data))
  const text = advance(w, resumed, 7)
  assert.deepEqual(resumed.flows, { 理货: 20, 军饷: -12 })
  assert.match(text, /战团 0 → 1 级/)
  const before = structuredClone(w)
  assert.equal(absenceView(resumed, w), text)
  assert.deepEqual(w, before)
})

test('depot transfers on payday do not inflate sales or hide the payroll', () => {
  const w = createWorld()
  w.actors.length = 1
  const data = openAbsence(w)
  const order = (action) => command(w, { type: 'depot', to: 'gray', good: 'grain', action, keep: 20 })
  order('open')
  advance(w, data, 1)
  order('fund')
  advance(w, data, 1)
  order('policy')
  const text = advance(w, data, 2)
  assert.deepEqual(data.flows, { 开仓: -24, 存入货仓: -40, 仓款转入: 20, 军饷: -3 })
  assert.match(text, /另计仓款 0 → 20 G/)
})

test('contract bonds are counted once even when the absence starts during a shift', () => {
  const w = createWorld(),
    to = 'gray-wheat-1'
  w.actors.length = 1
  w.actors[0].pos = to
  w.traffic = [{ tick: 0, pos: to, trip: 'cart/0', guarded: false }]
  command(w, { type: 'watch', to, contract: true })
  tick(w)
  const data = openAbsence(w)
  advance(w, data, 4)
  assert.deepEqual(data.flows, { 退押金: 3, 守路费: 4, 军饷: -3, 交押金: -3 })
})

test('loot, forfeits, night healing and long intervals are independent of the journal', () => {
  const w = createWorld()
  command(w, { type: 'patrol' })
  const data = openAbsence(w)
  const text = advance(w, data, 1460)
  assert.equal(data.flows.战斗夺金, w.totals.capturedGold)
  assert.equal(data.flows.变卖缴获, w.totals.spoilsIncome)
  assert.equal(data.flows.悬赏, w.totals.playerRewards)
  assert.match(text, /夺回战利品/)
  assert.match(text, /新伤/)
  w.log.length = 0
  assert.equal(absenceView(data, w), text)
})

test('unobserved intervals show unexplained net cash instead of assigning a fictitious purchase', () => {
  const w = createWorld()
  const data = openAbsence(w)
  w.tick += 8
  w.actors[0].cash -= 9
  recordAbsence(data, w)
  assert.deepEqual(data.flows, { 其他收支净额: -9 })
  w.actors.shift()
  assert.equal(absenceView(openAbsence(w), w), '')
})
