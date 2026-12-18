import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { createClock, sync } from '../src/clock.js'
import { attackBonus, stats } from '../src/company.js'
import { recoveryNight } from '../src/care-view.js'
import { onDuty } from '../src/traffic.js'
function party(care = 'town', cap = 0) {
  const w = createWorld()
  const [p] = w.actors
  for (const [type, value] of [
    ['care', care],
    ['careMax', cap],
    ['stance', 'adaptive'],
    ['patrol', null],
  ])
    assert.ok(command(w, { type, value }))
  return { w, p, t: w.totals }
}
function run(w, count) {
  for (let n = 0; n < count; n++) tick(w)
}
test('同一开局首仗后，照常行动会带伤迎战，就地休整到第二夜恢复', () => {
  for (const policy of ['continue', 'camp']) {
    const { w, p, t } = party(policy)
    tick(w)
    assert.equal(p.units[1].hurtDay, 1)
    assert.equal(attackBonus(p), 1)
    assert.equal(recoveryNight(w, p, true), 2)
    assert.equal(recoveryNight(w, p, false), 3)
    run(w, 3)
    assert.equal(p.units[1].wounded, 2)
    if (policy === 'camp') {
      assert.ok(p.tending)
      assert.equal(onDuty(p), false)
      assert.equal(t.woundedFights, 0)
      run(w, 4)
      assert.equal(t.careTicks, 7)
      assert.equal(p.tending, false)
      assert.equal(stats(p).wounded, 0)
      assert.equal(recoveryNight(w, p, false), null)
      assert.equal(p.mode, 'patrol')
      assert.equal(attackBonus(p), 2)
      tick(w)
      assert.notEqual(p.pos, 'gray-fort-1')
    } else {
      assert.equal(t.woundedFights, 1)
      assert.equal(t.woundedLosses, 1)
      assert.equal(stats(p).wounded, 2)
    }
  }
})
test('返镇先行军再治疗，自动恢复巡路，限价不足继续自然休养', () => {
  for (const cap of [14, 18]) {
    const { w, p, t } = party('town', cap)
    run(w, 2)
    assert.equal(p.pos, 'gray')
    assert.equal(t.treatments, 0)
    const {
      cash,
      stock: { herb },
    } = w.markets.gray
    tick(w)
    const n = Number(cap >= 16)
    assert.equal(p.pos, 'gray')
    assert.equal(p.mode, 'patrol')
    assert.equal(t.careTicks, 2)
    assert.equal(t.treatments, n)
    assert.equal(p.cash, 98 - 16 * n)
    assert.equal(w.markets.gray.stock.herb, herb - n)
    assert.equal(w.markets.gray.cash, cash + 16 * n)
    assert.equal(stats(p).wounded, 1 - n)
    assert.equal(p.tending, !n)
    tick(w)
    assert.equal(p.pos, n ? 'gray-iron-1' : 'gray')
  }
})
test('手动治疗结束安排，检查位置和购药时的实价，不动加固草药', () => {
  for (const increase of [true, false]) {
    const { w, p, t } = party()
    w.actors = [p]
    p.units[0].wounded = 2
    p.cargo.herb = 4
    p.secured = { good: 'herb', count: 2 }
    assert.equal(command(w, { type: 'careMax', value: 17 }), false)
    assert.equal(command(w, { type: 'care', value: 'constructor' }), false)
    assert.equal(command(w, { type: 'treat', to: 'wheat' }), false)
    assert.ok(command(w, { type: 'treat', to: 'gray' }))
    if (increase) w.markets.gray.stock.herb--
    tick(w)
    assert.equal(p.mode, 'rest')
    assert.equal(t.herbSpent, increase ? 0 : 16)
    assert.equal(p.units[0].wounded, increase ? 2 : 0)
    assert.equal(p.cargo.herb, 4)
    assert.equal(p.secured.count, 2)
  }
})
test('休养不随商车移动和收费，伤员归队后可以自动追赶', () => {
  const { w, p, t } = party('camp')
  const m = w.actors[1]
  w.actors = [p, m]
  p.units[1].wounded = 2
  m.cargo.grain = 1
  m.pos = 'gray'
  m.goal = 'fort'
  m.mode = 'move'
  command(w, { type: 'escort', id: m.id })
  tick(w)
  assert.equal(p.pos, 'gray')
  assert.equal(m.pos, 'gray-fort-1')
  assert.equal(t.fees, 0)
  assert.ok(p.tending)
  assert.equal(p.job.id, m.id)
  command(w, { type: 'care', value: 'continue' })
  tick(w)
  assert.equal(p.pos, 'gray-fort-1')
  assert.equal(p.mode, 'escort')
})
test('暂停出勤的驻军不接新委托，也不会免战，双方在夜战后保留完整伤期', () => {
  const { w, p, t } = party('camp')
  const r = w.actors[4]
  w.actors = [p, r]
  w.tick = 3
  r.mode = 'rest'
  p.pos = r.pos = 'gray-wheat-1'
  p.units[2].wounded = 2
  w.traffic = [{ pos: r.pos, tick: 2, guarded: false, trip: 'cart/1' }]
  command(w, { type: 'watch', to: p.pos, contract: true })
  tick(w)
  assert.equal(t.woundedFights, 1)
  assert.equal(t.woundedLosses, 1)
  assert.ok(!p.shift)
  assert.equal(p.units[1].wounded, 2)
  assert.equal(p.units[2].wounded, 1)
})
test('旧档兼容，休养和自动买药的离线结算逐刻一致', () => {
  const { w, p } = party('town', 18)
  for (const key of ['woundedFights', 'woundedLosses', 'careTicks', 'treatments', 'herbSpent'])
    delete w.totals[key]
  run(w, 2)
  assert.ok(p.tending)
  const copy = (o) => JSON.parse(JSON.stringify(o))
  const save = copy(w)
  const clock = { ...createClock(0), running: true }
  sync(clock, clock.ms * 300, () => tick(save))
  run(w, 300)
  assert.deepEqual(copy(w), copy(save))
  assert.ok(w.totals.treatments > 0)
})
