import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { raidTarget } from '../src/raids.js'

function road() {
  const r = createCompany('r', '劫匪', 'gray-fort-2', 'raider')
  const p = createCompany('p', '战团', 'gray-fort-3', 'player')
  const m = createCompany('m', '商人', 'gray-fort-1', 'merchant')
  return { r, p, m }
}

test('the gap from fort road 2 to 3 is profitable after cooldown expires', () => {
  const { r, p } = road()
  const w = { actors: [p, r] }
  p.cooldown = 1
  assert.equal(raidTarget(w, r), null)
  p.cooldown--
  const before = structuredClone(w)
  const choice = raidTarget(w, r)
  assert.equal(choice.id, p.id)
  assert.equal(choice.pos, p.pos)
  assert.match(choice.reason, /8 G/)
  assert.deepEqual(w, before)
  p.stance = 'attack'
  p.goal = 'fort'
  p.mode = 'hunt'
  p.job = { id: r.id }
  assert.deepEqual(raidTarget(w, r), choice)
  recruit(p, 'porter')
  assert.equal(raidTarget(w, r), null)
})

test('cash at risk is capped, distance matters and a weak merchant is preferred', () => {
  const { r, p, m } = road()
  const w = { actors: [r, p, m] }
  p.cash = 1000
  m.cash = 8
  assert.equal(raidTarget(w, r).id, m.id)
  m.pos = 'gray-iron-1'
  assert.equal(raidTarget(w, r).id, p.id)
  p.cash = 3
  assert.equal(raidTarget(w, r).id, m.id)
  m.cash = 0
  assert.equal(raidTarget(w, r).id, p.id)
  p.cash = 2
  assert.equal(raidTarget(w, r), null)
})

test('visible active escorts deter pursuit without protection at a distance', () => {
  const { r, p, m } = road()
  recruit(p, 'guard')
  p.pos = m.pos
  const w = { actors: [r, p, m] }
  assert.equal(raidTarget(w, r), null)
  p.cooldown = 1
  assert.equal(raidTarget(w, r).id, m.id)
  p.cooldown = 0
  p.pos = 'gray'
  assert.equal(raidTarget(w, r).id, m.id)
  const guard = createCompany('watch', '巡卫', m.pos, 'guard')
  w.actors.push(guard)
  assert.equal(raidTarget(w, r), null)
  guard.units.forEach((u) => (u.wounded = 1))
  assert.equal(raidTarget(w, r).id, m.id)
})

test('only actual field targets within current scout range are considered', () => {
  const { r, m } = road()
  const w = { actors: [r, m] }
  m.pos = 'gray'
  assert.equal(raidTarget(w, r), null)
  m.pos = 'gray-iron-2'
  assert.equal(raidTarget(w, r).id, m.id)
  r.units.find((u) => u.role === 'scout').wounded = 1
  assert.equal(raidTarget(w, r), null)
  m.pos = 'gray-iron-1'
  assert.equal(raidTarget(w, r).id, m.id)
  m.units.forEach((u) => (u.wounded = 1))
  assert.equal(raidTarget(w, r), null)
})

test('unavailable attackers stand down and equal choices ignore actor order', () => {
  const { r, m } = road()
  const second = createCompany('b', '同行', 'gray-fort-3', 'merchant')
  const w = { actors: [r, m, second] }
  assert.equal(raidTarget(w, r).id, second.id)
  w.actors.reverse()
  assert.equal(raidTarget(w, r).id, second.id)
  r.cooldown = 1
  assert.equal(raidTarget(w, r), null)
  r.cooldown = 0
  r.recovering = true
  assert.equal(raidTarget(w, r), null)
  r.recovering = false
  r.units.forEach((u) => (u.wounded = 1))
  assert.equal(raidTarget(w, r), null)
})
