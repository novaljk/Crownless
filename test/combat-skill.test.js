import test from 'node:test'
import assert from 'node:assert/strict'
import {
  battle,
  createCompany,
  previewBattle,
  recruit,
  stats,
  upkeep,
  veteranBonus,
} from '../src/company.js'
import { setSkill, skillPanel } from '../src/combat-skill.js'
import { flankBattle, flankForce } from '../src/flank.js'

const pos = 'gray-fort-1'

function pair(skill) {
  const a = createCompany('us', '战团', pos, 'player')
  const b = createCompany('wolves', '山寇', pos, 'raider')
  a.stance = 'adaptive'
  assert.ok(setSkill(a, skill))
  return [a, b]
}

test('轮护可预选，第一次实战后解锁，恢复后自动使用', () => {
  const [a, b] = pair('rotate')
  const before = skillPanel(a, (text) => text)
  assert.match(before, /实战 0\/1/)
  assert.equal(battle(a, b, 'adaptive', pos, 1).skill, undefined)
  assert.equal(a.units[1].wounded, 2)
  assert.match(
    skillPanel(a, (text) => text),
    /老兵未出战/,
  )
  for (const side of [a, b]) upkeep(side, true, 2)
  assert.match(
    skillPanel(a, (text) => text),
    /卫士 · 就绪/,
  )
  const result = battle(a, b, 'adaptive', pos, 3)
  assert.equal(result.skill, 'rotate')
  assert.equal(result.skillUser, 1)
  assert.match(result.report, /轮护.*少夺 4 G/)
  assert.equal(a.units[1].wounded, 1)
  upkeep(a, false, 3)
  assert.equal(a.units[1].wounded, 1)
  upkeep(a, false, 4)
  assert.equal(a.units[1].wounded, 0)
  assert.equal(a.skill, 'rotate')
})

test('轮护按实有现金少夺四金，预估与双方钱包一致，零收益也保留伤休效果', () => {
  for (const cash of [0, 3, 4, 5, 8, 24]) {
    const [a, b] = pair('rotate')
    a.units[1].xp = 1
    b.cash = cash
    const before = structuredClone([a, b])
    const plan = previewBattle(a, b, 'attack')
    assert.deepEqual([a, b], before)
    assert.equal(plan.loot, Math.min(8, cash) - (cash >= 4 ? 4 : 0))
    assert.equal(plan.injury, cash >= 4 ? 1 : 2)
    const result = battle(a, b, 'attack')
    assert.equal(result.skill, cash >= 4 ? 'rotate' : undefined)
    assert.equal(a.cash, 90 + plan.loot)
    assert.equal(b.cash, cash - plan.loot)
    assert.equal(a.units[1].wounded, plan.injury)
  }
})

function raiders() {
  const [a, b] = pair('raid')
  a.units[2].xp = 3
  recruit(b, 'guard')
  return [a, b]
}

test('强攻和应变仅在差一点时突袭翻胜，夺金由负转正，斥候取代卫士负伤', () => {
  for (const stance of ['attack', 'adaptive']) {
    const [a, b] = raiders()
    const ordinary = previewBattle({ ...a, skill: 'none' }, b, stance)
    assert.equal(ordinary.outcome, 'loss')
    assert.equal(ordinary.loot, -8)
    const plan = previewBattle(a, b, stance)
    assert.equal(plan.strength, 11)
    assert.equal(plan.loot, 8)
    assert.equal(plan.stance, 'attack')
    assert.equal(plan.injury, 3)
    const result = battle(a, b, stance, pos, 6)
    assert.equal(result.winner, a.id)
    assert.equal(result.skill, 'raid')
    assert.equal(result.skillUser, 2)
    assert.match(result.report, /突袭.*斥候伤休 3 日/)
    assert.deepEqual(
      a.units.map((u) => u.wounded),
      [0, 0, 3],
    )
    assert.equal(a.units[2].hurtDay, 6)
    assert.equal(stats(a).scouts, 0)
    assert.equal(a.cash, 98)
    assert.equal(b.cash, 10)
  }
})

test('操练经验只记战力，不提前解锁突袭，欠薪停战和伤员都不能替补', () => {
  const [a, b] = raiders()
  for (const [xp, bonus] of [
    [0, 0],
    [3, 1],
    [10, 2],
    [25, 3],
  ])
    assert.equal(veteranBonus({ xp }), bonus)
  Object.assign(a.units[2], { xp: 2, training: 1 })
  assert.equal(veteranBonus(a.units[2]), 1)
  assert.equal(previewBattle(a, b, 'attack').outcome, 'loss')
  recruit(a, 'scout')
  a.units[3].xp = 3
  a.morale = 0
  a.lastPaid = 3
  assert.match(
    skillPanel(a, (text) => text),
    /斥候 · 老兵未出战/,
  )
  a.morale = 3
  a.units[3].wounded = 1
  assert.equal(previewBattle(a, b, 'attack').outcome, 'loss')
})

test('尊重守势、常规胜利、绕行、器械与超出突袭范围的败局', () => {
  const [a, b] = raiders()
  assert.equal(previewBattle(a, b, 'guard').outcome, 'loss')
  assert.equal(previewBattle(a, b, 'avoid').skill, undefined)
  b.units[0].xp = 3
  assert.equal(previewBattle(a, b, 'adaptive').outcome, 'loss')
  b.units[0].xp = 0
  a.tactic = 'screen'
  a.kit = 1
  assert.equal(previewBattle(a, b, 'adaptive', 'iron-pine-1').tactic, 'screen')
  assert.equal(previewBattle(a, b, 'attack', 'iron-pine-1').skill, 'raid')
  recruit(a, 'scout')
  assert.equal(previewBattle(a, b, 'adaptive').outcome, 'escape')
  assert.equal(previewBattle(a, b, 'attack').skill, undefined)
  const [p, r] = pair('rotate')
  p.units[1].xp = 1
  Object.assign(p, { kit: 1, tactic: 'line' })
  assert.equal(previewBattle(p, r, 'adaptive', pos).tactic, 'line')
  recruit(p, 'guard')
  assert.equal(previewBattle(p, r, 'adaptive').skill, undefined)
})

test('包抄只用剩余参战者，指定老兵承伤，旧档和关闭战技结果一致', () => {
  const [a, b] = pair('rotate')
  assert.equal(setSkill(a, '__proto__'), false)
  a.units[1].xp = 1
  assert.equal(previewBattle(flankForce(a), b, 'attack').skill, undefined)
  recruit(a, 'guard')
  a.units[3].xp = 2
  const result = flankBattle(a, b, 'adaptive', pos, 4)
  assert.equal(result.skill, 'rotate')
  assert.equal(a.units[1].xp, 1)
  assert.equal(a.units[3].wounded, 1)
  assert.equal(a.cash, 76)
  const [p, r] = raiders()
  const old = structuredClone(p)
  delete old.skill
  assert.ok(setSkill(p, 'none'))
  assert.deepEqual(battle(p, structuredClone(r), 'adaptive'), battle(old, r, 'adaptive'))
})
