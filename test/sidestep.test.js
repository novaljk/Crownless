import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { jointPlan } from '../src/joint.js'
import { advance, distance, isWild, points, towns, wildPoint } from '../src/map.js'
import { sidestep } from '../src/sidestep.js'

const one = 'gray-fort-1'
const two = 'gray-fort-2'
const three = 'gray-fort-3'
function meeting(start, first, second, to) {
  const target = createCompany('us', '战团', start, 'player')
  recruit(target, 'guard')
  target.stance = 'guard'
  const lead = createCompany('lead', '前队', first, 'raider')
  const ally = createCompany('ally', '后队', second, 'raider')
  return { target, lead, ally, to }
}

function checkExits(j, options) {
  for (const id of options) {
    const actors = structuredClone([j.target, j.lead, j.ally])
    const pairs = advance(actors, { us: id, lead: j.to, ally: j.to })
    assert.equal(distance[j.target.pos][id], 1)
    assert.equal(actors[0].pos, id)
    assert.deepEqual(pairs, [['lead', 'ally']])
  }
}

test('窄道对穿按我方落点接战，不把两匪的起点当成退路', () => {
  const j = meeting(two, three, three, two)
  const before = structuredClone(j)
  const result = sidestep(j.target, j, 'fort')
  assert.equal(result.direct, three)
  assert.equal(result.field, three)
  assert.deepEqual(result.plan, jointPlan(j.target, j.lead, j.ally, three).plan)
  assert.deepEqual(result.options, [one])
  checkExits(j, result.options)
  assert.deepEqual(j, before)
})

test('两匪出镇时迎面入镇仍会在野外交锋，双方留镇不交锋', () => {
  const j = meeting(one, 'gray', 'gray', one)
  const result = sidestep(j.target, j, 'gray')
  assert.equal(result.direct, 'gray')
  assert.equal(result.field, one)
  assert.deepEqual(result.options, [two])
  const town = meeting('gray', 'gray', 'gray', 'gray')
  assert.equal(sidestep(town.target, town, null), null)
})

test('只擦到一支、两匪赶不齐、原令已绕开或合击另有目标时不建议侧撤', () => {
  const j = meeting(one, 'gray', one, one)
  assert.equal(sidestep(j.target, j, 'gray'), null)
  assert.equal(sidestep(j.target, j, two), null)
  assert.equal(sidestep(j.target, null, null), null)
  assert.equal(sidestep({ ...j.target, id: 'watch' }, j, null), null)
  j.ally.pos = three
  assert.equal(sidestep(j.target, j, null), null)
})

test('按原令出镇会合，列出全部可走的支路，城镇优先', () => {
  const j = meeting('gray', one, two, one)
  const { options } = sidestep(j.target, j, 'fort')
  const expected = Object.keys(points).filter((id) => distance.gray[id] === 1 && id !== one)
  assert.deepEqual(new Set(options), new Set(expected))
  assert.ok(towns[options[0]])
  assert.ok(options.every((id) => !isWild(id)))
  assert.equal(sidestep(j.target, j, null), null)
  checkExits(j, options)
})

test('原地被夹击，两个出口均会交换位置时只提供一步野路', () => {
  const j = meeting(two, one, three, two)
  const { direct, options } = sidestep(j.target, j, null)
  assert.equal(direct, two)
  assert.equal(options.length, 1)
  assert.ok(isWild(options[0]))
  checkExits(j, options)
})

test('野地靠近但不重合也可能交锋，地图边缘的退路不可越界', () => {
  const j = meeting(wildPoint(10, 10), wildPoint(64, 12), wildPoint(63, 13), wildPoint(10, 10))
  const result = sidestep(j.target, j, wildPoint(60, 10))
  assert.equal(result.direct, wildPoint(60, 10))
  assert.equal(result.field, result.direct)
  assert.equal(result.options.length, 1)
  assert.ok(isWild(result.options[0]))
  checkExits(j, result.options)
  assert.deepEqual(sidestep(j.target, structuredClone(j), result.direct), result)
})

test('旷野可走聚落也保留一个退路，带路反制开关传给主战试算', () => {
  const here = wildPoint(450, 330)
  const j = meeting(here, wildPoint(490, 332), wildPoint(492, 334), here)
  j.target.response = 'split'
  j.ally.units[2].xp = 3
  j.ally.lastCut = { terrain: 'plain', id: 'us' }
  const result = sidestep(j.target, j, null, false)
  assert.equal(result.options[0], 'gray')
  assert.equal(result.options.filter(isWild).length, 1)
  assert.ok(isWild(result.options.at(-1)))
  assert.deepEqual(result.plan, jointPlan(j.target, j.lead, j.ally, here, false).plan)
  assert.notDeepEqual(result.plan, sidestep(j.target, j, null).plan)
  checkExits(j, result.options)
})
