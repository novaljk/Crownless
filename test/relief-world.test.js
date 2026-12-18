import { roadResults, finishDefense } from '../src/defense.js'
import { roadDefense } from '../src/patrol-view.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { createClock, configure, sync } from '../src/clock.js'
import { rankRelief } from '../src/relief.js'
function open() {
  const w = createWorld()
  command(w, { type: 'stance', value: 'adaptive' })
  tick(w)
  return w
}
const set = (w, type, value = true) => command(w, { type, value })
test('相同开局在城外提前接应，商车入城当刻拦下出城敌人，不收护费', () => {
  const w = open()
  const idle = structuredClone(w)
  const [a, m] = w.actors
  const row = rankRelief(w, a)[0]
  assert.equal(row.eta, 2)
  assert.equal(row.crossing, true)
  assert.equal(row.pos, 'gray-wheat-1')
  assert.equal(row.reason, '')
  assert.ok(set(w, 'reliefFirst'))
  assert.equal(a.mode, 'rest')
  command(w, { type: 'patrol' })
  tick(w)
  assert.deepEqual(a.relief, row)
  assert.equal(a.pos, row.pos)
  assert.equal(w.totals.playerStops, 0)
  assert.equal(w.totals.reliefTicks, 1)
  tick(w)
  tick(idle)
  tick(idle)
  assert.equal(idle.totals.merchantStolen, 2)
  assert.equal(idle.totals.merchantLoadedLosses, 1)
  assert.equal(idle.totals.crossThreats, 1)
  assert.equal(w.totals.crossThreats, 1)
  assert.equal(w.totals.threats, 1)
  assert.equal(w.totals.playerStops, 1)
  assert.equal(w.totals.reliefStops, 1)
  assert.equal(w.totals.reliefTicks, 2)
  assert.equal(w.totals.crossStops, 1)
  assert.equal(w.totals.fees, 0)
  assert.equal(w.totals.merchantStolen, 0)
  assert.equal(m.pos, 'gray')
  assert.equal(m.cargo.grain, 4)
  assert.equal(w.lastDefense.tick, 3)
  assert.equal(w.lastDefense.pos, row.pos)
  assert.equal(w.lastDefense.merchant, m.id)
  assert.equal(w.lastDefense.enemy, row.enemy)
})
test('改派或改换巡路方针会取消旧拦截，非法开关不影响行动', () => {
  const w = open(),
    a = w.actors[0]
  command(w, { type: 'patrol' })
  set(w, 'reliefFirst')
  tick(w)
  assert.ok(a.relief)
  const before = structuredClone(w)
  assert.equal(set(w, 'reliefFirst', 'false'), false)
  assert.deepEqual(w, before)
  set(w, 'bountyFirst')
  assert.equal(a.bountyFirst, true)
  assert.equal(a.reliefFirst, false)
  assert.ok(!a.relief)
  set(w, 'reliefFirst')
  assert.equal(a.bountyFirst, false)
  tick(w)
  assert.ok(a.relief)
  command(w, { type: 'escort', id: 'cart' })
  assert.ok(!a.relief)
  assert.equal(a.reliefFirst, true)
  tick(w)
  assert.equal(w.totals.reliefTicks, 2)
})
function approach() {
  const w = createWorld(),
    [a, m, , g, b] = w.actors
  w.actors = [a, m, b]
  m.pos = 'gray-fort-1'
  m.goal = 'fort'
  m.cargo.grain = 4
  m.freight = { from: 'gray', to: 'fort', good: 'grain', loadedAt: 0 }
  b.withdrawUntil = 2
  return { w, a, m, g, b }
}
test('商车落点有护卫仍可能漏防，对穿要截住匪队', () => {
  for (const intercept of [false, true]) {
    const { w, a, m } = approach()
    a.pos = intercept ? 'gray' : 'gray-fort-3'
    set(w, 'stance', 'adaptive')
    command(w, { type: 'patrol' })
    set(w, 'reliefFirst')
    tick(w)
    assert.equal(m.pos, 'gray-fort-2')
    assert.equal(w.totals.crossThreats, 1)
    assert.equal(w.totals.reliefStops, intercept ? 1 : 0)
    assert.equal(w.totals.merchantLoadedLosses, intercept ? 0 : 1)
    assert.equal(w.totals.merchantStolen, intercept ? 0 : 2)
    assert.equal(w.traffic.at(-1).guarded, !intercept)
  }
})
test('同行护卫掩护撤离后在场守军可以接战；没有守军才轮到商车', () => {
  for (const backup of [false, true]) {
    const { w, a, m, g, b } = approach()
    a.pos = m.pos
    a.morale = 1
    a.units[2].xp = 10
    a.kit = 1
    a.tactic = 'screen'
    g.mode = 'watch'
    g.pos = 'gray-fort-2'
    g.job = { to: g.pos }
    b.pos = 'gray-fort-3'
    if (backup) w.actors.push(g)
    command(w, { type: 'escort', id: m.id })
    tick(w)
    assert.equal(w.totals.screens, 1)
    assert.equal(w.totals.blocks, 0)
    assert.equal(w.totals.fees, 0)
    assert.equal(w.totals.fights, 1)
    assert.equal(w.totals.guardStops, backup ? 1 : 0)
    assert.equal(w.totals.playerStops, 0)
    assert.equal(w.totals.merchantStolen, backup ? 0 : 2)
    assert.equal(m.cargo.grain, backup ? 4 : 2)
  }
})
test('战团筹饷与休养优先，商队本刻购买的货物下一刻才影响增援', () => {
  for (const source of ['cash', 'care', 'load']) {
    const w = source === 'load' ? createWorld() : open(),
      a = w.actors[0]
    set(w, 'stance', 'adaptive')
    set(w, 'reliefFirst')
    command(w, { type: 'patrol' })
    if (source === 'cash') a.cash = 0
    if (source === 'care') {
      a.units[2].wounded = 2
      set(w, 'care', 'camp')
    }
    tick(w)
    assert.equal(w.totals.reliefTicks, 0)
    assert.ok(!a.relief)
  }
})
test('读旧档补建计数，增援中跨夜离线与逐刻推进一致', () => {
  const w = open()
  for (const k of [
    'threats',
    'crossThreats',
    'playerStops',
    'guardStops',
    'crossStops',
    'reliefStops',
    'reliefTicks',
    'merchantLoadedLosses',
    'merchantStolen',
  ])
    delete w.totals[k]
  set(w, 'reliefFirst')
  command(w, { type: 'patrol' })
  tick(w)
  const saved = JSON.parse(JSON.stringify(w))
  const c = createClock(0)
  configure(c, 0, () => tick(saved), { running: true, ms: 5000 })
  assert.equal(
    sync(c, 5000 * 336, () => tick(saved)),
    336,
  )
  for (let i = 0; i < 336; i++) tick(w)
  assert.ok(w.totals.reliefStops >= 1)
  assert.ok(Number.isFinite(w.totals.merchantStolen))
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(saved)))
})
test('入镇遇袭记在野外，失守和增援分开计数，七日后退出路况', () => {
  for (const strategy of ['rest', 'reliefFirst']) {
    const w = open()
    if (strategy === 'reliefFirst') {
      set(w, strategy)
      command(w, { type: 'patrol' })
    }
    tick(w)
    tick(w)
    const event = w.roadOutcomes[0]
    assert.equal(event.pos, 'gray-wheat-1')
    assert.equal(event.cross, true)
    assert.equal(event.outcome, strategy === 'rest' ? 'loss' : 'player')
    assert.equal(event.stolen, strategy === 'rest' ? 2 : 0)
    const description = roadDefense(w, event.pos)
    assert.match(description, /银秤商队/)
    assert.match(description, /断索帮/)
    assert.equal(roadDefense(w, 'gray'), '')
    w.tick += 27
    assert.equal(roadResults(w).length, 1)
    w.tick++
    finishDefense(w, new Map())
    assert.deepEqual(w.roadOutcomes, [])
    assert.equal(roadDefense(w, event.pos), '')
  }
})
