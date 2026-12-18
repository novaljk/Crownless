import test from 'node:test'
import assert from 'node:assert/strict'
import { containment } from '../src/contain.js'
import { wildPoint } from '../src/map.js'

const scout = (xp = 0) => ({ role: 'scout', xp })
const guard = (xp = 0) => ({ role: 'guard', xp })
const pass = 'gray-fort-2'
const plain = 'gray-wheat-1'
const woods = 'iron-pine-1'

test('同档两卫来援，窄道卫士可全拦，林泽平野适合斥候', () => {
  for (const xp of [0, 3, 10, 25]) {
    const pair = [guard(xp), guard(xp)]
    const narrow = containment(guard(xp), pair, pass)
    assert.equal(narrow.score, narrow.opposition)
    assert.equal(narrow.blocked, 2)
    assert.equal(containment(scout(xp), pair, pass).blocked, 0)
    for (const pos of [plain, woods, wildPoint(540, 175), wildPoint(50, 20)]) {
      assert.equal(containment(scout(xp), pair, pos).blocked, 2)
      assert.equal(containment(guard(xp), pair, pos).blocked, 1)
    }
  }
})

test('从后排依序比较，一人不额外加价，老练度可弥补地形', () => {
  const pair = [guard(), guard()]
  const veteran = containment(scout(3), pair, pass)
  assert.deepEqual(veteran.thresholds, [3, 5])
  assert.equal(veteran.blocked, 1)
  assert.equal(containment(scout(25), pair, pass).blocked, 2)
  assert.equal(containment(scout(3), [guard()], pass).blocked, 1)
  const toughRear = containment(guard(), [guard(), guard(25)], plain)
  assert.deepEqual(toughRear.thresholds, [5, 4])
  assert.equal(toughRear.opposition, 5)
  assert.equal(toughRear.blocked, 0)
})

test('平林前排斥候凭实战带路，操练只计老练，独行没有带路加成', () => {
  for (const pos of [plain, woods]) {
    const escort = [scout(3), guard()]
    const before = structuredClone(escort)
    const result = containment(scout(3), escort, pos)
    assert.equal(result.score, 6)
    assert.deepEqual(result.thresholds, [2, 7])
    assert.equal(result.blocked, 1)
    assert.match(result.reason, /老练1.*地形3.*地形1.*带路1/)
    assert.deepEqual(escort, before)
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
    escort[0] = { ...scout(2), training: 1 }
    assert.equal(containment(scout(3), escort, pos).blocked, 2)
    assert.doesNotMatch(containment(scout(), [scout(3)], pos).reason, /带路/)
    assert.doesNotMatch(containment(scout(), [guard(), scout(3)], pos).reason, /带路/)
  }
  assert.doesNotMatch(containment(guard(), [scout(3), guard()], pass).reason, /带路/)
})

test('空援队、伤员、错误岗位与城内均不凭空牵制', () => {
  assert.equal(containment(guard(), [], pass).blocked, 0)
  assert.equal(containment({ ...guard(), wounded: 2 }, [guard()], pass).blocked, 0)
  assert.equal(containment({ role: 'leader', xp: 25 }, [guard()], pass).blocked, 0)
  assert.equal(containment(guard(), [guard()], 'gray').blocked, 0)
})
