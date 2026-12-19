import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { banner, combatPanel, changes } from '../src/combat-view.js'

function sample(response, formation, until = 17) {
  const w = createWorld()
  assert.ok(command(w, { type: 'patrol' }))
  tick(w)
  assert.ok(command(w, { type: 'rebuild', role: 'guard' }))
  assert.ok(command(w, { type: 'formation', value: formation }))
  assert.ok(command(w, { type: 'response', value: response }))
  while (w.tick < until) tick(w)
  assert.equal(w.battles[0].tick, until)
  return JSON.parse(JSON.stringify(w))
}

const button = (label) => label

test('平林带路穿过第一人，先锋和主阵的同名卫士分列原队序号', () => {
  const w = sample('split', 'shield', 586)
  const r = w.battles[0]
  const before = structuredClone(w)
  assert.equal(r.support.guided, true)
  assert.equal(r.support.index, 2)
  assert.equal(r.opening.lead, 1)
  assert.deepEqual(
    r.us.ranks.map((u) => u.hurt),
    [0, 1, 0, 2],
  )
  for (const animate of [true, false]) {
    const html = banner(r, button, animate)
    assert.equal(html.includes('vg-run'), animate)
    assert.equal(html.includes('vg-play'), animate)
    assert.match(html, /我3斥候 · 拦下 1\/2/)
    assert.match(html, /援1斥候 · 通过.*援2卫士 · 受阻/s)
    assert.match(html, /我2卫士.*前哨 · 伤退 1 日.*我4卫士伤2日/s)
    assert.equal(html.match(/data-slot="援1"/g).length, 1)
    assert.doesNotMatch(html, /data-slot="援2"|undefined|NaN/)
    assert.doesNotMatch(html.split('class="vg-main"')[1], /我2卫士|我3斥候/)
  }
  assert.match(changes(r), /第2位卫士伤休 1 日.*第4位卫士伤休 2 日/)
  const detail = combatPanel(w, w.actors[0], button, r.tick, true)
  assert.match(detail, /第3位斥候 · 截援，未进主阵/)
  assert.match(detail, /第2位卫士 · 先锋/)
  assert.match(detail, /援1斥候/)
  assert.deepEqual(w, before)
})

test('分兵扑空后援兵进入主阵，原先锋回阵负伤，不能提前伤退', () => {
  const r = sample('split', 'shield').battles[0]
  const html = banner(r, button, true)
  assert.match(html, /我3斥候 · 拦下 0\/1/)
  assert.match(html, /vg-miss/)
  assert.match(html, /援1卫士 · 通过/)
  const [first, main] = html.split('class="vg-main"')
  assert.doesNotMatch(first, /vg-mark|伤退/)
  assert.match(main, /我2卫士伤2日/)
  assert.match(main, /data-slot="援1"/)
})

test('卫士全拦后，不得把受阻援兵或伤退斥候画进主阵', () => {
  const r = sample('guard', 'skirmish').battles[0]
  const html = banner(r, button, true)
  assert.match(html, /我4卫士 · 拦下 1\/1/)
  assert.match(html, /我3斥候.*伤退 1 日/s)
  assert.doesNotMatch(html.split('class="vg-main"')[1], /data-slot="援|我4卫士|我3斥候/)
})

test('无前哨时从援路直接进入主阵，减少动效仍展示截援结果', () => {
  const r = sample('guard', 'line').battles[0]
  const html = banner(r, button, false)
  assert.match(html, /受阻/)
  assert.match(html, /vg-only/)
  assert.doesNotMatch(html, /vg-first|vg-run|vg-play/)
})
