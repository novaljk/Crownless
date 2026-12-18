import test from 'node:test'
import assert from 'node:assert/strict'
import { battle, createCompany, recruit } from '../src/company.js'
import { advance } from '../src/map.js'
import { startDefense, recordDefense, finishDefense } from '../src/defense.js'

const first = 'gray-fort-1'
const second = 'gray-fort-2'

function setup() {
  const player = createCompany('us', '战团', first, 'player')
  const cart = createCompany('cart', '商队', first, 'merchant')
  const guard = createCompany('watch', '巡卫', first, 'guard')
  const enemy = createCompany('wolves', '山寇', first, 'raider')
  cart.cargo.grain = 4
  cart.stance = 'avoid'
  const starts = new Map([player, cart, guard, enemy].map((a) => [a.id, a.pos]))
  const totals = {
    threats: 0,
    crossThreats: 0,
    playerStops: 0,
    guardStops: 0,
    crossStops: 0,
    reliefStops: 0,
  }
  return { w: { tick: 7, totals }, player, cart, guard, enemy, starts }
}

test('同行护卫与商车迎面穿过同一敌队，胜利只计一次，统计不改战斗', () => {
  const { w, player, cart, enemy, starts } = setup()
  player.mode = 'escort'
  player.job = { id: cart.id }
  starts.set(enemy.id, second)
  enemy.pos = second
  const actors = [player, cart, enemy]
  const contacts = advance(actors, { us: second, cart: second, wolves: first })
  assert.deepEqual(contacts, [['us', 'cart'], ['us', 'wolves'], ['cart', 'wolves']])
  const before = structuredClone(actors)
  const d = startDefense(w, [[player, enemy], [cart, enemy], [cart, enemy]], starts)
  assert.deepEqual(actors, before)
  const result = battle(player, enemy, 'attack', second)
  const after = structuredClone(actors)
  recordDefense(d, player, enemy, result)
  finishDefense(w, d, assert.fail)
  finishDefense(w, d, assert.fail)
  assert.deepEqual(actors, after)
  assert.deepEqual(w.totals, {
    threats: 1, crossThreats: 1, playerStops: 1, guardStops: 0, crossStops: 1, reliefStops: 0,
  })
  assert.equal(w.lastDefense.cross, true)
  assert.match(w.lastDefense.text, /山寇.*商队/)
})

test('对穿后与商车落在同格，未与匪接触就没有救援', () => {
  const { w, player, cart, enemy, starts } = setup()
  starts.set(enemy.id, second)
  starts.set(player.id, 'gray-fort-3')
  player.pos = cart.pos = second
  player.relief = { merchant: cart.id, enemy: enemy.id, pos: second }
  const d = startDefense(w, [[cart, enemy]], starts)
  recordDefense(d, cart, enemy, battle(cart, enemy, cart.stance, second))
  finishDefense(w, d, assert.fail)
  assert.equal(w.totals.crossThreats, 1)
  assert.equal(w.totals.crossStops, 0)
  assert.equal(w.totals.playerStops, 0)
  assert.equal(w.lastDefense, undefined)
})

test('两车对穿同一匪队，在商车出发点拦截，只有目标车计入定向阻击', () => {
  const { w, player, cart, enemy, starts } = setup()
  const other = { ...structuredClone(cart), id: 'pack' }
  starts.set(other.id, first)
  starts.set(enemy.id, second)
  cart.pos = other.pos = second
  player.relief = { merchant: cart.id, enemy: enemy.id, pos: first }
  const d = startDefense(w, [[cart, enemy], [other, enemy]], starts)
  recordDefense(d, player, enemy, battle(player, enemy, 'attack', first))
  finishDefense(w, d, assert.fail)
  assert.equal(w.totals.threats, 2)
  assert.equal(w.totals.playerStops, 2)
  assert.equal(w.totals.reliefStops, 1)
  assert.equal(w.totals.crossStops, 2)
  assert.equal(w.lastDefense.pos, first)
  assert.equal(w.lastDefense.merchant, cart.id)
})

test('只将实际交锋车匪与原目标完全吻合的胜利计入定向阻击', () => {
  for (const [merchant, foe, expected] of [
    ['cart', 'wolves', 1],
    ['pack', 'wolves', 0],
    ['cart', 'outlaws', 0],
  ]) {
    const { w, player, cart, enemy, starts } = setup()
    player.relief = { merchant, enemy: foe, pos: first }
    const d = startDefense(w, [[cart, enemy]], starts)
    recordDefense(d, player, enemy, battle(player, enemy, 'attack', first))
    delete player.relief
    finishDefense(w, d, assert.fail)
    assert.equal(w.totals.playerStops, 1)
    assert.equal(w.totals.reliefStops, expected)
    assert.equal(w.totals.crossStops, 0)
  }
})

test('空车、城内、非对穿、休战、筹饷匪、无人能战和商车能自保均排除', () => {
  for (const change of [
    (m) => m.cargo.grain = 0,
    (m, b) => m.pos = b.pos = 'gray',
    (m) => m.pos = second,
    (m) => m.cooldown = 1,
    (m, b) => b.cooldown = 1,
    (m, b) => b.recovering = true,
    (m) => m.units.forEach((u) => u.wounded = 2),
    (m, b) => b.units.forEach((u) => u.wounded = 2),
    (m) => recruit(m, 'scout'),
    (m) => Object.assign(m, { stance: 'guard', units: setup().guard.units }),
    (m) => Object.assign(m, { tactic: 'line', kit: 1, stance: 'guard', units: setup().player.units }),
  ]) {
    const { w, player, cart, enemy, starts } = setup()
    change(cart, enemy)
    const d = startDefense(w, [[cart, enemy]], starts)
    recordDefense(d, player, enemy, { winner: player.id })
    finishDefense(w, d, assert.fail)
    assert.equal(w.totals.threats, 0)
    assert.equal(w.totals.playerStops, 0)
  }
})

test('未接战、护卫逃走或战败不能算保住商车', () => {
  for (const result of [undefined, null, { winner: null }, { winner: 'wolves' }]) {
    const { w, player, cart, enemy, starts } = setup()
    const d = startDefense(w, [[cart, enemy]], starts)
    recordDefense(d, player, enemy, result)
    finishDefense(w, d, assert.fail)
    assert.equal(w.totals.threats, 1)
    assert.equal(w.totals.playerStops, 0)
  }
})

test('同车两匪分别被击败只算一次，若商车另战或脱离则不记救下', () => {
  for (const outcome of ['guard', 'loss', 'escape']) {
    const { w, player, cart, guard, enemy, starts } = setup()
    const other = createCompany('outlaws', '断索帮', first, 'raider')
    const d = startDefense(w, [[cart, enemy], [cart, other]], starts)
    recordDefense(d, guard, enemy, battle(guard, enemy))
    if (outcome === 'guard') recordDefense(d, player, other, battle(player, other, 'attack'))
    if (outcome === 'loss') recordDefense(d, cart, other, battle(cart, other, cart.stance))
    if (outcome === 'escape') {
      cart.cooldown = 2
      recordDefense(d, cart, other, undefined)
    }
    finishDefense(w, d, assert.fail)
    assert.equal(w.totals.threats, 2)
    assert.equal(w.totals.guardStops, Number(outcome === 'guard'))
    assert.equal(w.totals.playerStops, 0)
  }
})
