import { lastConvoy, reportAt } from '../src/combat-log.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { decideCover, resolveCover } from '../src/cover.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
import { automationView } from '../src/automation-view.js'
import { saleWarning, warningCover, convoyReview } from '../src/convoy-view.js'
import { createWorld, command, tick } from '../src/world.js'
import { rankRelief } from '../src/relief.js'
import { regroupAtGate } from '../src/cover.js'
function start(wait = false) {
  const w = createWorld()
  command(w, { type: 'recruit', role: 'scout' })
  tick(w)
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'regroup', value: wait })
  command(w, { type: 'escort', id: 'cart' })
  return w
}
function short(stayLoaded = false) {
  const w = createWorld()
  for (const [type, value] of Object.entries({ regroup: true, convoy: 'all', stayLoaded }))
    command(w, { type, value })
  command(w, { type: 'escort', id: 'cart' })
  return w
}

function until(w, n) {
  while (w.tick < n) tick(w)
  return w
}
const once = { type: 'coverOnce', id: 'cart', enemy: 'outlaws', tick: 37 }
const btn = (s) => s
test('同路同车同匪，原令脱离失货，临时强攻同步计伤、赏金和护费，免劫货值不入账', () => {
  const w = until(start(), 36),
    [p, m] = w.actors
  const run = w.automation.current
  const { fees, income } = run
  assert.equal(m.cargo.herb, 5)
  assert.equal(p.cash, 117)
  const before = structuredClone(w)
  const danger = warningCover(w, p, rankRelief(w, p), btn)
  assert.match(danger, /草药 × 2.*24 G/)
  assert.match(danger, /仅下刻护这车/)
  assert.deepEqual(w, before)
  const absent = openAbsence(w)
  tick(w)
  recordAbsence(absent, w)
  assert.equal(m.cargo.herb, 3)
  assert.equal(run.fees, fees)
  assert.equal(p.cash, 117)
  assert.equal(w.lastEscortLoss.reason, '本团脱离')
  assert.match(absenceView(absent, w), /护送目标失守 1 次，丢货 2 件/)
  for (const order of [once, { type: 'convoy', value: 'valuable' }, { type: 'convoy', value: 'all' }]) {
    const v = structuredClone(before)
    assert(command(v, order))
    assert.equal(v.tick, 36)
    assert.equal(rankRelief(v, v.actors[0])[0].reason, '')
    const gap = openAbsence(v)
    tick(v)
    recordAbsence(gap, v)
    const [a, cart] = v.actors
    const f = v.battles[0]
    assert.deepEqual(f.plan, f.convoy.rescue)
    assert.equal(f.convoy.regular.outcome, 'escape')
    assert.equal(f.convoy.saved, true)
    assert.equal(f.convoy.fee, 2)
    assert.equal(cart.cargo.herb, 5)
    assert.equal(a.stance, 'adaptive')
    assert.equal(a.units[1].wounded, 2)
    assert.equal(a.cash, 145)
    assert.equal(a.coverOnce, undefined)
    assert.equal(a.convoy, order.value)
    assert.equal(v.automation.current.income - income, 28)
    assert.equal(v.automation.current.fees - fees, 2)
    assert.equal(v.automation.current.convoyValue, 24)
    assert.match(absenceView(gap, v), /免劫基价 24 G，不计收入/)
    assert.equal(
      Object.values(gap.flows).reduce((n, x) => n + x, 0),
      28,
    )
    assert.match(convoyReview(f.convoy), order === once ? /单次护货/ : /持续规则/)
  }
})
test('一次许可校验时间和目标，能取消、被长期命令覆盖或遇敌改道自动到期', () => {
  const w = until(start(), 36),
    [p] = w.actors
  for (const invalid of [
    { type: 'convoy', value: '__proto__' },
    { type: 'stayLoaded', value: 1 },
    { type: 'regroup', value: 'true' },
    { ...once, tick: 38 },
    { ...once, id: 'pack' },
    { ...once, enemy: 'wolves' },
  ])
    assert(!command(w, invalid))
  for (const cmd of [
    { type: 'coverOnce', id: null },
    { type: 'convoy', value: 'off' },
  ]) {
    assert(command(w, once))
    assert(command(w, cmd))
    assert(!p.coverOnce)
  }
  assert(command(w, once))
  w.actors.find((a) => a.id === 'outlaws').cooldown = 8
  tick(w)
  assert(!p.coverOnce)
  assert.equal(w.missedCover, 37)
  assert(!command(w, once))
  assert(!w.totals.convoyCommits)
})
test('新货只等两刻，未移动不收费，重下令不能延长期限', () => {
  const w = start(true),
    [a, m] = w.actors
  assert.equal(regroupAtGate(w, a, m).steps, 2)
  const gap = openAbsence(w)
  tick(w)
  assert.equal(m.pos, 'wheat')
  assert.equal(regroupAtGate(w, a, m).steps, 1)
  tick(w)
  recordAbsence(gap, w)
  assert.match(absenceView(gap, w), /商车等候 2 刻/)
  assert.equal(m.pos, a.pos)
  assert.equal(w.totals.regroupTicks, 2)
  assert.equal(w.totals.fees, 0)
  assert(command(w, { type: 'regroup', value: true }))
  assert.equal(regroupAtGate(w, { ...a, cooldown: 2 }, m), null)
  tick(w)
  assert.equal(w.totals.fees, 2)
  assert.equal(w.automation.current.cycles, 1)
  assert.equal(w.automation.current.regroupTicks, 2)
})
test('等候只为可能及时抵达的同一支护卫，不延迟空车、筹饷或无钱雇佣的出发', () => {
  const w = start(true),
    [a, m] = w.actors
  for (const change of [
    { mode: 'patrol' },
    { job: { id: 'pack' } },
    { cooldown: 4 },
    { recovering: true },
    { errand: {} },
    { haul: {} },
    { regroup: false },
  ])
    assert.equal(regroupAtGate(w, { ...a, ...change }, m), null)
  for (const change of [{ cash: 0 }, { cargo: {} }, { freight: null }, { pos: 'gray' }])
    assert.equal(regroupAtGate(w, a, { ...m, ...change }), null)
  assert.equal(regroupAtGate(w, { ...a, pos: m.pos, cooldown: 2 }, m).cooldown, 1)
})
test('可劫粮食低于阈值，三人队在第十一刻只有有货就护才取得胜利', () => {
  const w = until(short(), 10)
  assert(command(w, { type: 'convoy', value: 'valuable' }))
  tick(w)
  assert.equal(w.battles[0].convoy.value, 18)
  assert.equal(w.battles[0].plan.outcome, 'loss')
  assert(!w.battles[0].convoy.commit)
  assert(!w.battles[0].convoy.fee)
})
test('离队卖缴获与带伤继续跟车承担不同损失，失守明细在快速推进后仍可追溯', () => {
  const w = until(short(), 11),
    [p, m] = w.actors
  const v = structuredClone(w)
  assert.equal(p.cash, 118)
  assert.match(saleWarning(w, p, btn), /工具 × 2.*无法随车拦敌/)
  assert.deepEqual(v, w)
  assert(command(v, { type: 'stayLoaded', value: true }))
  until(w, 14)
  until(v, 14)
  assert.equal(w.totals.spoilsIncome, 35)
  assert.equal(w.lastEscortLoss.tick, 13)
  assert.equal(w.lastEscortLoss.stolen, 2)
  assert.equal(m.cargo.grain, 4)
  assert.equal(v.actors[1].cargo.grain, 6)
  assert.equal(v.totals.playerStolen, 2)
  assert.equal(v.actors[0].salvage, null)
  assert.equal(v.totals.convoySaves, 1)
  until(w, 131)
  const run = w.automation.current
  assert.equal(run.income - run.expense, p.cash - 90)
  assert.equal(run.income, run.fees + run.captured + run.rewards + run.spoils)
  assert.equal(run.expense, run.wages + run.lostGold)
  assert.match(automationView(w, btn), /第 13 刻.*本团离队变卖缴获/)
  assert.equal(run.start, 0)
})
test('同敌多车以可劫货值最高者作出一次判断，随队不改保别车，巡卫救车不计本团', () => {
  const w = createWorld(),
    [p, cart, pack, , b] = w.actors
  Object.assign(p, { mode: 'patrol', convoy: 'all' })
  cart.cargo.grain = 2
  pack.cargo.tools = 2
  const d = new Map([cart, pack].map((m) => [m.id, { cart: m, pairs: new Map([[b.id, {}]]) }]))
  const plan = (e) => decideCover(w, d, p, b, e, false, 'gray-iron-1')
  assert.equal(plan().id, 'pack')
  assert.equal(plan(cart).id, 'cart')
  const c = plan()
  assert(c.commit)
  w.battles = [{ tick: 0, enemy: b.id, plan: c.rescue, convoy: c }]
  w.roadOutcomes = [{ tick: 0, merchant: c.id, enemy: b.id, outcome: 'guard' }]
  resolveCover(w, p, new Map(), new Map())
  assert(!c.saved)
  assert(!w.totals.convoyValue)
  assert.match(c.status, /巡卫/)
})
test('三人增援击退一股敌军，另一股同刻抢车，不能把胜仗记成护货成功', () => {
  const w = createWorld()
  for (const cmd of [
    { type: 'convoy', value: 'valuable' },
    { type: 'reliefFirst', value: true },
    { type: 'patrol' },
  ])
    assert(command(w, cmd))
  until(w, 448)
  const f = w.battles[0]
  assert.equal(f.tick, 448)
  assert.equal(f.plan.outcome, 'win')
  assert.equal(f.convoy.saved, false)
  assert.match(f.convoy.status, /另一队山寇.*丢货 2 件/)
  assert.equal(w.totals.convoyCommits, 1)
  assert(!w.totals.convoySaves)
})
test('护货改令超过十二战仍保留最近一次，离线读档可直达且按战时规则显示', () => {
  const w = start(true)
  command(w, { type: 'convoy', value: 'valuable' })
  until(w, 1460)
  const read = JSON.parse(JSON.stringify(w))
  assert.equal(read.battles.length, 12)
  const r = lastConvoy(read)
  assert(r.tick < read.battles.at(-1).tick)
  assert.equal(r, reportAt(read, r.tick))
  assert.equal(r.convoy.value, 32)
  assert.equal(r.convoy.fee, 2)
  assert.equal(w.totals.convoyCommits, 1)
  assert.equal(w.totals.playerStops, 20)
  assert(automationView(read, btn).includes('第 ' + r.tick + ' 刻 · 银秤商队改令'))
  assert.equal([...(read.pastJoint ?? []), read.pastConvoy].filter((x) => x?.tick === r.tick).length, 1)
})
