import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompany, recruit } from '../src/company.js'
import { advance, wildPoint } from '../src/map.js'
import { rally } from '../src/rally.js'

const one = 'gray-fort-1'
const two = 'gray-fort-2'
const three = 'gray-fort-3'

function setup() {
  const a = createCompany('us', '战团', three, 'player')
  recruit(a, 'guard')
  a.mode = 'patrol'
  const b = createCompany('wolves', '山寇', two, 'raider')
  const c = createCompany('outlaws', '断索帮', one, 'raider')
  b.mode = c.mode = 'raid'
  return { w: { actors: [a, b, c] }, a, b, c }
}

test('先靠拢再追击，两刻都须实际走到预定点', () => {
  const { w, a, b, c } = setup()
  const first = rally(w)
  assert.equal(first.lead, b)
  assert.equal(first.ally, c)
  assert.equal(first.target, a)
  assert.equal(first.to, two)
  const go = (to) => advance(w.actors, { wolves: to, outlaws: to })
  assert.deepEqual(go(first.to), [[b.id, c.id]])
  b.busy = c.busy = true
  const next = rally(w)
  assert.equal(next.to, three)
  assert.deepEqual(go(next.to), [
    [a.id, b.id],
    [a.id, c.id],
    [b.id, c.id],
  ])
})

test('目标离开会合点就重判，不能穿墙等人或提前猜到下一步', () => {
  const { w, a, b, c } = setup()
  a.pos = 'fort'
  b.pos = three
  c.pos = two
  assert.equal(rally(w).to, three)
  a.mode = 'rest'
  assert.equal(rally(w), null)
  a.mode = 'move'
  c.pos = three
  assert.equal(rally(w), null)
  a.pos = one
  a.goal = two
  assert.equal(rally(w), null)
})

test('隔着目标相距两格不能结盟，单匪在城内也不能凭空跨两步加入', () => {
  const { w, a, b, c } = setup()
  a.pos = two
  b.pos = three
  assert.equal(rally(w), null)
  a.pos = one
  b.pos = 'gray'
  c.pos = 'gray-wheat-1'
  assert.equal(rally(w), null)
  c.pos = 'gray'
  assert.equal(rally(w).to, one)
})

test('只看可战者和常规守势，排除商车以及单匪就能击败的目标', () => {
  const { w, a, b } = setup()
  a.units[2].wounded = 2
  assert.equal(rally(w), null)
  a.units[2].wounded = 0
  a.kind = 'merchant'
  assert.equal(rally(w), null)
  a.kind = 'guard'
  assert.equal(rally(w).target, a)
  b.units[0].xp = 10
  assert.equal(rally(w).target, a)
  b.units[0].xp = 25
  assert.equal(rally(w), null)
})

test('任一匪队实际无法出发则不能增援，含最后一刻分货和战后冷却', () => {
  for (const state of [
    { cooldown: 1 },
    { stall: 1 },
    { sorting: 1 },
    { breakaway: 1 },
    { recovering: true },
    { cargo: { grain: 1 } },
    { mode: 'work' },
    { pos: 'unknown' },
  ]) {
    const { w, c } = setup()
    Object.assign(c, state)
    assert.equal(rally(w), null)
  }
  const { w, c } = setup()
  assert.equal(rally(w, new Set([c.id])), null)
  for (const unit of c.units) unit.wounded = 1
  assert.equal(rally(w), null)
})

test('野外可直接截击，交换顺序或读档不改变决定，双方改道照常生效', () => {
  const { w, a, b, c } = setup()
  a.pos = wildPoint(333, 300)
  b.pos = wildPoint(313, 292)
  c.pos = wildPoint(318, 302)
  a.goal = 'iron'
  a.stance = 'attack'
  const before = structuredClone(w)
  const order = rally(w)
  assert.equal(order.to, a.pos)
  assert.deepEqual(w, before)
  const copy = JSON.parse(JSON.stringify(w))
  copy.actors.reverse()
  assert.deepEqual(rally(copy), order)
  a.goal = 'fort'
  a.stance = 'avoid'
  assert.equal(rally(w).to, order.to)
  const contacts = advance(w.actors, { us: wildPoint(395, 300), wolves: order.to, outlaws: order.to })
  assert.deepEqual(contacts, [[b.id, c.id]])
})
