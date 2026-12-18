import { roadPanel, travelView } from '../src/road-view.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { command, createWorld, tick } from '../src/world.js'
import { battle, previewBattle, recruit, stats } from '../src/company.js'
import { fieldOrder, creditTerrain } from '../src/formations.js'
import { formationPanel } from '../src/formation-view.js'
import { beginFight, endFight } from '../src/combat-log.js'
import { flankBattle } from '../src/flank.js'
import { flankPlan } from '../src/pursuit.js'
import { lookout } from '../src/march.js'
import { openAbsence, recordAbsence, absenceView } from '../src/absence.js'
const pass = 'gray-fort-1',
  woods = 'iron-pine-1'
const deploy = (w, value, terrain) => command(w, { type: 'formation', value, terrain })

test('阵形预估和接战共用同一套计算，先锋与主阵合计只发一次经验', () => {
  for (const [formation, power, hurt, cash] of [
    ['line', 7, 1, 82],
    ['shield', 8, 0, 98],
    ['skirmish', 5, 2, 82],
  ]) {
    const w = createWorld(),
      [a] = w.actors,
      b = w.actors.find((o) => o.id === 'outlaws')
    assert.ok(deploy(w, formation))
    const before = structuredClone(w)
    const forecast = previewBattle(a, b, 'guard', pass)
    const html = formationPanel(a, () => '', b)
    assert.ok(html.includes('窄道'))
    assert.deepEqual(before, w)
    command(w, { type: 'hunt', id: b.id })
    tick(w)
    const [r] = w.battles
    assert.deepEqual(r.plan, forecast)
    assert.equal(r.plan.strength, power)
    assert.equal(w.totals.injuries, hurt)
    assert.equal(a.cash, cash)
    assert.equal(a.cash + b.cash, before.actors[0].cash + before.actors.find((o) => o.id === b.id).cash)
    assert.deepEqual(
      a.units.map((u) => u.xp),
      [1, 1, 1],
    )
    assert.deepEqual(
      b.units.map((u) => u.xp),
      [1, 1, 1],
    )
    assert.equal(r.us.ranks.filter((u) => u.main).length, formation === 'skirmish' ? 2 : 3)
    assert.equal(a.fieldWins?.pass ?? 0, formation === 'shield' ? 1 : 0)
  }
})
test('阵形和地形预案可以更改与撤销，不打断护送，也不在首胜前自动派先锋', () => {
  const w = createWorld(),
    [a] = w.actors
  command(w, { type: 'escort', id: 'cart' })
  assert.ok(deploy(w, 'orders'))
  assert.ok(deploy(w, 'skirmish', 'pass'))
  assert.equal(fieldOrder(a, pass), 'line')
  const before = structuredClone(w)
  for (const [v, t] of [
    ['invalid'],
    ['shield', 'bogus'],
    [['line']],
    ['orders', 'pass'],
    ['line', '__proto__'],
    ['line', null],
  ])
    assert.equal(deploy(w, v, t), false)
  assert.deepEqual(w, before)
  assert.equal(creditTerrain(a, pass), 'pass')
  assert.equal(fieldOrder(a, pass), 'skirmish')
  assert.equal(fieldOrder(a, woods), 'line')
  assert.equal(creditTerrain(a, pass), null)
  assert.ok(deploy(w, 'line'))
  assert.equal(fieldOrder(a, pass), 'line')
  assert.ok(deploy(w, 'orders'))
  assert.equal(fieldOrder(a, pass), 'skirmish')
  assert.equal(a.mode, 'escort')
  assert.equal(w.tick, 0)
  assert.equal(a.job.id, 'cart')
})
test('前哨败退会重新算合练和强攻，没有伤前战技或受伤者重复顶伤', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((o) => o.id === 'outlaws')
  a.mastery = { drill: 1 }
  a.formation = 'shield'
  a.skill = 'rotate'
  // Give a hostile scout one veteran tier so the trained guard is still outmatched.
  a.units[1].xp = 1
  b.units[2].xp = 3
  const plan = previewBattle(a, b, 'attack', woods)
  assert.equal(plan.opening.injury, 1)
  assert.equal(plan.strength, 5)
  assert.equal(plan.skill, undefined)
  battle(a, b, 'attack', woods, 3)
  assert.equal(a.units[1].wounded, 1)
  assert.equal(a.units[0].wounded, 3)
  assert.equal(a.units[1].hurtDay, 3)
  assert.equal(a.units[0].hurtDay, 3)
  assert.equal(stats(a).ready, 1)
})
test('先锋交手后主阵可以脱离，只给实际接敌的两人计实战', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((o) => o.id === 'outlaws')
  recruit(a, 'scout')
  a.formation = 'shield'
  a.stance = 'avoid'
  const evt = beginFight(w, a, b, pass, false, '追击')
  const result = battle(a, b, a.stance, pass, 1)
  endFight(w, evt, a, b, result.report)
  assert.equal(result.winner, null)
  const [r] = w.battles
  for (const side of [r.us, r.them]) {
    assert.equal(side.ranks.filter((u) => u.gain === 1).length, 1)
    assert.equal(side.ranks.filter((u) => u.field).length, 1)
    assert.ok(!side.ranks.some((u) => u.main))
  }
  assert.equal(w.totals.duels, 1)
  assert.equal(r.gold, 0)
})
test('包抄分走中间一名卫士后，战报仍指向原队伍中出阵的斥候', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((o) => o.id === 'outlaws')
  a.formation = 'skirmish'
  const evt = beginFight(w, a, b, pass, true, '追击')
  const result = flankBattle(a, b, a.stance, pass, 1)
  endFight(w, evt, a, b, result.report)
  const [r] = w.battles
  assert.equal(r.opening.lead, 2)
  assert.equal(r.plan.opening.lead, 2)
  assert.deepEqual(
    r.us.ranks.map((u) => u.gain),
    [1, 0, 1],
  )
  assert.deepEqual(
    r.us.ranks.map((u) => u.hurt),
    [2, 0, 1],
  )
  assert.equal(r.us.deployed, 2)
})
test('战阵预设服从战前信息，首胜后下次才生效，离线记账与持续巡路同一份结果', () => {
  const w = createWorld(),
    [a] = w.actors
  command(w, { type: 'stance', value: 'adaptive' })
  deploy(w, 'orders')
  command(w, { type: 'patrol' })
  const ledger = openAbsence(w)
  tick(w)
  recordAbsence(ledger, w)
  assert.equal(w.battles[0].unlocked, 'pass')
  assert.equal(w.battles[0].opening, undefined)
  assert.equal(fieldOrder(a, pass), 'shield')
  const copy = JSON.parse(JSON.stringify(w))
  for (let n = 1; n < 336; n++) {
    tick(w)
    tick(copy)
    recordAbsence(ledger, w)
  }
  assert.deepEqual(copy, w)
  assert.ok(w.totals.autoLeads > 0)
  assert.equal(w.totals.autoLeads, w.automation.current.autoLeads)
  assert.equal(w.totals.duels, w.automation.current.duels)
  const available = absenceView(ledger, w)
  assert.match(available, /首胜/)
  assert.ok(available.includes('按地形派出 ' + w.totals.autoLeads + ' 次'))
  assert.equal(
    Object.values(a.fieldWins).reduce((n, k) => n + k, 0),
    w.totals.playerWins,
  )
})
test('伤退后主阵无伤仍属于有伤风险，预警与包抄必须考虑前哨损失', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((o) => o.id === 'outlaws')
  a.cash = 200
  recruit(a, 'guard')
  recruit(a, 'guard')
  a.formation = 'skirmish'
  a.flank = 'safe'
  const flank = flankPlan(a, b)
  assert.equal(flank.plan.outcome, 'win')
  assert.equal(flank.plan.injury, 0)
  assert.equal(flank.plan.opening.injury, 1)
  assert.equal(flank.commit, false)
  a.routing = 'detour'
  a.lossOnly = true
  assert.ok(lookout(w, a).hazards.includes(pass))
})
test('敌方只凭自己亲历的前哨识阵，读档有效，换人或换地形不继承', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((x) => x.id === 'outlaws')
  a.formation = 'shield'
  const first = previewBattle(a, b, 'guard', pass)
  assert.equal(first.opening.prepared, false)
  assert.equal(first.opening.bonus, 1)
  battle(a, b, 'guard', pass, 1)
  assert.equal(previewBattle(a, b, 'guard', pass).opening.prepared, false)
  const recovered = JSON.parse(JSON.stringify(b))
  recovered.units[0].wounded = 0
  const next = previewBattle(a, recovered, 'guard', pass)
  assert.equal(next.opening.prepared, true)
  assert.equal(next.opening.bonus, 0)
  assert.equal(next.outcome, 'loss')
  assert.doesNotMatch(next.opening.reason, /NaN|undefined/)
  assert.match(next.opening.recognition, /卫士.*第 1 日.*识阵/)
  assert.equal(previewBattle({ ...a, id: 'cart' }, recovered, 'guard', pass).opening.prepared, false)
  assert.equal(previewBattle(a, recovered, 'guard', 'gray-wheat-1').opening.prepared, false)
  a.formation = 'skirmish'
  assert.equal(previewBattle(a, recovered, 'guard', pass).opening.prepared, false)
  battle(a, recovered, 'guard', pass, 2)
  assert.equal(recovered.units[0].read.formation, 'skirmish')
})
test('野路预警可在原路线分别试算三阵，因追击接近而判断的平野与敌人所在窄道不同', () => {
  const w = createWorld(),
    [a] = w.actors,
    to = 'wild-598-261'
  const buttons = (label, act, id) => `[${act}/${id}] ${label}`
  const view = () => roadPanel(a, travelView(w, a, to), buttons)
  assert.match(view(), /接敌阵形 · 平野/)
  assert.match(view(), /formation\/skirmish[^]*8∶8 胜/)
  deploy(w, 'skirmish')
  assert.match(view(), /斥候游击 4 对 3/)
  assert.equal(w.tick, 0)
  command(w, { type: 'move', to })
  tick(w)
  tick(w)
  assert.equal(w.battles[0].opening.terrain, 'plain')
  assert.equal(w.battles[0].unlocked, 'plain')
  assert.equal(w.totals.injuries, 0)
})
test('没有可战先锋时明确齐进，不能从预览偷取敌方记忆或首胜', () => {
  const w = createWorld(),
    [a] = w.actors,
    b = w.actors.find((u) => u.id === 'outlaws')
  a.units[1].wounded = 1
  a.formation = 'shield'
  const before = structuredClone(w)
  const plan = previewBattle(a, b, 'guard', pass)
  assert.match(plan.opening.disabled, /卫士/)
  assert.equal(plan.outcome, 'loss')
  assert.deepEqual(w, before)
  command(w, { type: 'hunt', id: b.id })
  tick(w)
  assert.equal(w.totals.duels ?? 0, 0)
  assert.ok(b.units.every((u) => !u.read))
  assert.equal(a.fieldWins, undefined)
})
