import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, tick, command } from '../src/world.js'
import { reportDefeat } from '../src/bounty.js'
import { bountyPanel, bountyLabel } from '../src/bounty-view.js'
import { bestBounty } from '../src/quarry.js'
import { recentAccounts } from '../src/accounts.js'
const button = (label) => label

test('weekly combat income splits sales from prizes and ages out without inventing old income', () => {
  const w = createWorld()
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'patrol' })
  while (w.tick < 16) tick(w)
  const report = recentAccounts(w)
  assert.deepEqual(report.combat, { captured: 16, lost: 8, spoils: 17, rewards: 18, medicine: 0 })
  assert.equal(report.cash, 16 - 8 + 17 + 18 - report.paid)
  const old = structuredClone(w)
  delete old.accounts[0].captured
  assert.equal(recentAccounts(old).combat, undefined)
  while (w.tick < 32) {
    tick(w)
    tick(old)
  }
  assert.deepEqual(recentAccounts(old), recentAccounts(w))
  assert.equal(recentAccounts(w).combat.captured, 8)
  while (w.tick < 44) tick(w)
  assert.equal(recentAccounts(w).combat.rewards, 0)
  assert.equal(recentAccounts(w).combat.spoils, 0)
})
test('patrol can contest an award, lose the race to a guard and reload mid-chase', () => {
  const w = createWorld(),
    a = w.actors[0]
  command(w, { type: 'stance', value: 'adaptive' })
  for (let i = 0; i < 3; i++) tick(w)
  const before = structuredClone(w)
  assert.match(bountyPanel(w, a, button), /最快 3 刻接战 · 扣路薪约余 15 G/)
  assert.deepEqual(w, before)
  assert.ok(!command(w, { type: 'bountyFirst', value: 'true' }))
  assert.ok(command(w, { type: 'bountyFirst', value: true }))
  assert.equal(a.mode, 'rest')
  command(w, { type: 'patrol' })
  tick(w)
  assert.deepEqual(a.quarry, { id: 'outlaws', issuedAt: 3 })
  const copy = JSON.parse(JSON.stringify(w))
  tick(w)
  tick(w)
  tick(copy)
  tick(copy)
  assert.deepEqual(JSON.parse(JSON.stringify(w)), copy)
  assert.equal(w.actors[4].sortingAt, 6)
  assert.equal(w.totals.rewards, 18)
  assert.equal(w.totals.playerRewards, 0)
  assert.match(w.log.find((l) => l.text.includes('领赏')).text, /北境巡卫/)
  assert.deepEqual(w.bounties, {})
  assert.ok(!a.quarry)
})
test('patrol can leave a nearer loaded enemy for a paid pursuit even during recovery between fights', () => {
  const w = createWorld(),
    [a, m, , , r, b] = w.actors
  w.actors = [a, r, b]
  r.mode = b.mode = 'rest'
  r.pos = 'gray-wheat-1'
  r.cargo.grain = 1
  r.sorting = 2
  b.pos = 'pine-bell-1'
  a.stance = 'adaptive'
  reportDefeat(w, m, b, b.pos)
  command(w, { type: 'patrol' })
  const regular = structuredClone(w)
  tick(regular)
  assert.equal(regular.actors[0].goal, r.pos)
  a.cooldown = 3
  command(w, { type: 'bountyFirst', value: true })
  assert.equal(bestBounty(w, a).id, b.id)
  tick(w)
  assert.equal(a.goal, b.pos)
  assert.equal(a.quarry.id, b.id)
  command(w, { type: 'bountyFirst', value: false })
  assert.ok(!a.quarry)
  command(w, { type: 'bountyFirst', value: true })
  tick(w)
  assert.equal(a.quarry.id, b.id)
  command(w, { type: 'rest' })
  assert.ok(!a.quarry)
  assert.equal(a.bountyFirst, true)
})
test('old funded orders get one deadline and never draw money a second time', () => {
  const w = createWorld()
  w.actors = [w.actors[0]]
  w.bounties.wolves = { amount: 12, source: 'gray' }
  w.totals.rewards = 36
  for (const k of Object.keys(w.totals)) if (k.startsWith('bounty')) delete w.totals[k]
  const reference = structuredClone(w)
  reference.bounties = {}
  for (let i = 0; i < 29; i++) {
    tick(w)
    tick(reference)
  }
  assert.equal(w.bounties.wolves.through, 29)
  assert.equal(w.markets.gray.cash, reference.markets.gray.cash)
  assert.equal(w.totals.bountyFunded, 48)
  tick(w)
  tick(reference)
  assert.equal(w.markets.gray.cash, reference.markets.gray.cash + 12)
  assert.equal(w.totals.bountyExpired, 12)
  assert.equal(w.totals.bountyReturned, 12)
  assert.equal(w.totals.rewards, 36)
})
test('the owner can take an award only if a second party lost to the same band', () => {
  const w = createWorld(),
    [a, m, , , b] = w.actors
  w.actors = [a, b]
  b.mode = 'rest'
  a.pos = b.pos
  tick(w)
  assert.equal(bountyLabel(w, a, b), '仅追缴')
  assert.match(bountyPanel(w, a, button), /本团是唯一受害队/)
  reportDefeat(w, a, b, b.pos)
  assert.equal(w.totals.bountyShared, 0)
  reportDefeat(w, m, b, b.pos)
  assert.equal(w.totals.bountyShared, 1)
  assert.equal(bountyLabel(w, a, b), '赏 18 G')
  a.cooldown = b.cooldown = 0
  for (const u of a.units) u.wounded = 0
  command(w, { type: 'stance', value: 'attack' })
  tick(w)
  assert.equal(w.totals.playerRewards, 18)
  assert.equal(w.totals.bountyFunded, 18)
  assert.equal(w.totals.bountyReturned, 0)
  assert.deepEqual(w.bounties, {})
})
