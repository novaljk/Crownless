import test from 'node:test'
import assert from 'node:assert/strict'
import { battle, createCompany, previewBattle, recruit, stats } from '../src/company.js'
import { points } from '../src/map.js'
import { terrainAt } from '../src/terrain.js'

const road = (type) => Object.keys(points).find((id) => terrainAt(id) === type)
const pass = road('pass')
const plain = road('plain')
const woods = road('woods')

function pair(tactic) {
  const a = createCompany('us', '商旅', plain, 'player')
  const b = createCompany('foe', '山匪', plain, 'raider')
  a.kit = 1
  a.tactic = tactic
  return [a, b]
}

test('列阵以防守战力翻盘，预判不扣器械，实战伤敌、双方成长、不收现钱', () => {
  const [a, b] = pair('line')
  const before = structuredClone([a, b])
  assert.equal(previewBattle(a, b, 'adaptive').stance, 'attack')
  assert.deepEqual(previewBattle(a, b, 'adaptive', plain), {
    outcome: 'win', stance: 'guard', strength: 8, enemy: 8,
    injury: 0, loot: 0, tactic: 'line', bonus: 1,
  })
  assert.deepEqual([a, b], before)
  const result = battle(a, b, 'adaptive', plain)
  assert.equal(result.winner, a.id)
  assert.equal(result.tactic, 'line')
  assert.match(result.report, /列阵.*余 0 次/)
  assert.equal(a.kit, 0)
  assert.deepEqual([a.cash, b.cash], [before[0].cash, before[1].cash])
  assert.equal(stats(a).wounded, 0)
  assert.equal(stats(b).wounded, 1)
  assert.ok([...a.units, ...b.units].every((u) => u.xp === 1))
  assert.equal(previewBattle(a, before[1], 'guard', plain).outcome, 'loss')
})

test('窄道列阵能弥补两点差距，林泽只有老卫士能弥补一点', () => {
  const [a, b] = pair('line')
  b.units[0].xp = 3
  assert.equal(previewBattle(a, b, 'guard', pass).strength, 9)
  assert.equal(previewBattle(a, b, 'guard', plain).outcome, 'loss')
  assert.equal(previewBattle(a, b, 'avoid', pass).tactic, undefined)
  a.units[1].xp = 9
  assert.equal(previewBattle(a, b, 'guard', woods).outcome, 'loss')
  a.units[1].xp = b.units[0].xp = 10
  const plan = previewBattle(a, b, 'guard', woods)
  assert.equal(plan.tactic, 'line')
  assert.equal(plan.bonus, 1)
  assert.equal(plan.strength, plan.enemy)
  b.units[1].xp = 25
  const lost = battle(a, b, 'guard', pass)
  assert.equal(lost.winner, b.id)
  assert.equal(a.kit, 1)
})

test('掩护撤离替代冒险强攻，双方无钱货、经验或伤情变化', () => {
  const [a, b] = pair('screen')
  a.kit = 2
  a.cargo.tools = 2
  const before = structuredClone([a, b])
  assert.deepEqual(previewBattle(a, b, 'adaptive', plain), {
    outcome: 'escape', stance: 'avoid', strength: 7, enemy: 8,
    injury: 0, loot: 0, tactic: 'screen', bonus: 2,
  })
  assert.deepEqual([a, b], before)
  const result = battle(a, b, 'adaptive', plain)
  assert.equal(result.winner, null)
  assert.equal(result.tactic, 'screen')
  assert.match(result.report, /掩护撤离.*余 1 次/)
  before[0].kit--
  assert.deepEqual([a, b], before)
})

test('脱离用基础战力差，窄道零、平野二、林泽四，斥候十战多一点', () => {
  const [a, b] = pair('screen')
  assert.equal(previewBattle(a, b, 'guard', pass).outcome, 'loss')
  assert.ok(recruit(a, 'porter'))
  assert.equal(previewBattle(a, b, 'avoid', pass).tactic, 'screen')
  b.units[0].xp = 10
  assert.equal(previewBattle(a, b, 'avoid', plain).outcome, 'escape')
  b.units[0].xp = 25
  assert.equal(previewBattle(a, b, 'adaptive', plain).outcome, 'loss')
  b.units[1].xp = 3
  assert.equal(previewBattle(a, b, 'guard', woods).tactic, 'screen')
  a.units[2].xp = 9
  b.units[1].xp = 25
  assert.equal(previewBattle(a, b, 'guard', woods).outcome, 'loss')
  a.units[2].xp = 10
  b.units[2].xp = 3
  assert.equal(previewBattle(a, b, 'guard', woods).bonus, 5)
})

test('明确强攻、可无伤胜、已能避开、无人可战均保留器械', () => {
  for (const tactic of ['line', 'screen']) {
    for (const stance of ['attack', 'guard', 'adaptive', 'avoid']) {
      const [a, b] = pair(tactic)
      if (stance === 'guard') recruit(a, 'guard')
      if (stance === 'adaptive' || stance === 'avoid') {
        recruit(a, 'scout')
        b.units[0].xp = 10
      }
      const basic = previewBattle(a, b, stance)
      assert.deepEqual(previewBattle(a, b, stance, plain), basic)
      assert.equal(battle(a, b, stance, plain).tactic, undefined)
      assert.equal(a.kit, 1)
    }
    const [a, b] = pair(tactic)
    for (const u of a.units) u.wounded = 1
    assert.equal(previewBattle(a, b, 'guard', plain).outcome, 'unavailable')
    assert.equal(battle(a, b, 'guard', plain).winner, null)
    assert.equal(a.kit, 1)
  }
})

test('伤员、欠薪未上阵者和独自留下的专职兵均不能发动', () => {
  for (const tactical of ['line', 'screen']) {
    const [a, b] = pair(tactical)
    const index = tactical === 'line' ? 1 : 2
    const ground = tactical === 'line' ? pass : woods
    b.units[0].wounded = 1
    a.units[index].wounded = 1
    a.morale = 0
    a.lastPaid = 3
    recruit(a, a.units[index].role)
    a.units.at(-1).xp = 25
    assert.equal(stats(a).ready, 2)
    assert.equal(previewBattle(a, b, 'guard', ground).tactic, undefined)
    a.morale = 3
    for (const u of a.units) u.wounded = 1
    a.units[index].wounded = 0
    assert.equal(stats(a).ready, 1)
    assert.equal(previewBattle(a, b, 'guard', ground).tactic, undefined)
  }
})

test('无器械、无地形、无战术时保留旧接口', () => {
  const [a, b] = pair('line')
  const ordinary = previewBattle(a, b)
  for (const pos of [null, undefined, 'gray', 'invalid']) {
    assert.deepEqual(previewBattle(a, b, 'guard', pos), ordinary)
  }
  for (const kit of [0, -1, 1.5, NaN, '1', undefined]) {
    a.kit = kit
    assert.deepEqual(previewBattle(a, b, 'guard', plain), ordinary)
  }
  a.kit = 1
  a.tactic = 'none'
  assert.deepEqual(previewBattle(a, b, 'guard', plain), ordinary)
})
