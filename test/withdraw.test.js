import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { advance } from '../src/map.js'
import { withdrawal } from '../src/withdraw.js'

function setup() {
  const a = createCompany('us', '战团', 'gray', 'player')
  const r = createCompany('band', '散兵', 'gray-fort-1', 'raider')
  recruit(a, 'guard')
  r.mode = 'raid'
  return { w: { tick: 12, actors: [a, r] }, a, r }
}

test('an exposed ambush or head-on step falls back one edge without reading player orders', () => {
  const { w, a, r } = setup()
  const result = { to: 'gray-fort-2', threats: ['us'] }
  const before = structuredClone(w)
  for (const goal of [null, r.pos, 'gray', 'wheat']) {
    assert.deepEqual(withdrawal(w, r, goal), result)
  }
  assert.deepEqual(w, before)
  a.mode = 'hunt'
  a.goal = r.pos
  a.stance = 'attack'
  a.job = { id: r.id }
  w.actors.reverse()
  assert.deepEqual(withdrawal(w, r, 'gray'), result)
  assert.equal(withdrawal(w, r, 'fort'), null)
  assert.deepEqual(advance(w.actors, { us: r.pos, band: result.to }), [])
  assert.equal(a.pos, 'gray-fort-1')
  assert.equal(r.pos, 'gray-fort-2')
})

test('two occupied exits pin the ambush, but a cold patrol cannot block the fallback', () => {
  const { w, r } = setup()
  const other = createCompany('watch', '巡卫', 'gray-fort-2', 'guard')
  w.actors.push(other)
  assert.equal(withdrawal(w, r, 'gray'), null)
  other.cooldown = 1
  assert.deepEqual(withdrawal(w, r, 'gray'), { to: other.pos, threats: ['us'] })
  other.cooldown = 0
  assert.deepEqual(withdrawal(w, r, 'gray', new Set(['watch'])), {
    to: other.pos,
    threats: ['us'],
  })
})

test('a blocked sortie stays in town; a stationary or unopposed sortie needs no withdrawal', () => {
  const { w, a, r } = setup()
  r.pos = 'gray'
  a.pos = 'gray-wheat-1'
  assert.equal(withdrawal(w, r, r.pos), null)
  assert.equal(withdrawal(w, r, 'iron'), null)
  assert.deepEqual(withdrawal(w, r, 'wheat'), { to: 'gray', threats: ['us'] })
})

test('withdrawal has its own two-tick limit even across a save', () => {
  const { w, r } = setup()
  assert.ok(withdrawal(w, r, 'gray'))
  r.withdrawUntil = w.tick + 2
  const save = JSON.parse(JSON.stringify(w))
  for (const tick of [12, 13, 14]) {
    save.tick = tick
    assert.equal(withdrawal(save, save.actors[1], 'gray'), null)
  }
  save.tick = 15
  assert.ok(withdrawal(save, save.actors[1], 'gray'))
})

test('loaded or unavailable raiders cannot withdraw and unavailable threats are ignored', () => {
  for (const key of ['cooldown', 'breakaway', 'stall', 'sorting', 'recovering']) {
    for (const i of [0, 1]) {
      const { w, r } = setup()
      w.actors[i][key] = 1
      assert.equal(withdrawal(w, r, r.pos), null)
    }
  }
  const { w, r } = setup()
  assert.equal(withdrawal(w, r, 'gray', new Set([r.id])), null)
  r.cargo.coal = 1
  assert.equal(withdrawal(w, r, 'gray'), null)
  r.cargo.coal = 0
  r.mode = 'rest'
  assert.equal(withdrawal(w, r, 'gray'), null)
  r.mode = 'raid'
  r.units.forEach((u) => (u.wounded = 1))
  assert.equal(withdrawal(w, r, 'gray'), null)
})

test('only adjacent fighting strength counts, including a tie but excluding friendly traffic', () => {
  const { w, a, r } = setup()
  a.units.at(-1).wounded = 2
  assert.equal(withdrawal(w, r, r.pos), null)
  a.units[0].xp = 3
  assert.ok(withdrawal(w, r, r.pos))
  a.pos = r.pos
  assert.equal(withdrawal(w, r, r.pos), null)
  a.pos = 'gray-fort-3'
  assert.equal(withdrawal(w, r, r.pos), null)
  a.pos = 'gray'
  a.kind = 'merchant'
  assert.equal(withdrawal(w, r, r.pos), null)
})
