import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick, command, patrolPreview } from '../src/world.js'
import { travelView } from '../src/road-view.js'
import { automationView } from '../src/automation-view.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
import { createClock, sync } from '../src/clock.js'
const copy = (w) => JSON.parse(JSON.stringify(w))
function toTick(w, n) {
  while (w.tick < n) tick(w)
  return w
}
function start() {
  const w = createWorld()
  command(w, { type: 'patrol' })
  tick(w)
  command(w, { type: 'rebuild', role: 'guard' })
  return toTick(w, 16)
}
const once = (w, to, tick = w.tick + 1) => command(w, { type: 'stepOnce', to, tick })
const auto = (w) => command(w, { type: 'sidestep', value: true })
const btn = (label) => label
test('同档全年每次巡路双接触预告和实际战场、战力一致，留城不提供假机动', () => {
  const w = start(),
    [a] = w.actors
  const hits = [],
    alerts = []
  while (w.tick < 1460) {
    const spot = travelView(w, a).joint
    const p = spot?.step
    if (spot && !p) alerts.push(w.tick + 1)
    tick(w)
    const r = w.battles[0]
    if (r.tick === w.tick && r.support) {
      assert.ok(p)
      hits.push(r.tick)
      assert.equal(p.field, r.pos)
      assert.equal(p.direct, a.pos)
      assert.deepEqual(r.plan, p.plan)
      assert.deepEqual(spot.plan, r.plan)
    } else assert.ok(!p)
  }
  assert.deepEqual(hits, [17, 110, 121, 180, 283, 390, 403, 433, 590, 930, 1200])
  assert.deepEqual(alerts, [281, 756, 928, 1198])
})
test('只退一步，撤令、过期、改派、非路点和不再接触都不挪队', () => {
  const w = start(),
    [a] = w.actors
  const before = structuredClone(w)
  const p = patrolPreview(w)
  assert.deepEqual(p.options, ['gray'])
  assert.equal(p.direct, 'gray-iron-2')
  for (const id of [p.direct, '__proto__', 'fort', false, {}, 'skirmish'])
    assert.equal(once(w, id), false)
  assert.equal(once(w, 'gray', 16), false)
  assert.equal(command(w, { type: 'sidestep', value: 'on' }), false)
  assert.deepEqual(w, before)
  assert(once(w, 'gray'))
  const v = copy(w)
  command(v, { type: 'move', to: 'fort' })
  assert.equal(v.actors[0].stepOnce, undefined)
  assert.equal(patrolPreview(v), null)
  const x = copy(w)
  x.actors.find((b) => b.id === p.ally).cooldown = 3
  tick(x)
  assert.equal(x.missedStep, 17)
  assert.equal(x.actors[0].stepOnce, undefined)
  assert(once(w, null))
  tick(w)
  assert.equal(a.cash, 40)
  assert.equal(w.battles[0].plan.outcome, 'loss')
})
test('侧撤不吃实战，不重启巡路账，后续接触与余额可核对', () => {
  const w = start(),
    [a] = w.actors,
    run = w.automation.current
  const xp = a.units.map((u) => u.xp)
  assert(once(w, 'gray'))
  const p = patrolPreview(w)
  assert.match(automationView(w, btn, p), /奉令侧撤至灰石城/)
  tick(w)
  assert.equal(run, w.automation.current)
  assert.equal(a.pos, 'gray')
  assert.equal(a.cash, 48)
  assert.equal(a.mode, 'patrol')
  assert.deepEqual(
    a.units.map((u) => u.xp),
    xp,
  )
  assert.equal(w.battles[0].tick, 1)
  assert.equal(w.totals.sidesteps, 1)
  assert.equal(run.lastStep.manual, true)
  assert.equal(a.stepOnce, undefined)
  assert(w.actors.filter((u) => u.kind === 'raider').every((u) => u.pos === 'gray-iron-1'))
  toTick(w, 19)
  assert.equal(run.lastStep.resumed, 18)
  assert.equal(run.lastStep.follow.tick, 19)
  assert.equal(run.lastStep.follow.cash, 56)
  assert.equal(run.lastStep.follow.joint, false)
  assert.match(automationView(w, btn), /第 19 刻 · 单遇山寇 · 胜/)
})
test('一次迎战或换阵优先于常驻侧撤，前哨、伤势和赏金都走同一场结算', () => {
  for (const [id, power, injury] of [
    ['stand', 10, 2],
    ['shield', 11, 0],
    ['attack', 12, 2],
  ]) {
    const w = start(),
      [a] = w.actors
    auto(w)
    assert.equal(patrolPreview(w).to, 'gray')
    assert(once(w, id))
    const j = travelView(w, a).joint
    assert.equal(j.step.to, null)
    assert.equal(j.plan.strength, power)
    const save = copy(w)
    tick(save)
    tick(w)
    assert.deepEqual(copy(w), copy(save))
    const r = w.battles[0]
    assert.equal(r.support.count, 1)
    assert.deepEqual(r.plan, j.plan)
    assert.equal(r.plan.injury, injury)
    assert.equal(a.cash, id === 'stand' ? 40 : 74)
    assert.equal(a.stance, 'guard')
    assert.equal(a.formation ?? 'line', 'line')
    assert.equal(a.sidestep, true)
    assert.equal(a.stepOnce, undefined)
    if (id !== 'stand') assert.match(r.summary, /仅此战/)
  }
})
test('常驻顶盾已能取胜就不撤，最近两刻退过也不自动退，仍允许接管', () => {
  const w = start(),
    [a] = w.actors
  auto(w)
  a.lastStep = 15
  assert.equal(patrolPreview(w).to, null)
  assert(once(w, 'gray'))
  assert.equal(patrolPreview(w).to, 'gray')
  once(w, null)
  a.lastStep = 14
  assert.equal(patrolPreview(w).to, 'gray')
  command(w, { type: 'formation', value: 'shield' })
  assert.equal(patrolPreview(w).to, null)
  tick(w)
  assert.equal(w.battles[0].plan.outcome, 'win')
})
test('可改令救车时优先护货，主动侧撤则记下同刻实际丢货', () => {
  const w = start(),
    [, , m, g] = w.actors
  m.pos = 'gray-iron-2'
  m.freight.to = 'gray'
  g.pos = 'fort'
  auto(w)
  command(w, { type: 'convoy', value: 'all' })
  const p = patrolPreview(w)
  assert.equal(p.cover, m.name)
  assert.equal(p.to, null)
  const x = copy(w)
  tick(w)
  assert.ok(w.battles[0].convoy.saved)
  assert(once(x, 'gray'))
  tick(x)
  assert.equal(x.automation.current.lastStep.lost, 2)
})
test('离线补算全年能保留首次与最近四次，账本不重复，含再遭合击落败', () => {
  const w = start()
  auto(w)
  const saved = copy(w)
  const data = openAbsence(saved)
  const until = 1460
  const clock = createClock(0)
  clock.running = true
  const ms = (until - w.tick) * clock.ms
  assert.equal(
    sync(clock, ms, () => {
      tick(saved)
      recordAbsence(data, saved)
    }),
    until - w.tick,
  )
  assert.equal(
    sync(clock, ms, () => tick(saved)),
    0,
  )
  toTick(w, until)
  assert.deepEqual(copy(saved), copy(w))
  const r = w.automation.current
  assert.equal(r.sidesteps, 9)
  assert.equal(r.earlierSteps.length, 4)
  assert.equal(r.earlierSteps[0].tick, 17)
  assert.equal(r.lastStep.follow.joint, true)
  assert.equal(r.lastStep.follow.outcome, 'loss')
  assert.match(absenceView(data, saved), /巡路侧撤 9 次/)
  assert.match(automationView(w, btn), /第 17 刻 · 自动侧撤/)
  assert.equal(w.totals.losses, 5)
  assert.equal(w.actors[0].cash, 242)
})
