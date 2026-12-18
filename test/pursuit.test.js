import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { createClock, sync } from '../src/clock.js'
import { flankForecast, lastRetreat } from '../src/pursuit-view.js'
import { stats } from '../src/company.js'

test('同一张地图上，撤伏可能撞上巡卫，包抄则由本团承担强攻战伤', () => {
  for (const value of ['safe', 'always']) {
    const w = createWorld()
    const [p, , , g, r] = w.actors
    command(w, { type: 'recruit', role: 'guard' })
    tick(w)
    command(w, { type: 'stance', value: 'adaptive' })
    command(w, { type: 'patrol' })
    command(w, { type: 'flank', value })
    const before = g.cash
    assert.equal(stats(r).power, 8)
    tick(w)
    assert.equal(stats(r).power, 5)
    assert.equal(w.totals.fights, 1)
    const flank = value === 'always'
    assert.equal(w.totals.injuries, +flank)
    assert.equal(r.pos, flank ? p.pos : g.pos)
    assert.equal(g.cash, before + (flank ? 0 : 8))
    assert.equal(p.cash, flank ? 80 : 72)
    assert.equal(w.totals.driven, +!flank)
    assert.equal(w.totals.flanks, +flank)
  }
})

function make(policy, mode = 'patrol') {
  const w = createWorld()
  const [p, , , , r] = w.actors
  w.actors = [p, r]
  assert.ok(command(w, { type: 'recruit', role: 'guard' }))
  tick(w)
  assert.equal(r.pos, 'gray-fort-1')
  assert.ok(command(w, { type: 'stance', value: 'adaptive' }))
  assert.ok(command(w, { type: mode, id: r.id, to: r.pos }))
  assert.ok(command(w, { type: 'flank', value: policy }))
  return { w, p, r }
}
test('撤伏发生在同步移动前，仍占一步，接下来两刻不免战', () => {
  for (const policy of ['off', 'safe']) {
    const { w, p, r } = make(policy)
    const before = structuredClone(w)
    assert.match(flankForecast(w, p, r), /放其撤走.*强攻 9 对 8/)
    assert.deepEqual(w, before)
    tick(w)
    assert.equal(p.pos, 'gray-fort-1')
    assert.equal(r.pos, 'gray-fort-2')
    assert.equal(r.withdrawUntil, w.tick + 2)
    assert.equal(w.totals.driven, 1)
    assert.equal(w.totals.withdrawals, 1)
    assert.equal(w.totals.flanks, 0)
    assert.match(lastRetreat(w, r), /避开无冠战团/)
    assert.equal(flankForecast(w, p, r), '')
    tick(w)
    assert.equal(w.totals.playerWins, 1)
    assert.equal(w.totals.injuries, 0)
    assert.equal(lastRetreat(w, r), '')
  }
})
test('追踪或巡路才能包抄，分兵者不吃经验，战后原队员全部归队', () => {
  for (const mode of ['patrol', 'hunt', 'move', 'watch']) {
    const { w, p, r } = make('always', mode)
    const attacking = mode === 'patrol' || mode === 'hunt'
    const money = p.cash + r.cash
    assert.equal(command(w, { type: 'flank', value: 'constructor' }), false)
    assert.match(flankForecast(w, p, r), /会包抄/)
    tick(w)
    assert.equal(w.totals.flanks, +attacking)
    assert.equal(w.totals.flankWins, +attacking)
    assert.equal(w.totals.injuries, +attacking)
    assert.equal(w.totals.driven, +!attacking)
    assert.equal(p.cash + r.cash, money)
    assert.equal(p.units.length, 4)
    assert.equal(p.units[3].xp, 0)
    assert.equal(p.units[1].xp, +attacking)
    if (mode === 'hunt') assert.equal(p.mode, 'rest')
  }
})
test('无伤才截考虑剩余卫士与地形，列阵消耗器械但不夺金', () => {
  const { w, p, r } = make('safe')
  p.kit = 1
  command(w, { type: 'tactic', value: 'line' })
  const coins = p.cash
  assert.match(flankForecast(w, p, r), /会包抄.*列阵 9 对 8/)
  tick(w)
  assert.equal(w.totals.lines, 1)
  assert.equal(w.totals.flanks, 1)
  assert.equal(w.totals.flankWins, 1)
  assert.equal(p.kit, 0)
  assert.equal(p.cash, coins)
  assert.equal(w.totals.injuries, 0)
})
test('被截者携货时仍按原路径接战，不会因为强行包抄而少一人', () => {
  const { w, p, r } = make('always')
  r.cargo.tools = 1
  assert.equal(flankForecast(w, p, r), '')
  tick(w)
  assert.equal(w.totals.flanks, 0)
  assert.equal(w.totals.withdrawals, 0)
  assert.equal(w.totals.injuries, 0)
  assert.equal(w.totals.playerWins, 1)
  assert.equal(p.units[3].xp, 1)
})
test('撤伏使用交易前的可见战力，新招卫士下一刻才被敌人看见', () => {
  for (const priority of [0, 4]) {
    const w = createWorld()
    const [p, , , , r] = w.actors
    w.actors = [p, r]
    p.priority = priority
    r.priority = 4 - priority
    r.pos = 'gray-fort-1'
    r.waypoint = 0
    command(w, { type: 'recruit', role: 'guard' })
    tick(w)
    assert.equal(p.units.length, 4)
    assert.equal(w.totals.withdrawals, 0)
    assert.equal(r.pos, 'gray')
  }
})
test('旧档切换方针不中断追击，含撤伏记录的读档补算与连续运行一致', () => {
  const { w, p, r } = make('off', 'hunt')
  for (const k of ['withdrawals', 'flanks', 'flankWins', 'driven', 'merchantFights', 'merchantLosses'])
    delete w.totals[k]
  tick(w)
  assert.equal(w.totals.driven, 1)
  command(w, { type: 'flank', value: 'always' })
  assert.equal(p.job.id, r.id)
  const json = (o) => JSON.parse(JSON.stringify(o))
  const save = json(w)
  const clock = { ...createClock(0), running: true }
  sync(clock, clock.ms * 120, () => tick(save))
  for (let i = 0; i < 120; i++) tick(w)
  assert.deepEqual(json(w), json(save))
})
