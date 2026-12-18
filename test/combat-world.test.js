import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, command, tick, proposal } from '../src/world.js'
import { combatPanel, banner } from '../src/combat-view.js'
import { measure, after } from '../src/helm.js'
import { roadPanel, travelView } from '../src/road-view.js'
import { rankRelief } from '../src/relief.js'
import { patrolPanel } from '../src/patrol-view.js'
test('战技未就绪写明原因，第三人归队才激活已购买的合练', () => {
  const w = createWorld(),
    [a] = w.actors
  command(w, { type: 'skill', value: 'rotate' })
  command(w, { type: 'stance', value: 'attack' })
  command(w, { type: 'hunt', id: 'outlaws' })
  tick(w)
  assert.match(
    combatPanel(w, a, () => ''),
    /预选轮护未发动，实战 0\/1/,
  )
  const injured = measure(w)
  assert.ok(command(w, { type: 'mastery', id: 'drill' }))
  assert.match(after(w, injured).delta, /合练新一级未生效 · 可战 2\/3/)
  command(w, { type: 'move', to: 'gray' })
  tick(w)
  const before = measure(w)
  assert.ok(command(w, { type: 'treat', to: 'gray' }))
  tick(w)
  assert.match(after(w, before).delta, /合练基础加成 \+0 → \+1/)
  assert.equal(measure(w).power, 8)
  command(w, { type: 'hunt', id: 'outlaws' })
  for (let n = 0; n < 3 && w.battles.length < 2; n++) tick(w)
  assert.equal(w.battles[0].plan.skill, 'rotate')
  assert.match(
    combatPanel(w, a, () => ''),
    /兵力 7 \+ 合练 1 强攻 \+2 · 轮护减伤/,
  )
})
function startFight(stance = 'attack') {
  const w = createWorld()
  command(w, { type: 'stance', value: stance })
  command(w, { type: 'hunt', id: 'outlaws' })
  tick(w)
  return w
}
test('一刻追击保留真实前线，回放不重新结算，夜薪独立计算', () => {
  const w = startFight(),
    [a] = w.actors
  const [r] = w.battles
  assert.deepEqual(
    [r.contact, r.plan.strength, r.plan.enemy, r.gold, r.us.power, r.us.after],
    ['追击', 9, 8, 8, 7, 4],
  )
  assert.deepEqual(
    r.us.ranks.map((u) => u.gain),
    [1, 1, 1],
  )
  assert.deepEqual(
    r.us.ranks.map((u) => u.hurt),
    [0, 2, 0],
  )
  assert.equal(a.mode, 'rest')
  const before = structuredClone(w)
  for (let i = 0; i < 2; i++) {
    assert.match(
      combatPanel(w, a, () => '', 1, false),
      /实战 0 → 1/,
    )
    assert.match(
      banner(r, () => '', true),
      /battle-scene/,
    )
    assert.doesNotMatch(
      banner(r, () => '', false),
      /battle-scene/,
    )
  }
  assert.deepEqual(w, before)
  for (let i = 0; i < 3; i++) tick(w)
  assert.equal(a.cash, 95)
  assert.deepEqual(r, before.battles[0])
})
test('资深卫士轮护缩短伤休，记录技能分工与成长', () => {
  const w = createWorld(),
    [a] = w.actors
  assert.ok(!command(w, { type: 'skill', value: 'bogus' }))
  assert.ok(command(w, { type: 'skill', value: 'rotate' }))
  a.units[1].xp = 2
  command(w, { type: 'stance', value: 'attack' })
  command(w, { type: 'hunt', id: 'outlaws' })
  tick(w)
  const [r] = w.battles
  assert.deepEqual(
    [r.plan.skill, r.gold, r.us.ranks[1].hurt, r.us.ranks[1].promoted],
    ['rotate', 4, 1, 1],
  )
  assert.equal(a.cash, 94)
  assert.equal(r.us.ranks[1].xp, 2)
})
test('交锋记录区分撤离与交手，未交战不增加个人经验', () => {
  const w = createWorld(),
    [a] = w.actors
  a.units.push({ ...a.units[2] })
  command(w, { type: 'stance', value: 'avoid' })
  command(w, { type: 'hunt', id: 'outlaws' })
  tick(w)
  const [r] = w.battles
  assert.equal(r.plan.outcome, 'escape')
  assert.equal(r.gold, 0)
  assert.equal(w.totals.losses + w.totals.playerWins, 0)
  assert.ok(r.us.ranks.every((u) => !u.gain && !u.hurt))
})
test('长期作战保留最近十二份，不受读档、查看、升级和开关动效影响', () => {
  const w = createWorld()
  command(w, { type: 'stance', value: 'adaptive' })
  command(w, { type: 'skill', value: 'raid' })
  command(w, { type: 'patrol' })
  for (let i = 0; i < 70; i++) tick(w)
  const back = JSON.parse(JSON.stringify(w))
  for (let i = 70; i < 336; i++) {
    tick(w)
    tick(back)
    combatPanel(back, back.actors[0], () => '', null, i % 2 === 1)
  }
  assert.deepEqual(w, back)
  assert.equal(w.battles.length, 12)
  assert.ok(w.battles.every((r, i) => !i || r.tick < w.battles[i - 1].tick))
})
test('野外追击预估区分路线，穿越后能返回商路，刷新存档仍可追踪与选择商机', () => {
  for (const [to, intercept] of [
    ['wild-598-219', true],
    ['wild-217-368', false],
  ]) {
    const w = createWorld(),
      [a] = w.actors
    assert.equal(command(w, { type: 'watch', to, contract: true }), false)
    const preview = roadPanel(a, travelView(w, a, to), () => '')
    assert.equal(preview.includes('断索帮'), intercept)
    command(w, { type: 'stance', value: 'attack' })
    command(w, { type: 'move', to })
    tick(w)
    tick(w)
    assert.equal(!!w.battles, intercept)
    if (intercept) assert.equal(w.battles[0].tick, 2)
    const copy = JSON.parse(JSON.stringify(w))
    for (let i = 0; i < 2; i++) tick(copy)
    const [p] = copy.actors
    assert.equal(p.pos, to)
    assert.doesNotThrow(() => patrolPanel(copy, p, () => '', rankRelief(copy, p)))
    assert.doesNotThrow(() => proposal(copy, p))
    assert.ok(command(copy, { type: 'move', to: 'gray' }))
    for (let i = 0; i < 12 && p.mode === 'move'; i++) tick(copy)
    assert.equal(p.pos, 'gray')
  }
})
test('自主跑商首批交付后升级货舱，明细和常驻反馈均能解释支出', () => {
  const w = createWorld(),
    [a] = w.actors
  command(w, { type: 'trade' })
  tick(w)
  tick(w)
  const start = measure(w)
  tick(w)
  assert.match(after(w, start).delta, /升至 1 级/)
  const before = measure(w)
  assert.ok(command(w, { type: 'mastery', id: 'cargo' }))
  assert.match(after(w, before).delta, /货舱 4 → 5/)
  assert.equal(w.automation.current.expense, 37)
  assert.equal(a.mode, 'trade')
  assert.equal(a.cash, 90)
})
