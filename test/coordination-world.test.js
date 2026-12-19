import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { jointPlan } from '../src/joint.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
import { createClock, sync } from '../src/clock.js'
import { lastPair, reportAt } from '../src/combat-log.js'
import { banner, combatPanel } from '../src/combat-view.js'
import { automationView } from '../src/automation-view.js'
import { travelView, formationComparison } from '../src/road-view.js'
const copy = (w) => JSON.parse(JSON.stringify(w))
const button = (label) => label
const automatic = (w) => assert(command(w, { type: 'response', value: 'coordinate' }))
const once = (w, to) => assert(command(w, { type: 'stepOnce', tick: w.tick + 1, to }))
function advance(w, n) {
  while (w.tick < n) tick(w)
  return w
}
function patrol() {
  const w = createWorld()
  command(w, { type: 'patrol' })
  tick(w)
  command(w, { type: 'rebuild', role: 'guard' })
  return w
}
const samples = new Map()
const path = patrol()
for (const n of [16, 389, 402, 589, 929, 1199]) samples.set(n, copy(advance(path, n)))
const at = (n) => copy(samples.get(n))
test('地形尚未首胜可手动顶盾；解锁后先保留全队实战，普通姿态与阵令不变', () => {
  const w = at(16)
  automatic(w)
  const before = travelView(w, w.actors[0]).joint
  assert.equal(before.coordination, undefined)
  assert.equal(before.plan.outcome, 'loss')
  const y = copy(w)
  once(w, 'shield')
  tick(w)
  assert.equal(w.battles[0].temporary, '卫士顶盾')
  assert.equal(w.battles[0].coordination, undefined)
  const [a] = y.actors
  a.fieldWins = { pass: 1 }
  const j = travelView(y, a).joint
  assert.equal(j.coordination.cut, false)
  assert.equal(j.coordination.formation, 'shield')
  tick(y)
  const r = y.battles[0]
  assert.deepEqual(r.plan, j.plan)
  assert.equal(r.formation, 'shield')
  assert.equal(r.us.ranks[3].gain, 1)
  assert.equal(r.gold, 26)
  assert.equal(a.cash, 74)
  assert.equal(a.formation, undefined)
  assert.equal(a.response, 'coordinate')
})
test('成长预估用战前状态，结算不提前借用升级，战报保留伤休', () => {
  const w = at(389),
    [a] = w.actors
  automatic(w)
  const old = structuredClone(w)
  const view = travelView(w, a).joint
  assert.deepEqual(w, old)
  assert.deepEqual(
    view.pairGrowth.members.map((m) => m.index),
    [1, 3],
  )
  assert.deepEqual(view.pairGrowth.after, { strength: 17, enemy: 11, blocked: 2 })
  tick(w)
  const r = w.battles[0]
  assert.deepEqual(r.pairGrowth, view.pairGrowth)
  assert.equal(r.plan.outcome, 'loss')
  assert.equal(r.coordination, undefined)
  assert.equal(r.us.ranks[1].hurt, 2)
  assert.ok([1, 3].every((i) => a.units[i].xp === 25))
  assert.match(combatPanel(w, a, button, 390, true), /第 2 位卫士 24 → 25 已达，伤休 2 日/)
})
test('同档双卫缺一不可，单次联合指令可撤销、可存读、按实际战场结算', () => {
  const w = at(402),
    [a] = w.actors
  const before = copy(w)
  const j = travelView(w, a).joint
  assert.equal(j.to, 'gray-fort-1')
  assert.equal(j.step.field, 'gray-fort-2')
  const combo = j.step.alternatives.find((o) => o.coordination)
  assert.equal(combo.id, 'shield-guard')
  assert.deepEqual(copy(w), before)
  once(w, combo.id)
  once(w, null)
  assert.deepEqual(copy(w), before)
  once(w, combo.id)
  const x = copy(w)
  const preview = travelView(w, a).joint
  assert.equal(preview.chosen.index, 3)
  tick(w)
  tick(x)
  assert.deepEqual(copy(w), copy(x))
  const r = w.battles[0]
  assert.equal(r.coordination.auto, false)
  assert.equal(r.coordination.both, true)
  assert.equal(r.coordination.onlyFormation.strength, 23)
  assert.equal(r.coordination.onlyFormation.enemy, 29)
  assert.equal(r.coordination.onlyCut.strength, 16)
  assert.equal(r.coordination.onlyCut.enemy, 17)
  assert.equal(r.coordination.lead, 1)
  assert.equal(r.support.index, 3)
  assert.equal(r.support.blocked, 2)
  assert.deepEqual(r.plan, preview.plan)
  assert.deepEqual(
    r.us.ranks.map((u) => u.gain),
    [1, 1, 1, 0],
  )
  assert.equal(a.units[3].blocked, 2)
  assert.equal(a.stance, 'guard')
  assert.equal(Object.hasOwn(a, 'formation'), false)
  assert.equal(Object.hasOwn(a, 'response'), false)
  assert.equal(w.automation.current.pairedWins, 1)
  assert.equal(w.totals.autoCoordinated, undefined)
  assert.equal(r.gold, 26)
  assert.match(combatPanel(w, a, button, 403, false), /23∶29.*16∶17.*17∶17/)
})
test('同兵种分工可倒转，阵前序号映射回原名册，单截或只换阵不虚报配合', () => {
  for (const [n, lead, cut, both] of [
    [929, 3, 1, true],
    [589, null, 2, false],
    [1199, 2, null, false],
  ]) {
    const w = at(n),
      [a] = w.actors
    automatic(w)
    const j = travelView(w, a).joint
    assert.equal(j.coordination.lead, lead)
    assert.equal(j.coordination.interceptor, cut)
    tick(w)
    const r = w.battles[0]
    assert.deepEqual(r.coordination, j.coordination)
    assert.equal(r.opening?.lead ?? null, lead)
    assert.equal(r.support.index ?? null, cut)
    assert.equal(r.coordination.both, both)
    assert.equal(r.plan.outcome, 'win')
    assert.equal(r.us.ranks.filter((u) => u.gain).length, cut == null ? 4 : 3)
    if (cut != null) assert.equal(r.us.ranks[cut].gain, 0)
  }
})
test('自动协同只接管预计败局，侧撤单次令仍有优先权，不偷加战绩', () => {
  const w = at(402),
    [a] = w.actors
  automatic(w)
  command(w, { type: 'sidestep', value: true })
  assert.equal(travelView(w, a).joint.step.to, null)
  once(w, 'gray')
  const alt = formationComparison(travelView(w, a).joint)
  assert.match(alt, /若留在原路/)
  assert.ok(!alt.includes('▶'))
  tick(w)
  assert.equal(a.pos, 'gray')
  assert.equal(w.totals.coordinated, undefined)
  assert.equal(a.response, 'coordinate')
  for (const [n, stance] of [
    [16, 'press'],
    [589, 'adaptive'],
  ]) {
    const x = at(n),
      [p] = x.actors
    p.fieldWins = { pass: 1, woods: 1, plain: 1 }
    p.stance = stance
    const j = travelView(x, p).joint
    const b = jointPlan(p, j.lead, j.ally, j.step.field)
    const team = n === 16 ? p : { ...p, units: p.units.map((u) => ({ ...u, role: 'scout' })) }
    const base = n === 16 ? b : jointPlan(team, j.lead, j.ally, j.step.field)
    assert.equal(base.plan.outcome, n === 16 ? 'win' : 'escape')
    const opt = jointPlan({ ...team, response: 'coordinate' }, j.lead, j.ally, j.step.field)
    assert.deepEqual(opt.plan, base.plan)
    assert.equal(opt.coordination, undefined)
  }
})
test('从单次协同切至持续协同，清除旧令且不报错，阵形对照不混用', () => {
  const w = at(402),
    [a] = w.actors
  once(w, 'shield-guard')
  automatic(w)
  assert.equal(a.stepOnce, undefined)
  const status = travelView(w, a).joint
  assert.equal(status.coordination.auto, true)
  assert.match(combatPanel(w, a, button, 390, true), /只换阵，不截援/)
  tick(w)
  assert.equal(w.missedStep, undefined)
  assert.equal(w.battles[0].coordination.auto, true)
  assert.match(
    combatPanel(w, a, button, 403, true),
    /原阵 22∶29.*只换阵 23∶29.*只截援 16∶17.*合用 17∶17/,
  )
})
test('年末跨保存、离线、总账可回看最近一次双人配合，历史事实不随现役名单改变', () => {
  const w = patrol()
  automatic(w)
  advance(w, 402)
  const save = copy(w)
  const clock = createClock(100)
  clock.running = true
  const data = openAbsence(save)
  advance(w, 1460)
  const end = 100 + (1460 - 402) * clock.ms
  assert.equal(
    sync(clock, end, () => {
      tick(save)
      recordAbsence(data, save)
    }),
    1058,
  )
  assert.equal(
    sync(clock, end, () => tick(save)),
    0,
  )
  assert.deepEqual(copy(w), copy(save))
  assert.equal(w.totals.autoCoordinated, 5)
  assert.equal(w.totals.pairedWins, 1)
  assert.equal(w.actors[0].cash, 444)
  const r = lastPair(w)
  assert.equal(r.tick, 403)
  assert.equal(reportAt(w, 403), r)
  assert.equal(w.pastPair, r)
  assert.equal(
    [...(w.pastJoint ?? []), ...w.battles, w.pastConvoy, w.pastDecisive, w.pastPair].filter(
      (o) => o?.tick === 403,
    ).length,
    1,
  )
  assert.match(automationView(w, button), /第 403 刻 · 自动协同/)
  assert.match(absenceView(data, w), /自动 5 次/)
  const old = banner(r, button, true)
  w.actors[0].units.reverse()
  assert.equal(banner(r, button, true), old)
  assert.match(old, /我4卫士/)
  assert.match(old, /我2卫士/)
})
