import test from 'node:test'
import assert from 'node:assert/strict'
import { battle, createCompany, fightingLine, previewBattle, recruit, stats } from '../src/company.js'
import { beginFight, endFight } from '../src/combat-log.js'
import { breakThrough, reinforce, rememberCut, settleSupport } from '../src/reinforcement.js'

const pass = 'gray-fort-1'
const woods = 'iron-pine-1'
function setup() {
  return [
    createCompany('us', '战团', pass, 'player'),
    createCompany('wolves', '山寇', pass, 'raider'),
    createCompany('outlaws', '断索帮', pass, 'raider'),
  ]
}

test('援兵优先两名卫士，原队下标、队员引用和战前状态不变', () => {
  const [a, lead, ally] = setup()
  recruit(a, 'guard')
  recruit(ally, 'guard')
  ally.units[0].wounded = 2
  const before = structuredClone([a, lead, ally])
  const force = reinforce(lead, ally)
  assert.equal(force.id, lead.id)
  assert.equal(force.supportId, ally.id)
  assert.equal(force.supportStart, 3)
  assert.deepEqual(force.supportIndices, [1, 3])
  lead.units.forEach((u, i) => assert.equal(force.units[i], u))
  assert.equal(force.units[3], ally.units[1])
  assert.equal(force.units[4], ally.units[3])
  assert.equal(stats(force).power, 14)
  assert.equal(previewBattle(a, lead, 'guard', pass).outcome, 'win')
  assert.equal(previewBattle(a, force, 'guard', pass).outcome, 'loss')
  assert.deepEqual([a, lead, ally], before)
  assert.equal(reinforce(force, ally), null)
})

test('不能自援、跨阵营、借脱离者或留下无人值守的队伍', () => {
  const [a, lead, ally] = setup()
  assert.equal(reinforce(lead, lead), null)
  assert.equal(reinforce(lead, a), null)
  assert.equal(reinforce(a, ally), null)
  ally.breakaway = 1
  assert.equal(reinforce(lead, ally), null)
  ally.breakaway = 0
  ally.units[0].wounded = 1
  assert.deepEqual(reinforce(lead, ally).supportIndices, [1])
  ally.units[1].wounded = 1
  assert.equal(reinforce(lead, ally), null)
  for (const u of lead.units) u.wounded = 2
  assert.equal(reinforce(lead, setup()[2]), null)
  settleSupport(lead, ally, null)
})

test('零士气各核欠薪，主队停战者不因援兵入列而递补，按主队士气折算', () => {
  const [a, lead, ally] = setup()
  for (const band of [lead, ally]) {
    recruit(band, 'guard')
    band.morale = 0
    band.lastPaid = 1
    band.units[0].wounded = 2
  }
  const force = reinforce(lead, ally)
  assert.deepEqual(force.supportIndices, [1])
  assert.deepEqual(fightingLine(force), [lead.units[1], lead.units[2], ally.units[1]])
  assert.equal(stats(force).power, 5)
  battle(a, force, 'guard', pass, 2)
  settleSupport(lead, ally, force)
  assert.deepEqual(
    lead.units.map((u) => u.xp),
    [0, 1, 1, 0],
  )
  assert.deepEqual(
    ally.units.map((u) => u.xp),
    [0, 1, 0, 0],
  )
  assert.equal(lead.morale, 0)
  assert.equal(ally.morale, 0)
})

test('联手获胜只入主队现钱，副队留守者不获经验，结算可安全重试', () => {
  const [a, lead, ally] = setup()
  const force = reinforce(lead, ally)
  assert.equal(battle(a, force, 'attack', pass, 1).winner, lead.id)
  settleSupport(lead, ally, force)
  settleSupport(lead, ally, force)
  assert.deepEqual([a.cash, lead.cash, ally.cash], [82, 44, 36])
  assert.deepEqual(
    ally.units.map((u) => u.xp),
    [1, 1, 0],
  )
  assert.equal(lead.units.length, 3)
  assert.equal(ally.units.length, 3)
})

test('主队只剩斥候时援兵承担战伤，战报以合队索引记录个人成长和识阵', () => {
  const [a, lead, ally] = setup()
  lead.units[0].wounded = lead.units[1].wounded = 1
  lead.cash = 3
  ally.units[0].xp = 2
  a.stance = 'guard'
  a.formation = 'shield'
  const w = { tick: 9, totals: {} }
  const force = reinforce(lead, ally)
  const event = beginFight(w, a, force, pass, false, '遭遇')
  const result = battle(a, force, a.stance, pass, 3)
  settleSupport(lead, ally, force)
  endFight(w, event, a, force, result.report)
  const log = w.battles[0]
  assert.equal(result.winner, a.id)
  assert.equal(log.opening.rival, 3)
  assert.equal(log.them.ranks[3].hurt, 2)
  assert.equal(log.them.ranks[3].gain, 1)
  assert.equal(log.them.ranks[3].promoted, 1)
  assert.equal(ally.units[0].hurtDay, 3)
  assert.equal(ally.units[0].read.formation, 'shield')
  assert.deepEqual([a.cash, lead.cash, ally.cash], [93, 0, 36])
})

test('先锋交锋后主队脱离，只有实际应战的援兵记一次，双方无人夺金', () => {
  const [a, lead, ally] = setup()
  recruit(a, 'scout')
  a.formation = 'shield'
  ally.units[1].xp = 3
  const force = reinforce(lead, ally)
  assert.equal(previewBattle(a, force, 'avoid', pass).outcome, 'escape')
  const result = battle(a, force, 'avoid', pass, 7)
  settleSupport(lead, ally, force)
  assert.equal(result.winner, null)
  assert.deepEqual(
    lead.units.map((u) => u.xp),
    [0, 0, 0],
  )
  assert.deepEqual(
    ally.units.map((u) => u.xp),
    [0, 4, 0],
  )
  assert.equal(ally.units[1].read.day, 7)
  assert.deepEqual([a.cash, lead.cash, ally.cash], [74, 36, 36])
})

test('副队只记最后一次受阻地形和对手，换路同地形有效，旧调用不派引路者', () => {
  const [, lead, ally] = setup()
  ally.units[2].xp = 3
  assert.deepEqual(reinforce(lead, ally, pass).supportIndices, [0, 1])
  assert.ok(rememberCut(ally, pass))
  assert.equal(rememberCut(ally, 'gray'), false)
  const saved = JSON.parse(JSON.stringify(ally))
  const before = structuredClone(saved)
  const guided = reinforce(lead, saved, 'gray-iron-1')
  assert.equal(guided.guided, true)
  assert.deepEqual(guided.supportIndices, [2, 0])
  assert.equal(guided.units[guided.supportStart], saved.units[2])
  assert.deepEqual(reinforce(lead, saved).supportIndices, [0, 1])
  assert.deepEqual(reinforce(lead, saved, woods).supportIndices, [0, 1])
  assert.deepEqual(reinforce(lead, saved, pass, 'watch').supportIndices, [0, 1])
  assert.deepEqual(saved, before)
  rememberCut(saved, woods)
  assert.equal(reinforce(lead, saved, pass).guided, undefined)
  assert.equal(reinforce(lead, saved, woods).guided, true)
})

test('按真实参战选最熟练的可战斥候，操练、伤员和停战者不替补', () => {
  const [, lead, ally] = setup()
  rememberCut(ally, pass)
  Object.assign(ally.units[2], { xp: 2, training: 10 })
  assert.equal(reinforce(lead, ally, pass).guided, undefined)
  ally.units[2].xp++
  recruit(ally, 'scout')
  ally.units[3].xp = 9
  assert.deepEqual(reinforce(lead, ally, pass).supportIndices, [3, 0])
  ally.units[3].wounded = 1
  assert.deepEqual(reinforce(lead, ally, pass).supportIndices, [2, 0])
  ally.units[3].wounded = 0
  ally.morale = 0
  ally.lastPaid = 3
  assert.deepEqual(reinforce(lead, ally, pass).supportIndices, [2, 0])
  ally.units[2].wounded = 1
  const single = reinforce(lead, ally, pass)
  assert.equal(single.guided, undefined)
  assert.deepEqual(single.supportIndices, [0])
  assert.equal(breakThrough(lead, single, 1), lead)
})

test('只截后排则引路者实战，经验和夺金只结算一次，原预判编制保持完整', () => {
  const [a, lead, ally] = setup()
  rememberCut(ally, pass)
  ally.units[2].xp = 3
  const full = reinforce(lead, ally, pass)
  const partial = breakThrough(lead, full, 1)
  assert.equal(breakThrough(lead, full, 0), full)
  assert.equal(partial.guided, true)
  assert.deepEqual(partial.supportIndices, [2])
  assert.equal(partial.units.at(-1), ally.units[2])
  assert.deepEqual(full.supportIndices, [2, 0])
  assert.equal(stats(partial).power, 11)
  assert.equal(stats(full).power, 14)
  assert.equal(battle(a, partial, 'guard', pass, 2).winner, lead.id)
  settleSupport(lead, ally, partial)
  settleSupport(lead, ally, partial)
  assert.deepEqual(
    ally.units.map((u) => u.xp),
    [0, 0, 4],
  )
  assert.deepEqual([a.cash, lead.cash, ally.cash], [82, 44, 36])
})

test('全拦回到主队，结算无援兵战伤、经验或额外转账', () => {
  const [a, lead, ally] = setup()
  const force = reinforce(lead, ally, pass)
  const before = structuredClone(ally)
  assert.equal(breakThrough(lead, null, 1), lead)
  assert.equal(breakThrough(lead, force, 3), lead)
  const actual = breakThrough(lead, force, 2)
  assert.equal(actual, lead)
  battle(a, actual, 'attack', pass, 1)
  settleSupport(lead, ally, actual)
  assert.deepEqual(ally, before)
  assert.deepEqual([a.cash, lead.cash, ally.cash], [98, 28, 36])
})
