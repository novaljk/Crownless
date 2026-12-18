import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick } from '../src/world.js'
import { lookout } from '../src/march.js'
import { recruit } from '../src/company.js'

function setup() {
  const w = createWorld()
  const [a, , , , lead, ally] = w.actors
  w.actors = [a, lead, ally]
  recruit(a, 'guard')
  a.mode = 'watch'
  a.pos = 'gray-iron-2'
  a.job = { to: a.pos }
  lead.pos = ally.pos = 'iron'
  Object.assign(ally, { cash: 15, recovering: true, jobTown: 'iron' })
  return { w, a, lead, ally }
}

test('两匪同镇，筹足五日薪的副队下刻复出，合击预判与实际交锋一致', () => {
  const { w, a, lead, ally } = setup()
  const before = structuredClone(w)
  const view = lookout(w, a)
  assert.deepEqual(view.enemies.map((b) => b.id), [lead.id, ally.id])
  assert.equal(view.joint.to, a.pos)
  assert.equal(view.joint.ally.jobTown, null)
  assert.ok(view.lossHazards.includes(a.pos))
  assert.deepEqual(w, before)
  tick(w)
  assert.equal(ally.recovering, false)
  assert.equal(w.battles[0].support.id, ally.id)
  assert.equal(w.battles[0].pos, view.joint.to)
  assert.deepEqual(w.battles[0].plan, view.joint.plan)
})

test('只投影一次冷却，刻内不提前复出，也不消耗观察者或对手冷却', () => {
  const { w, a, ally } = setup()
  assert.equal(lookout(w, a, false).joint, undefined)
  a.cooldown = ally.cooldown = 1
  assert.equal(lookout(w, a, false).enemies.length, 0)
  assert.equal(lookout(w, a).joint.ally.cooldown, 0)
  assert.equal(ally.cooldown, 1)
  assert.equal(a.cooldown, 1)
  ally.cooldown = 2
  assert.equal(lookout(w, a).joint, undefined)
  tick(w)
  assert.equal(ally.recovering, false)
  assert.equal(ally.cooldown, 1)
  assert.equal(lookout(w, a, false).enemies.some((b) => b.id === ally.id), false)
})

test('差一金、后备未归或尚在野外不预支复出，玩家筹饷规则保持独立', () => {
  const { w, a, lead, ally } = setup()
  for (const change of [
    { cash: 14 },
    { reserves: [{ ...ally.units[0] }] },
    { pos: a.pos },
  ]) {
    const copy = { ...w, actors: [a, { ...ally, ...change }] }
    assert.equal(lookout(copy, a).enemies.length, 0)
  }
  lead.pos = a.pos
  a.pos = 'iron'
  assert.equal(lookout(w, a).joint.to, lead.pos)
  a.recovering = true
  assert.equal(lookout(w, a).joint, undefined)
  assert.equal(a.recovering, true)
})
