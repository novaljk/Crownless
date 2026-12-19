import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick, patrolPreview } from '../src/world.js'
import { lookout } from '../src/march.js'
import { nextRankPair } from '../src/coordination-growth.js'
import { jointPlan } from '../src/joint.js'

const w = createWorld()
const player = w.actors[0]
command(w, { type: 'patrol' })
tick(w)
command(w, { type: 'rebuild', role: 'guard' })
function snapshot(at) {
  while (w.tick < at - 1) tick(w)
  const { lead, ally } = lookout(w, player).joint
  return structuredClone([player, lead, ally, patrolPreview(w).field])
}
const first = snapshot(390)
const second = snapshot(403)

test('第390刻两名卫士各差一战，单升只能拦住援军，不能赢下先锋对决', () => {
  const args = structuredClone(first)
  assert.deepEqual(nextRankPair(...args), {
    lead: 1,
    cut: 3,
    members: [
      { index: 1, from: 24, to: 25 },
      { index: 3, from: 24, to: 25 },
    ],
    before: { strength: 15, enemy: 17, blocked: 1 },
    after: { strength: 17, enemy: 11, blocked: 2 },
    formation: 'shield',
    response: 'guard',
  })
  assert.deepEqual(args, first)
  args[0].units[1].xp++
  const result = nextRankPair(...args)
  assert.deepEqual(result.members, [{ index: 3, from: 24, to: 25 }])
  assert.equal(result.before.blocked, 2)
})

test('第403刻已有无伤分工，即使其他成员临近晋级也无需推荐', () => {
  const [a, lead, ally, pos] = structuredClone(second)
  assert.equal(pos, 'gray-fort-2')
  const joint = jointPlan({ ...a, formation: 'shield', response: 'guard' }, lead, ally, pos)
  assert.equal(joint.plan.outcome, 'win')
  assert.equal(joint.plan.injury, 0)
  assert.equal(joint.plan.opening.bonus, 1)
  assert.ok(joint.chosen.test.blocked)
  assert.equal(nextRankPair(a, lead, ally, pos), null)
  a.units.push({ role: 'scout', xp: 2, wounded: 0 })
  assert.equal(nextRankPair(a, lead, ally, pos), null)
})

test('操练计入门槛，提示只写真实参战数，按原阵编号', () => {
  const [a, ...rest] = structuredClone(first)
  a.units.splice(1, 0, { role: 'guard', wounded: 1, xp: 24 })
  Object.assign(a.units[2], { xp: 23, training: 1 })
  const result = nextRankPair(a, ...rest)
  assert.deepEqual(result.members, [
    { index: 2, from: 23, to: 24 },
    { index: 4, from: 24, to: 25 },
  ])
  assert.equal(result.lead, 4)
  assert.equal(result.cut, 2)
})

test('不替换强攻常令，不提升伤员、停战者或差两次者', () => {
  const [a, ...rest] = structuredClone(first)
  assert.equal(nextRankPair({ ...a, stance: 'attack' }, ...rest), null)
  assert.equal(nextRankPair({ ...a, morale: 0, lastPaid: 3 }, ...rest), null)
  a.units[3].wounded = 1
  assert.equal(nextRankPair(a, ...rest), null)
  Object.assign(a.units[3], { wounded: 0, xp: 23 })
  assert.equal(nextRankPair(a, ...rest), null)
})

test('第3与第10战只需先锋成长时，不附带提升截援者和旁人', () => {
  for (const rank of [3, 10]) {
    const [a, lead, ally, pos] = structuredClone(first)
    for (const u of [...a.units, ...ally.units]) u.xp = rank - 1
    for (const u of lead.units) u.xp = rank
    const result = nextRankPair(a, lead, ally, pos)
    assert.deepEqual(result.members, [{ index: 1, from: rank - 1, to: rank }])
    assert.equal(result.lead, 1)
    assert.equal(result.cut, 3)
  }
})
