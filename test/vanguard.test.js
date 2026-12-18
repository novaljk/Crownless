import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit, stats } from '../src/company.js'
import { flankForce } from '../src/flank.js'
import { vanguard } from '../src/vanguard.js'

const pass = 'gray-fort-1'
const woods = 'iron-pine-1'
const plain = 'gray-wheat-1'

function pair() {
  return [createCompany('us', '战团', pass, 'player'), createCompany('wolves', '山寇', pass, 'raider')]
}

test('齐进与旧档不触发先锋，城内不虚构对决', () => {
  const [a, b] = pair()
  assert.equal(vanguard(a, b, pass), null)
  a.formation = 'line'
  assert.equal(vanguard(a, b, pass), null)
  a.formation = 'shield'
  assert.match(vanguard(a, b, 'gray').disabled, /野外/)
})

test('同一开局双方按地形挑人，合适的阵形恰好把守势推到平手，选错先锋会受伤', () => {
  const [a, b] = pair()
  for (const [pos, formation, terrain, left, right, rival, result] of [
    [pass, 'shield', 'pass', 5, 4, 0, 'win'],
    [pass, 'skirmish', 'pass', 2, 4, 0, 'loss'],
    [woods, 'shield', 'woods', 3, 5, 2, 'loss'],
    [woods, 'skirmish', 'woods', 6, 5, 2, 'win'],
    [plain, 'shield', 'plain', 3, 3, 2, 'tie'],
    [plain, 'skirmish', 'plain', 4, 3, 2, 'win'],
  ]) {
    a.formation = formation
    const before = structuredClone([a, b])
    const v = vanguard(a, b, pos)
    assert.equal(v.formation, formation)
    assert.equal(v.lead, formation === 'shield' ? 1 : 2)
    assert.deepEqual(
      [v.terrain, v.left, v.right, v.rival, v.result],
      [terrain, left, right, rival, result],
    )
    assert.equal(v.injury, Number(result === 'loss'))
    assert.equal(v.bonus, Number(result === 'win'))
    if (v.bonus) assert.equal(stats(a).power + v.bonus, stats(b).power)
    assert.deepEqual([a, b], before)
  }
})

test('同一斥候成长后窄道由退阵变为受阻再到相持，对手升级也能翻盘', () => {
  const [a, b] = pair()
  a.formation = 'skirmish'
  for (const [xp, bonus, injury] of [
    [2, 0, 1],
    [3, -1, 0],
    [10, 0, 0],
    [25, 1, 0],
  ]) {
    a.units[2].xp = xp
    const v = vanguard(a, b, pass)
    assert.deepEqual([v.bonus, v.injury], [bonus, injury])
  }
  b.units[1].xp = 10
  const v = vanguard(a, b, pass)
  assert.deepEqual([v.rival, v.result, v.bonus, v.injury], [1, 'loss', -1, 0])
})

test('按传入编制定位，老兵同分按实战择优，伤员、欠饷停战者和封路者不入选', () => {
  const [a, b] = pair()
  a.formation = 'shield'
  assert.match(vanguard(flankForce(a), b, pass).disabled, /卫士/)
  recruit(a, 'guard')
  a.units[1].training = 3
  a.units[3].xp = 4
  assert.equal(vanguard(a, b, pass).lead, 3)
  const front = flankForce(a)
  assert.equal(vanguard(front, b, pass).lead, 2)
  a.units[1].wounded = 1
  b.units[0].wounded = 1
  const v = vanguard(a, b, pass)
  assert.deepEqual([v.lead, v.rival], [3, 1])
  a.morale = 0
  a.lastPaid = 3
  assert.match(vanguard(a, b, pass).disabled, /卫士/)
  a.units[0].wounded = 1
  assert.match(vanguard(a, b, pass).disabled, /两人/)
  a.units[0].wounded = 0
  a.units[1].wounded = 0
  b.units[1].wounded = 1
  assert.match(vanguard(a, b, pass).disabled, /两人/)
})
