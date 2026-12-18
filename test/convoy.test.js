import test from 'node:test'
import assert from 'node:assert/strict'
import { convoyPlan } from '../src/convoy.js'
import { battle, createCompany, previewBattle, recruit } from '../src/company.js'
import { jointPlan } from '../src/joint.js'
import { rememberCut } from '../src/reinforcement.js'
import { flankForce } from '../src/flank.js'

const pass = 'gray-fort-1'
const woods = 'iron-pine-1'
const risk = { id: 'cart', name: '商队', items: ['herb', 'herb'], value: 24 }

function setup() {
  const a = createCompany('us', '战团', pass, 'player')
  const b = createCompany('outlaws', '断索帮', pass, 'raider')
  const ally = createCompany('wolves', '山寇', pass, 'raider')
  a.stance = 'guard'
  return [a, b, ally]
}

test('默认保持命令，两档按实际在险件数和货值过线，预览不改变队伍或货物', () => {
  const [a, b] = setup()
  for (const [policy, cargo, expected] of [
    [undefined, risk, false],
    ['off', risk, false],
    ['valuable', null, false],
    ['valuable', { ...risk, value: 23 }, false],
    ['valuable', risk, true],
    ['all', null, false],
    ['all', { ...risk, items: [] }, false],
    ['all', { ...risk, items: 0 }, false],
    ['all', { ...risk, items: 1, value: 9 }, true],
  ]) {
    a.convoy = policy
    const before = structuredClone([a, b, cargo])
    const plan = convoyPlan(a, b, pass, cargo)
    assert.equal(plan.commit, expected)
    assert.deepEqual(plan.regular, previewBattle(a, b, 'guard', pass))
    assert.deepEqual(plan.rescue, previewBattle(a, b, 'press', pass))
    assert.equal(plan.regular.outcome, 'loss')
    assert.equal(plan.rescue.outcome, 'win')
    assert.ok(plan.reason)
    assert.deepEqual([a, b, cargo], before)
  }
})

test('避战能走而求胜能赢才改，原令能赢或求胜无力翻盘则保持', () => {
  const [a, b] = setup()
  a.convoy = 'all'
  a.stance = 'avoid'
  recruit(a, 'scout')
  recruit(b, 'guard')
  const plan = convoyPlan(a, b, pass, risk)
  assert.equal(plan.regular.outcome, 'escape')
  assert.equal(plan.rescue.stance, 'attack')
  assert.equal(plan.commit, true)
  assert.match(plan.reason, /脱离.*伤休 2 日/)
  for (const stance of ['attack', 'press']) {
    a.stance = stance
    assert.equal(convoyPlan(a, b, pass, risk).commit, false)
  }
  a.stance = 'avoid'
  recruit(b, 'guard')
  assert.equal(convoyPlan(a, b, pass, risk).commit, false)
  for (const u of a.units) u.wounded = 2
  assert.equal(convoyPlan(a, b, pass, risk).rescue.outcome, 'unavailable')
})

test('不绕过装备和战技，实际临时求胜的战损和夺金符合预估', () => {
  const [a, b] = setup()
  Object.assign(a, { convoy: 'all', stance: 'avoid', tactic: 'line', kit: 1, skill: 'rotate' })
  a.units[1].xp = 1
  const line = convoyPlan(a, b, pass, risk)
  assert.equal(line.commit, true)
  assert.equal(line.rescue.tactic, 'line')
  assert.match(line.reason, /消耗 1 次器械/)
  assert.equal(a.kit, 1)
  a.stance = 'guard'
  assert.equal(convoyPlan(a, b, pass, risk).commit, false)
  a.tactic = 'screen'
  const escape = convoyPlan(a, b, woods, risk)
  assert.equal(escape.rescue.tactic, 'screen')
  assert.equal(escape.commit, false)
  a.kit = 0
  const plan = convoyPlan(a, b, pass, risk)
  assert.equal(plan.commit, true)
  assert.equal(plan.rescue.skill, 'rotate')
  const cash = a.cash
  assert.equal(battle(a, b, 'press', pass).winner, a.id)
  assert.equal(a.cash - cash, plan.rescue.loot)
  assert.equal(a.units[1].wounded, plan.rescue.injury)
  assert.equal(a.stance, 'guard')
})

test('已派卫士包抄就用余部预判，不能凭空补回卫士抢先手', () => {
  const [a, b] = setup()
  Object.assign(a, { convoy: 'valuable', formation: 'shield' })
  assert.equal(convoyPlan(a, b, pass, risk).regular.outcome, 'win')
  const out = convoyPlan(flankForce(a), b, pass, risk)
  assert.ok(out.rescue.opening.disabled)
  assert.equal(out.rescue.outcome, 'loss')
  assert.equal(out.commit, false)
})

test('遭遇合击必须分别重算截援。引路者使原有救援失败，关闭反制可重现成功', () => {
  const [a, b, ally] = setup()
  recruit(a, 'guard')
  Object.assign(a, { convoy: 'valuable', morale: 2, response: 'split' })
  ally.units[2].xp = 3
  rememberCut(ally, woods)
  const before = structuredClone([a, b, ally])
  const counter = convoyPlan(a, b, woods, risk, ally)
  assert.equal(counter.commit, false)
  assert.equal(counter.rescue.enemy, 11)
  const clear = convoyPlan(a, b, woods, risk, ally, false)
  assert.deepEqual(clear.regular, jointPlan(a, b, ally, woods, false).plan)
  assert.deepEqual(clear.rescue, jointPlan({ ...a, stance: 'press' }, b, ally, woods, false).plan)
  assert.equal(clear.rescue.enemy, 8)
  assert.equal(clear.commit, true)
  assert.deepEqual([a, b, ally], before)
  a.response = 'turn'
  const turn = convoyPlan(a, b, woods, risk, ally, false)
  assert.equal(turn.regular.enemy, 14)
  assert.equal(turn.rescue.enemy, 8)
  assert.equal(turn.commit, true)
  ally.units[0].wounded = ally.units[1].wounded = 2
  assert.deepEqual(convoyPlan(a, b, woods, risk, ally), convoyPlan(a, b, woods, risk))
})
