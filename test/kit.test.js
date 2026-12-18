import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { kitQuote } from '../src/kit.js'
import { forecast } from '../src/road-view.js'
import { bond } from '../src/contracts.js'
import { sync, createClock } from '../src/clock.js'
function setup(tactic = 'line') {
  const w = createWorld()
  const [p, m, , , r] = w.actors
  w.actors = [p]
  const market = w.markets.gray
  command(w, { type: 'tactic', value: tactic })
  command(w, { type: 'kitMax', value: 16 })
  return { w, p, m, r, market }
}
test('整备一刻，只用新买的工具，保留满载加固货，切换策略不丢单', () => {
  const { w, p, market } = setup()
  const {
    cash,
    stock: { tools },
  } = market
  p.cargo.tools = 4
  p.secured = { good: 'tools', count: 2 }
  assert.equal(command(w, { type: 'equip', to: 'iron' }), false)
  assert.ok(command(w, { type: 'equip', to: 'gray' }))
  for (const [type, value] of [
    ['kitMax', 0],
    ['tactic', 'screen'],
  ])
    assert.ok(command(w, { type, value }))
  assert.equal(command(w, { type: 'kitMax', value: 17 }), false)
  assert.equal(command(w, { type: 'tactic', value: 'constructor' }), false)
  assert.equal(p.cash, 90)
  tick(w)
  assert.equal(p.cash, 76)
  assert.equal(market.cash, cash + 14)
  assert.equal(market.stock.tools, tools - 1)
  assert.equal(p.cargo.tools, 4)
  assert.equal(p.secured.count, 2)
  assert.equal(p.kit, 3)
  assert.equal(command(w, { type: 'equip' }), false)
  assert.equal(w.totals.kitSpent, 14)
})
test('手动整备时先被抢购，涨价不追买', () => {
  const { w, p, market } = setup()
  assert.ok(command(w, { type: 'equip' }))
  market.stock.tools = 1
  tick(w)
  assert.equal(w.totals.kits, 0)
  assert.equal(market.stock.tools, 1)
  assert.equal(p.cash, 90)
  assert.equal(p.pending, undefined)
})
test('自动整备以六日薪为底线，不够钱、缺货、超限价、载货或缺人都继续赶路', () => {
  for (const edit of [
    ({ p }) => (p.cash = 31),
    ({ market }) => (market.stock.tools = 0),
    ({ market }) => (market.stock.tools = 1),
    ({ p }) => (p.cargo.tools = 1),
    ({ p }) => (p.units[1].wounded = 1),
    ({ p }) => (p.stance = 'attack'),
    ({ p }) => (p.stance = 'avoid'),
  ]) {
    const ctx = setup()
    const { w, p } = ctx
    command(w, { type: 'watch', to: 'gray-wheat-1' })
    edit(ctx)
    assert.ok(kitQuote(w, p, true).reason)
    tick(w)
    assert.equal(w.totals.kits, 0)
    assert.equal(p.pos, 'gray-wheat-1')
  }
  const { w, p } = setup()
  command(w, { type: 'watch', to: 'gray-wheat-1' })
  p.cash = 32
  tick(w)
  assert.equal(p.cash, 18)
  assert.equal(p.pos, 'gray')
  assert.equal(p.kit, 3)
  tick(w)
  assert.equal(p.pos, 'gray-wheat-1')
  assert.equal(w.totals.kits, 1)
})
test('迎面进城按路面列阵，可领悬赏，不夺金不追缴', () => {
  const { w, p, r } = setup()
  p.pos = 'gray-wheat-1'
  p.kit = 1
  r.mode = 'move'
  r.pos = 'gray'
  r.goal = p.pos
  r.cargo.grain = 2
  w.actors.push(r)
  w.bounties[r.id] = { source: 'gray', amount: 18 }
  command(w, { type: 'move', to: 'gray' })
  assert.match(forecast(p, r, p.pos), /平野 · 列阵 8 对 8/)
  tick(w)
  assert.equal(p.pos, 'gray')
  assert.equal(p.kit, 0)
  assert.equal(r.cash, 36)
  assert.equal(r.cargo.grain, 2)
  assert.equal(p.cash, 108)
  assert.equal(w.totals.lines, 1)
  assert.equal(w.totals.playerRewards, 18)
  assert.equal(w.totals.playerWins, 1)
  assert.equal(w.totals.recovered, 0)
  assert.equal(w.bounties[r.id], undefined)
})
test('整备不能白拿护费，掩护撤离时商队自行接敌', () => {
  for (const kit of [0, 1]) {
    const { w, p, r, m } = setup('screen')
    p.kit = kit
    m.mode = 'move'
    m.pos = p.pos
    m.goal = 'reed'
    m.cargo.grain = 2
    r.pos = 'gray-reed-1'
    r.mode = 'rest'
    w.actors.push(m, r)
    command(w, { type: 'escort', id: m.id })
    tick(w)
    assert.equal(p.pos, kit ? r.pos : 'gray')
    assert.equal(p.kit, kit ? 0 : 3)
    assert.equal(m.stall, 2)
    assert.equal(w.totals.fees, 0)
    assert.equal(w.totals.blocks, 0)
    assert.equal(w.totals.screens, kit)
    assert.equal(w.totals.fights, 1)
  }
})
test('掩护撤离不履约，损失押金且下刻不能移动', () => {
  const { w, p, r } = setup('screen')
  p.kit = 1
  r.pos = p.pos = 'gray-reed-1'
  r.mode = 'rest'
  w.actors.push(r)
  command(w, { type: 'watch', to: r.pos, contract: true })
  p.shift = { pos: p.pos, source: 'gray', pay: 4, power: 7, ready: 3, through: 6, served: 3 }
  assert.match(forecast(p, r, p.pos), /林泽 · 掩护撤离/)
  tick(w)
  assert.equal(w.totals.forfeits, bond)
  assert.equal(w.totals.contractPay, 0)
  assert.equal(p.shift, null)
  assert.equal(p.breakaway, 1)
  command(w, { type: 'move', to: 'reed' })
  tick(w)
  assert.equal(p.pos, 'gray-reed-1')
  tick(w)
  assert.equal(p.pos, 'reed')
})
test('原有存档缺计数时仍可连续巡路，读档补算与逐刻推进相同', () => {
  const w = createWorld()
  for (const k of ['kits', 'kitSpent', 'lines', 'screens', 'playerRewards']) delete w.totals[k]
  for (const [type, value] of [
    ['tactic', 'line'],
    ['kitMax', 16],
    ['stance', 'adaptive'],
    ['patrol', null],
  ])
    assert.ok(command(w, { type, value }))
  tick(w)
  const save = JSON.parse(JSON.stringify(w))
  const clock = { ...createClock(0), running: true }
  sync(clock, clock.ms * 300, () => tick(save))
  for (let i = 0; i < 300; i++) tick(w)
  assert.deepEqual(JSON.parse(JSON.stringify(save)), JSON.parse(JSON.stringify(w)))
  assert.ok(w.totals.lines > 0)
  assert.equal(w.totals.kits * 3, w.totals.lines + w.actors[0].kit)
})
