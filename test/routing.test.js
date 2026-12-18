import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { route, towns } from '../src/map.js'
import { chooseRoute, hazardsFor, scoutsSee } from '../src/routing.js'

test('a short detour avoids every flagged point while fast still reports the threat', () => {
  const direct = ['gray-wheat-1', 'wheat']
  const threats = ['gray-wheat-1']
  const hazards = Object.freeze(['gray-wheat-1', 'gray-wheat-1', 'gray-reed-1'])
  assert.deepEqual(chooseRoute('gray', 'wheat', hazards), {
    path: direct,
    direct,
    threats,
    action: 'direct',
    extra: 0,
  })
  for (const policy of ['detour', 'cautious']) {
    assert.deepEqual(chooseRoute('gray', 'wheat', hazards, policy), {
      path: ['elm', 'elm-wheat-1', 'wheat'],
      direct,
      threats,
      action: 'detour',
      extra: 1,
    })
  }
  const blocked = [...hazards, 'elm-wheat-1']
  assert.equal(chooseRoute('gray', 'wheat', blocked, 'cautious').action, 'wait')
})

test('two extra steps are allowed, five are not, and only early danger causes a wait', () => {
  const two = chooseRoute('elm', 'reed', ['gray-reed-1'], 'detour')
  assert.equal(two.action, 'detour')
  assert.equal(two.extra, 2)
  const direct = route('gray', 'fort')
  const hazards = ['gray-fort-3', 'gray-fort-2']
  assert.equal(route('gray', 'fort', hazards).length, direct.length + 5)
  assert.equal(chooseRoute('gray', 'fort', hazards, 'detour').action, 'direct')
  assert.deepEqual(chooseRoute('gray', 'fort', hazards, 'cautious'), {
    path: [],
    direct,
    threats: ['gray-fort-2', 'gray-fort-3'],
    action: 'wait',
    extra: 1,
  })
  assert.equal(chooseRoute('gray', 'fort', ['gray-fort-3'], 'cautious').action, 'direct')
  assert.equal(chooseRoute('gray-fort-1', 'fort', hazards, 'cautious').action, 'direct')
})

test('no safe route is never counted as a shortcut, and no trip never waits', () => {
  const goal = 'gray-iron-1'
  assert.deepEqual(chooseRoute('gray', goal, [goal], 'detour').path, [goal])
  assert.equal(chooseRoute('gray', goal, [goal], 'cautious').action, 'wait')
  for (const to of ['gray', 'missing']) {
    assert.deepEqual(chooseRoute('gray', to, [goal], 'cautious'), {
      path: [],
      direct: [],
      threats: [],
      action: 'direct',
      extra: 0,
    })
  }
})

test('a live scout detects an interception, without predicting the enemy order', () => {
  const us = createCompany('us', '我方', 'gray', 'player')
  const enemy = createCompany('r', '敌军', 'gray-fort-2', 'raider')
  const w = { actors: [us, enemy] }
  const before = structuredClone(w)
  const hazards = hazardsFor(w, us)
  assert.deepEqual(new Set(hazards), new Set(['gray-fort-1', 'gray-fort-2', 'gray-fort-3']))
  assert.equal(chooseRoute(us.pos, 'fort', hazards, 'cautious').action, 'wait')
  assert.deepEqual(w, before)
  enemy.goal = 'fort'
  assert.deepEqual(hazardsFor(w, us), hazards)
  us.units.find((u) => u.role === 'scout').wounded = 1
  assert.deepEqual(hazardsFor(w, us), [])
  enemy.pos = 'gray-fort-1'
  assert.ok(hazardsFor(w, us).includes(enemy.pos))
})

test('sight caps at three and public town coordinates do not imply danger inside town', () => {
  const us = createCompany('us', '我方', 'gray', 'player')
  recruit(us, 'scout')
  recruit(us, 'scout')
  const enemy = createCompany('r', '敌军', 'fort', 'raider')
  const w = { actors: [us, enemy] }
  assert.deepEqual(hazardsFor(w, us), [])
  us.pos = 'gray-fort-1'
  assert.deepEqual(hazardsFor(w, us), ['gray-fort-3'])
  enemy.pos = 'gray-fort-3'
  assert.ok(hazardsFor(w, us).every((id) => !towns[id]))
})

test('cooldown, wounds and allegiance filter threats and overlapping ranges merge', () => {
  const us = createCompany('us', '我方', 'gray', 'merchant')
  const guard = createCompany('g', '巡卫', 'gray-reed-1', 'guard')
  const enemy = createCompany('r', '敌军', 'gray-wheat-1', 'raider')
  const second = createCompany('s', '另一队', enemy.pos, 'raider')
  const w = { actors: [us, guard, enemy, second] }
  assert.deepEqual(scoutsSee(w, us), [enemy, second])
  assert.deepEqual(hazardsFor(w, us), ['gray-wheat-1'])
  us.cooldown = 1
  assert.deepEqual(hazardsFor(w, us), [])
  us.cooldown = 0
  enemy.cooldown = 1
  assert.deepEqual(scoutsSee(w, us), [second])
  second.units.forEach((u) => (u.wounded = 2))
  assert.deepEqual(hazardsFor(w, us), [])
  enemy.cooldown = 0
  us.units.forEach((u) => (u.wounded = 1))
  assert.deepEqual(hazardsFor(w, us), [])
})
