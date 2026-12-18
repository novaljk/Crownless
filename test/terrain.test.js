import test from 'node:test'
import assert from 'node:assert/strict'
import { points, route, towns } from '../src/map.js'
import { terrainAt, terrainNames, fieldPoint } from '../src/terrain.js'
import { forecastPoint } from '../src/routing.js'
import { lookout, planLeg } from '../src/march.js'
import { createCompany, previewBattle, recruit } from '../src/company.js'

const pass = 'gray-iron-1'
const plain = 'gray-wheat-1'
const woods = 'gray-reed-1'

function junction() {
  const a = createCompany('us', '战团', 'gray', 'player')
  const b = createCompany('r', '山寇', 'gray', 'raider')
  Object.assign(a, { kit: 3, tactic: 'line', stance: 'guard', routing: 'cautious', lossOnly: true })
  return { w: { actors: [a, b] }, a, b }
}

test('all road points have a terrain and towns have none', () => {
  assert.deepEqual(terrainNames, { pass: '窄道', plain: '平野', woods: '林泽' })
  const expected = {
    pass: ['gray-iron-1', 'gray-iron-2', 'gray-fort-1', 'gray-fort-2', 'gray-fort-3'],
    plain: ['gray-wheat-1', 'elm-wheat-1'],
    woods: ['gray-reed-1', 'iron-pine-1', 'pine-bell-1', 'pine-bell-2', 'wheat-reed-1', 'wheat-reed-2'],
  }
  for (const [type, positions] of Object.entries(expected)) {
    for (const id of positions) assert.equal(terrainAt(id), type)
  }
  for (const pos of Object.keys(points)) assert.equal(terrainAt(pos) === null, !!towns[pos])
  assert.equal(terrainAt('gray-fort-4'), null)
  assert.equal(fieldPoint('gray', 'elm'), null)
  assert.equal(fieldPoint('gray', pass), pass)
  assert.equal(fieldPoint(pass, 'gray-iron-2'), pass)
})

test('one visible enemy in a town threatens only the roads where the line can fail', () => {
  const { w, a, b } = junction()
  const before = structuredClone(w)
  const sight = lookout(w, a)
  assert.deepEqual(sight.hazards, [woods])
  assert.deepEqual(sight.lossHazards, [woods])
  assert.equal(planLeg(a, 'iron', sight.hazards).action, 'direct')
  assert.equal(planLeg(a, 'reed', sight.hazards).action, 'wait')
  assert.equal(previewBattle(a, b, a.stance, pass).strength, 9)
  assert.equal(previewBattle(a, b, a.stance, plain).strength, 8)
  assert.equal(previewBattle(a, b, a.stance, woods).outcome, 'loss')
  assert.deepEqual(w, before)
  a.lossOnly = false
  assert.equal(lookout(w, a).hazards.length, 4)
  assert.deepEqual(lookout(w, a).lossHazards, [woods])
})

test('a screen covers four points of disadvantage in woods, two on plains and none in a pass', () => {
  const { w, a, b } = junction()
  a.stance = 'adaptive'
  a.tactic = 'screen'
  recruit(b, 'guard')
  assert.equal(previewBattle(a, b, a.stance, woods).outcome, 'escape')
  assert.equal(previewBattle(a, b, a.stance, plain).outcome, 'loss')
  assert.deepEqual(new Set(lookout(w, a).lossHazards), new Set([pass, 'gray-fort-1', plain]))
  a.units.find((u) => u.role === 'scout').xp = 10
  b.units[0].xp = 3
  assert.equal(previewBattle(a, b, a.stance, plain).bonus, 3)
  assert.deepEqual(new Set(lookout(w, a).lossHazards), new Set([pass, 'gray-fort-1']))
})

test('wounds, depleted equipment and overlapping threats never clear a real danger', () => {
  const { w, a, b } = junction()
  const other = createCompany('s', '散兵', plain, 'raider')
  recruit(other, 'guard')
  w.actors.push(other)
  assert.deepEqual(new Set(lookout(w, a).lossHazards), new Set([woods, plain]))
  other.cooldown = 1
  assert.deepEqual(lookout(w, a, false).lossHazards, [woods])
  assert.ok(lookout(w, a).lossHazards.includes(plain))
  w.actors.pop()
  a.kit = 0
  a.stance = 'adaptive'
  const sight = lookout(w, a)
  assert.equal(sight.hazards.length, 4)
  assert.deepEqual(sight.lossHazards, [])
  assert.equal(previewBattle(a, b, a.stance, plain).injury, 2)
  a.kit = 3
  a.units.find((u) => u.role === 'guard').wounded = 1
  assert.equal(lookout(w, a).lossHazards.length, 4)
})

test('the forecast uses the displayed leg and catches a crossing at the city gate', () => {
  const { a, b } = junction()
  assert.equal(forecastPoint(a, b, route(a.pos, 'iron')), pass)
  assert.equal(forecastPoint(a, b, route(a.pos, 'wheat')), plain)
  assert.equal(forecastPoint(a, b, route(a.pos, 'elm')), null)
  a.pos = woods
  assert.equal(forecastPoint(a, b, route(a.pos, 'gray')), woods)
  b.pos = 'gray-fort-3'
  assert.equal(forecastPoint(a, b, route(a.pos, 'gray')), null)
})
