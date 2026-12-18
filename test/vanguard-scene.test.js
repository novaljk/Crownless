import test from 'node:test'
import assert from 'node:assert/strict'
import { beginFight, endFight } from '../src/combat-log.js'
import { battle, createCompany, recruit } from '../src/company.js'
import { vanguardScene } from '../src/vanguard-scene.js'

function replay(formation, stance = 'guard', customize = () => {}) {
  const pos = 'gray-fort-2'
  const a = createCompany('us', '战团', pos, 'player')
  const b = createCompany('enemy', '散兵', pos, 'raider')
  Object.assign(a, { formation, stance })
  customize(a, b)
  const w = { tick: 1, totals: {} }
  const event = beginFight(w, a, b, pos, false, '对穿')
  const result = battle(a, b, stance, pos, 1)
  endFight(w, event, a, b, result.report)
  return w.battles[0]
}

test('伤退的斥候只出场一次，主阵受伤独立显示，回放不改战报', () => {
  const r = replay('skirmish')
  const before = structuredClone(r)
  const svg = vanguardScene(r, true)
  assert.match(svg, /vg-play/)
  assert.match(svg, /伤退 1 日/)
  assert.match(svg, /主阵败/)
  assert.equal(svg.match(/class="vg-mark"/g).length, 2)
  assert.doesNotMatch(svg.split('class="vg-main"')[1], /斥候伤休/)
  assert.deepEqual(r, before)
})

test('先锋获胜后进入主阵，敌方主战伤势不提前发生', () => {
  const r = replay('shield')
  const svg = vanguardScene(r, false)
  assert.doesNotMatch(svg, /vg-play|undefined|NaN/)
  assert.match(svg, /抢先 \+1/)
  assert.match(svg, /主阵胜/)
  assert.equal(svg.match(/class="vg-unit"/g).length, 8)
  assert.doesNotMatch(svg.split('class="vg-main"')[0], /vg-mark/)
})

test('先手之后脱离，保留前哨且不补演主阵碰撞', () => {
  const r = replay('shield', 'avoid', (a) => recruit(a, 'scout'))
  const svg = vanguardScene(r, true)
  assert.equal(svg.match(/class="vg-unit"/g).length, 2)
  assert.equal(svg.match(/class="vg-impact"/g).length, 1)
  assert.match(svg, /主阵脱离/)
  assert.doesNotMatch(svg, /0 人|主阵胜|主阵败/)
})

test('满编相持按双方实际名单绘制，名字按文本处理', () => {
  const r = replay('shield', 'guard', (a, b) => {
    b.units[0].xp = 3
    b.units[0].name = '<盾>'
    a.cash = 500
    for (let i = 0; i < 9; i++) recruit(a, 'guard')
  })
  const svg = vanguardScene(r, false)
  assert.match(svg, /相持/)
  assert.match(svg, /&lt;盾&gt;/)
  assert.doesNotMatch(svg, /<盾>/)
  assert.equal(svg.match(/class="vg-unit"/g).length, 17)
})
