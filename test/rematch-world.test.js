import { command, createWorld, tick } from '../src/world.js'
import { careOutlook } from '../src/care.js'
import { automationView } from '../src/automation-view.js'
import { rematchView, lossBrief } from '../src/rebuild-view.js'
import { recruit } from '../src/company.js'
import { decisiveHire } from '../src/rematch.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
import { lastDecisive, reportAt } from '../src/combat-log.js'
import { banner, combatPanel } from '../src/combat-view.js'
import assert from 'node:assert/strict'
import test from 'node:test'
const copy = (x) => JSON.parse(JSON.stringify(x))
function start(mode = 'patrol', role = 'guard') {
  const w = createWorld()
  assert(command(w, { type: mode, id: 'cart' }))
  if (role) assert(command(w, { type: 'rebuild', role, afterLoss: true }))
  return w
}
function to(w, n) {
  while (w.tick < n) tick(w)
  return w
}
const button = (s) => s
test('战后改阵只改变现令，带伤齐进，休养目的地和归期在确认前后与行军一致', () => {
  const w = to(start('patrol', null), 1),
    a = w.actors[0],
    r = w.battles[0]
  const before = structuredClone(r)
  assert.equal(r.rematch.now.plan.strength, 4)
  assert.equal(r.rematch.rested.plan.strength, 7)
  assert.equal(r.rematch.shield.plan.strength, 8)
  assert.match(lossBrief(w, a, button), /顶盾/)
  command(w, { type: 'formation', value: 'shield' })
  assert.match(rematchView(w, a, r, button), /没有可战卫士，暂用齐进/)
  assert.match(rematchView(w, a, r, button), /仍会带伤出勤/)
  assert(!careOutlook(w, a))
  for (const [type, value] of [
    ['stance', 'adaptive'],
    ['care', 'town'],
  ])
    assert(command(w, { type, value }))
  assert.deepEqual(careOutlook(w, a), { goal: 'gray', steps: 1, night: 2 })
  assert.match(automationView(w, button), /灰石城 · 返镇休养/)
  assert.deepEqual(r, before)
  tick(w)
  assert(a.tending)
  assert.equal(a.pos, 'gray')
  to(w, 7)
  assert.equal(a.units[1].wounded, 2)
  tick(w)
  assert.equal(a.units[1].wounded, 0)
  assert(!a.tending)
  to(w, 10)
  assert.equal(w.battles[0].plan.outcome, 'win')
  assert.equal(w.battles[0].plan.opening.formation, 'shield')
  assert.equal(a.units.length, 3)
})
test('真实入队后首次改变胜负才留档，记下入队、出战与升档的时序', () => {
  const w = to(start(), 77),
    [p] = w.actors
  assert.equal(p.units[3].enlistedAt, 3)
  assert(!lastDecisive(w))
  const abs = openAbsence(w)
  tick(w)
  recordAbsence(abs, w)
  assert.match(absenceView(abs, w), /首次助胜 1 人次/)
  const f = lastDecisive(w)
  assert.equal(f.tick, 78)
  assert.equal(f.us.ranks[3].xp, 2)
  assert.equal(f.us.ranks[3].promoted, 1)
  assert.equal(f.us.ranks[3].decisive, true)
  assert.equal(p.units[3].decisiveAt, 78)
  assert.equal(f.plan.strength, 13)
  assert.deepEqual(f.decisive.without, { strength: 10, enemy: 11, outcome: 'loss', stance: 'guard' })
  const read = copy(to(w, 1460))
  assert.equal(read.totals.decisiveHires, 1)
  assert(!read.battles.some((r) => r.tick === 78))
  assert.equal(reportAt(read, 78), lastDecisive(read))
  assert.match(automationView(read, button), /第 78 刻.*卫士首次扭转战局/)
  const before = copy(read)
  assert.match(banner(reportAt(read, 78), button, true), /缺席推演 10∶11 败/)
  assert.match(combatPanel(read, read.actors[0], button, 78, false), /第 3 刻入队/)
  assert.deepEqual(read, before)
})
test('未参战、已记功或同样能赢的成员不会认领关键一战', () => {
  const w = start('patrol', null),
    [a, , , , b] = w.actors
  const pos = 'gray-fort-1'
  assert(recruit(a, 'guard'))
  const u = a.units.at(-1)
  u.enlistedAt = 8
  assert(decisiveHire(a, b, pos))
  a.stance = 'press'
  assert(!decisiveHire(a, b, pos))
  a.stance = 'guard'
  u.wounded = 1
  assert(!decisiveHire(a, b, pos))
  u.wounded = 0
  u.decisiveAt = 9
  assert(!decisiveHire(a, b, pos))
  delete u.decisiveAt
  a.morale = 0
  a.lastPaid = 3
  assert(!decisiveHire(a, b, pos))
})
test('补员理货、常规理货、跨夜招募和护送费分账，取消不重新开账', () => {
  const w = to(start('escort', null), 119),
    [a] = w.actors
  assert(command(w, { type: 'rebuild', role: 'guard' }))
  const abs = openAbsence(w)
  while (w.tick < 140) {
    tick(w)
    recordAbsence(abs, w)
  }
  assert.equal(w.totals.rebuildSpent, 18)
  assert.equal(abs.flows['补员招募'], -18)
  assert.equal(
    Object.values(abs.flows).reduce((n, x) => n + x, 0),
    a.cash - abs.start.cash,
  )
  to(w, 400)
  const r = w.automation.current
  assert(r.workPay > 0 && r.rebuildPay > 0)
  assert.equal(r.income, r.workPay + r.rebuildPay + r.fees + r.captured + r.rewards + r.spoils)
  assert.equal(r.expense, r.rebuildSpent + r.wages + r.lostGold)
  assert.equal(r.income - r.expense, a.cash - 90)
  assert.match(automationView(w, button), /补员理货.*常规理货.*其他 0 G/)
  assert.equal(r.start, 0)
})
test('身负货物时预批遇败自动取消，不能挪用商货或留着授权', () => {
  const w = start('escort'),
    [p] = w.actors
  p.cargo.herb = 4
  to(w, 3)
  assert.equal(w.totals.losses, 1)
  assert(!p.afterLoss && !p.rebuild)
  assert.match(w.rebuildStopped.reason, /清货/)
  assert(!w.totals.rebuildSpent)
})
test('长期无进展退出，不能把补员变成死循环', () => {
  const w = start('patrol', null),
    [a] = w.actors
  a.cash = 0
  assert(command(w, { type: 'rebuild', role: 'guard' }))
  for (let i = 0; i < 30; i++) {
    for (const key of Object.keys(w.markets)) w.worked[key] = true
    tick(w)
  }
  assert(!a.rebuild)
  assert.match(w.rebuildStopped.reason, /七日/)
  assert.equal(a.units.length, 3)
  assert(a.recovering)
  assert.equal(a.mode, 'patrol')
})
