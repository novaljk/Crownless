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
  assert.equal(f.support.alternative.outcome, 'win')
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
  p.units[2].xp = 1
  command(w, { type: 'response', value: 'safe' })
  const c = jointPlan(p, r, s, pos)
  assert.equal(c.hold.outcome, 'escape')
  assert.equal(c.split.injury, 2)
  assert.equal(c.cut, false)
  assert.equal(command(w, { type: 'response', value: 'constructor' }), false)
  command(w, { type: 'response', value: 'split' })
  const saved = JSON.parse(JSON.stringify(w))
  tick(w)
  tick(saved)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(saved)))
  const f = w.battles[0]
  assert.equal(f.support.scout, 3)
  assert.equal(f.support.alternative.outcome, 'escape')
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
test('求胜只在能打赢时优先强攻，仍能防守和脱离', () => {
  const { p, r } = setup('scout')
  assert.equal(previewBattle(p, r, 'press', pos).stance, 'guard')
  r.units[0].xp = 10
  assert.equal(previewBattle(p, r, 'adaptive', pos).outcome, 'escape')
  assert.equal(previewBattle(p, r, 'press', pos).injury, 2)
  r.units[1].xp = 25
  assert.equal(previewBattle(p, r, 'press', pos).outcome, 'escape')
})
