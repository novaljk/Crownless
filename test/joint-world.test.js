import { jointReports, reportAt } from '../src/combat-log.js'
import { combatPanel, banner } from '../src/combat-view.js'
import { travelView } from '../src/road-view.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick } from '../src/world.js'
import { recruit, previewBattle } from '../src/company.js'
import { jointPlan } from '../src/joint.js'
import { lookout } from '../src/march.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
const pos = 'gray-fort-2'
function setup(role = 'guard') {
  const w = createWorld()
  const [p, , , , r, s] = w.actors
  w.actors = [p, r, s]
  p.pos = pos
  r.pos = s.pos = 'gray-fort-1'
  recruit(p, role)
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'patrol' })
  return { w, p, r, s }
}
test('双匪均迎面接触，合力预警和实战一致，只结算一份夺金，援兵归原队', () => {
  const { w, p, r, s } = setup()
  p.routing = 'detour'
  p.lossOnly = true
  const before = structuredClone(w)
  const view = lookout(w, p)
  assert.deepEqual(w, before)
  assert.ok(view.lossHazards.includes(pos))
  assert.ok(view.hazards.includes(pos))
  assert.equal(view.joint.hold.enemy, 14)
  tick(w)
  const f = w.battles[0]
  assert.deepEqual(f.plan, view.joint.hold)
  assert.equal(f.support.count, 2)
  assert.equal(f.support.options.find((o) => o.role === 'guard').plan.outcome, 'win')
  assert.equal(f.support.options.find((o) => o.role === 'scout').plan.outcome, 'loss')
  assert.equal(f.them.ranks.filter((u) => u.support).length, 2)
  assert.equal(s.cash, 36)
  assert.equal(r.cash, 44)
  assert.equal(p.cash, 64)
  assert.deepEqual(
    s.units.map((u) => u.xp),
    [1, 1, 0],
  )
  assert.equal(r.units.length, 3)
  assert.equal(w.totals.jointFights, 1)
  assert.equal(w.totals.fights, 1)
  assert.ok(s.cooldown)
})
test('截援由实战较少的斥候承担，不重复出阵；择机不会因可撤就误判无伤取胜', () => {
  const { w, p, r, s } = setup('scout')
  p.pos = 'gray-wheat-1'
  r.pos = s.pos = 'gray'
  p.units[2].xp = 1
  command(w, { type: 'response', value: 'safe' })
  const c = jointPlan(p, r, s, p.pos)
  assert.equal(c.hold.outcome, 'escape')
  assert.equal(c.options.find((o) => o.role === 'scout').plan.injury, 2)
  assert.equal(c.cut, false)
  assert.equal(command(w, { type: 'response', value: 'constructor' }), false)
  command(w, { type: 'response', value: 'split' })
  const saved = JSON.parse(JSON.stringify(w))
  tick(w)
  tick(saved)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(saved)))
  const f = w.battles[0]
  assert.equal(f.support.index, 3)
  assert.equal(f.support.hold.outcome, 'escape')
  assert.equal(f.us.ranks[3].field, false)
  assert.equal(f.us.ranks[3].gain, 0)
  assert.equal(f.us.ranks[3].cut, true)
  assert.equal(f.us.ranks[2].gain, 1)
  assert.equal(f.plan.injury, 2)
  assert.equal(f.gold, 8)
  assert.equal(s.units[0].xp, 0)
  assert.equal(w.automation.current.cuts, 1)
  assert.equal(w.automation.current.jointWins, 1)
})
test('无斥候或全队已能无伤胜时保留主阵', () => {
  const { p, r, s } = setup()
  p.response = 'safe'
  for (const u of p.units) u.xp = 25
  assert.equal(jointPlan(p, r, s, pos).cut, false)
  p.response = 'split'
  p.units[2].wounded = 1
  assert.equal(jointPlan(p, r, s, pos).cut, false)
})
test('会合走空或只对穿其中一支，不隔空增援；遇到另一队仍正常打', () => {
  const { w, p, r, s } = setup()
  r.pos = pos
  s.pos = 'gray-fort-3'
  command(w, { type: 'move', to: 'fort' })
  tick(w)
  assert.equal(w.totals.rallies, 1)
  assert.equal(w.totals.jointFights, 0)
  assert.equal(w.battles[0].enemy, s.id)
  assert.equal(w.battles[0].support, undefined)
  assert.equal(r.units[0].xp, 0)
  assert.equal(p.pos, 'gray-fort-3')
})
test('原地追击已会合的双匪，诱离援军后仅主攻受伤，离线和战报一致', () => {
  const { w, p, r, s } = setup()
  p.mastery = { drill: 1 }
  r.pos = s.pos = p.pos
  command(w, { type: 'hunt', id: r.id })
  command(w, { type: 'response', value: 'safe' })
  const start = openAbsence(w)
  tick(w)
  recordAbsence(start, w)
  assert.match(absenceView(start, w), /遭合击 1 次，截援 1 次/)
  const f = w.battles[0]
  assert.equal(f.support.cut, true)
  assert.equal(
    s.units.some((u) => u.wounded),
    false,
  )
  assert.equal(f.plan.outcome, 'win')
  assert.equal(w.totals.playerWins, 1)
  assert.equal(p.mode, 'rest')
})
test('同一窄道，卫士全拦仍差一点；合练使择机转为派卫士，截援者不再出阵', () => {
  const { p, w } = setup()
  p.response = 'safe'
  const before = lookout(w, p).joint
  const [scout, guard] = before.options
  assert.equal(scout.test.blocked, 0)
  assert.equal(scout.enemy.supportIndices.length, 2)
  assert.equal(guard.test.blocked, 2)
  assert.equal(guard.plan.injury, 2)
  assert.equal(before.cut, false)
  const original = structuredClone(w)
  tick(original)
  assert.equal(original.battles[0].support.cut, false)
  assert.equal(original.battles[0].plan.outcome, 'loss')
  p.mastery = { drill: 1 }
  const view = lookout(w, p).joint
  assert.equal(view.chosen.role, 'guard')
  assert.equal(view.plan.strength, 8)
  tick(w)
  const f = w.battles[0]
  assert.deepEqual(f.plan, view.plan)
  assert.equal(f.support.blocked, 2)
  assert.equal(f.support.role, 'guard')
  assert.equal(f.us.ranks[f.support.index].gain, 0)
  assert.equal(p.units[f.support.index].blocked, 2)
  assert.equal(w.automation.current.guardCuts, 1)
  assert.equal(w.totals.playerBlocked, 2)
  assert.deepEqual(w.actors[2].lastCut, { terrain: 'pass', id: 'us' })
})
test('平野老斥带路，后排被截，前排参与主阵，副队不领夺金；换令与查看不改变记忆', () => {
  const { p, w, r, s } = setup()
  p.pos = 'gray-wheat-1'
  r.pos = s.pos = 'gray'
  p.response = 'split'
  s.units[2].xp = p.units[2].xp = 3
  s.lastCut = { terrain: 'plain', id: 'us' }
  const old = structuredClone(w)
  const before = lookout(w, p).joint
  assert.deepEqual(w, old)
  assert.equal(before.chosen.test.blocked, 1)
  assert.equal(before.combined.guided, true)
  assert.equal(before.plan.enemy, 11)
  const start = openAbsence(w)
  tick(w)
  recordAbsence(start, w)
  const f = w.battles[0]
  assert.deepEqual(f.plan, before.plan)
  assert.deepEqual(f.support.column, ['scout', 'guard'])
  assert.equal(f.them.ranks.length, 4)
  assert.equal(f.them.ranks.at(-1).support, s.name)
  assert.equal(f.them.ranks.at(-1).gain, 1)
  assert.equal(s.units[2].xp, 4)
  assert.equal(s.units[0].xp, 0)
  assert.equal(s.cash, 36)
  assert.equal(r.cash, 44)
  assert.equal(p.cash, 64)
  assert.equal(p.units[2].xp, 3)
  assert.equal(w.automation.current.guided, 1)
  assert.match(absenceView(start, w), /拦下援兵 1 人次.*带路 1 次/)
  old.counter = false
  tick(old)
  assert.equal(old.battles[0].support.blocked, 2)
  assert.equal(old.battles[0].support.guided, false)
  assert.equal(old.battles[0].plan.outcome, 'win')
})
test('强派不适地的斥候，零拦截也扣主阵人手，援军全员参战，没有新记忆', () => {
  const { p, w, s } = setup()
  p.response = 'split'
  const before = lookout(w, p).joint
  tick(w)
  const f = w.battles[0]
  assert.deepEqual(f.plan, before.plan)
  assert.equal(f.support.blocked, 0)
  assert.equal(f.us.ranks[2].field, false)
  assert.equal(f.us.ranks[2].gain, 0)
  assert.equal(f.them.ranks.length, 5)
  assert.equal(f.plan.strength, 8)
  assert.equal(f.plan.enemy, 14)
  assert.equal(s.lastCut, undefined)
  assert.equal(s.cooldown, 3)
  assert.equal(w.automation.current.attempted, 2)
  assert.equal(w.automation.current.blocked, 0)
})
test('同伤转胜会接受原本就要承受的伤期，不用无伤脱离换强攻', () => {
  const { w, p } = setup()
  assert.ok(command(w, { type: 'response', value: 'turn' }))
  const c = lookout(w, p).joint
  assert.equal(c.hold.outcome, 'loss')
  assert.equal(c.plan.outcome, 'win')
  assert.equal(c.chosen.role, 'guard')
  assert.equal(c.hold.injury, c.plan.injury)
  tick(w)
  assert.deepEqual(w.battles[0].plan, c.plan)
  const other = setup('scout')
  other.p.pos = 'gray-wheat-1'
  other.r.pos = other.s.pos = 'gray'
  other.p.response = 'turn'
  const stay = lookout(other.w, other.p).joint
  assert.equal(stay.options[0].plan.outcome, 'win')
  assert.equal(stay.options[0].plan.injury, 2)
  assert.equal(stay.cut, false)
  assert.equal(stay.plan.outcome, 'escape')
})
test('截援前合练预估只读，购买不耗时；无合练对照保留原分兵，不受战后修改影响', () => {
  const { w, p } = setup()
  p.response = 'safe'
  const locked = travelView(w, p).joint.drill
  assert.ok(locked.reason)
  w.totals.playerWins = 1
  const start = structuredClone(w)
  const { drill } = travelView(w, p).joint
  assert.deepEqual(w, start)
  assert.equal(drill.reason, '')
  assert.equal(drill.price, 12)
  assert.ok(command(w, { type: 'mastery', id: 'drill' }))
  assert.equal(w.tick, start.tick)
  assert.equal(p.cash, start.actors[0].cash - 12)
  assert.equal(p.mode, 'patrol')
  tick(w)
  const f = w.battles[0]
  assert.deepEqual(f.plan, drill.plan)
  assert.equal(f.support.untrained.injury, 2)
  assert.equal(f.support.untrained.outcome, 'win')
  assert.equal(f.plan.injury, 0)
  assert.equal(f.support.assembly, 'gray-fort-2')
  assert.equal(f.pos, 'gray-fort-1')
  const view = () => combatPanel(w, p, () => '', f.tick, false)
  assert.match(view(), /若无合练 · 强攻/)
  assert.match(view(), /实战 · 防守/)
  assert.match(view(), /敌军集结在/)
  p.mastery.drill = 0
  p.response = 'hold'
  assert.match(view(), /交锋时预估 · 择机截援/)
})
test('普通交锋挤出合击后可跨存档复盘，只额外保留最近两次且不重复', () => {
  const { w, p, r, s } = setup()
  const contact = (joint) => {
    p.pos = r.pos = s.pos = pos
    for (const a of [p, r, s]) {
      a.cooldown = 0
      a.cash = 100
      for (const u of a.units) {
        u.wounded = 0
        u.xp = 0
      }
    }
    w.rally = joint
    command(w, { type: 'hunt', id: r.id })
    tick(w)
    assert.equal(w.battles[0].tick, w.tick)
    assert.equal(!!w.battles[0].support, joint)
  }
  contact(true)
  contact(true)
  for (let i = 0; i < 12; i++) contact(false)
  const read = JSON.parse(JSON.stringify(w))
  assert.equal(read.battles.length, 12)
  assert.deepEqual(
    jointReports(read).map((f) => f.tick),
    [2, 1],
  )
  const f = reportAt(read, 1)
  assert.equal(f.support.count, 2)
  const before = structuredClone(read)
  assert.match(
    combatPanel(read, read.actors[0], () => '', 1, false),
    /第 1 日/,
  )
  assert.match(
    banner(f, () => '', true),
    /援兵接近/,
  )
  assert.deepEqual(read, before)
  contact(true)
  assert.equal(reportAt(w, 1), undefined)
  assert.equal(w.pastJoint.length, 1)
  assert.deepEqual(
    jointReports(w).map((f) => f.tick),
    [15, 2],
  )
})
test('求胜只在能打赢时优先强攻，仍能防守和脱离', () => {
  const { p, r } = setup('scout')
  assert.equal(previewBattle(p, r, 'press', pos).stance, 'guard')
  r.units[0].xp = 10
  assert.equal(previewBattle(p, r, 'adaptive', pos).outcome, 'escape')
  assert.equal(previewBattle(p, r, 'press', pos).injury, 2)
  r.units[1].xp = 25
  assert.equal(previewBattle(p, r, 'press', pos).outcome, 'escape')
})
