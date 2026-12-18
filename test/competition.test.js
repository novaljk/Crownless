import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createWorld, tick } from '../src/world.js'
import { recruit } from '../src/company.js'
import { bond, contractOffer } from '../src/contracts.js'

const post = 'gray-wheat-1'
const player = (w) => w.actors.find((a) => a.kind === 'player')
const guard = (w) => w.actors.find((a) => a.kind === 'guard')

function setup(trips = 1) {
  const w = createWorld()
  w.actors = [player(w), guard(w)]
  for (const a of w.actors) a.pos = post
  assert.ok(command(w, { type: 'watch', to: post, contract: true }))
  guard(w).mode = 'watch'
  guard(w).job = { to: post, contract: true }
  w.traffic = Array.from({ length: trips }, (_, i) => ({
    tick: 0,
    pos: post,
    trip: 'cart/' + i,
    guarded: false,
  }))
  return w
}

function holder(w) {
  const active = w.actors.filter((a) => a.shift)
  assert.equal(active.length, 1)
  assert.equal(active[0].shift.pos, post)
  return active[0]
}

// Between nightly settlements all coin must still be held by a party, a
// settlement, a posted bounty or the single shift's escrow.
function money(w) {
  let total = 0
  for (const a of w.actors) total += a.cash + (a.shift ? a.shift.pay + bond : 0)
  for (const market of Object.values(w.markets)) total += market.cash
  for (const bounty of Object.values(w.bounties)) total += bounty.amount
  return total
}

function ledger(w) {
  const { contractPay, forfeits, guardPay, guardForfeits, contests } = w.totals
  return { contractPay, forfeits, guardPay, guardForfeits, contests }
}

test('同格同价只签一班，下一班轮换，调换队列和读档都不改变胜者或结算', () => {
  const normal = setup()
  const reverse = setup()
  reverse.actors.reverse()
  const cash = { player: player(normal).cash, guard: guard(normal).cash }
  const worlds = [normal, reverse]
  const winners = []
  for (let shift = 1; shift <= 2; shift++) {
    for (const w of worlds) {
      const before = money(w)
      const balances = new Map(w.actors.map((a) => [a.id, a.cash]))
      tick(w)
      const hired = holder(w)
      assert.equal(hired.shift.pay, 4)
      assert.equal(hired.shift.served, 1)
      assert.equal(money(w), before)
      for (const a of w.actors) {
        assert.equal(a.cash, balances.get(a.id) - (a === hired ? bond : 0))
      }
      if (w === normal) winners.push(hired.id)
      assert.equal(hired.id, winners.at(-1))
    }
    if (shift === 1) worlds.push(JSON.parse(JSON.stringify(normal)))
    for (const w of worlds) {
      for (const served of [2, 3]) {
        tick(w)
        assert.equal(holder(w).id, winners.at(-1))
        assert.equal(holder(w).shift.served, served)
      }
      tick(w)
      assert.ok(w.actors.every((a) => !a.shift))
      assert.equal(w.totals.contests, shift)
    }
  }
  assert.notEqual(winners[0], winners[1])
  for (const w of worlds) {
    assert.equal(w.totals.wonContests, 1)
    assert.deepEqual(ledger(w), {
      contractPay: 4,
      forfeits: 0,
      guardPay: 4,
      guardForfeits: 0,
      contests: 2,
    })
    assert.equal(player(w).cash, cash.player + 4 - 2 * 3)
    assert.equal(guard(w).cash, cash.guard + 4 - 2 * 4)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(normal)), JSON.parse(JSON.stringify(worlds[2])))
})

test('三趟商货可开高价岗，五人战力十三的一方优先，不按阵营或数组顺序', () => {
  for (const best of [player, guard]) {
    const w = setup(3)
    const a = best(w)
    while (a.units.length < 5) assert.ok(recruit(a, 'guard'))
    w.actors.sort((x, y) => Number(x === a) - Number(y === a))
    const before = money(w)
    tick(w)
    assert.equal(holder(w), a)
    assert.equal(a.shift.pay, 6)
    assert.equal(w.totals.contests, 1)
    assert.equal(w.totals.wonContests, Number(a === player(w)))
    assert.equal(money(w), before)
  }
})

test('同格有守路意愿但押金不足、伤员过多或没有货运记录时都不算竞标', () => {
  for (const reason of ['bond', 'wounds', 'traffic']) {
    const w = setup(reason === 'traffic' ? 0 : 1)
    const g = guard(w)
    if (reason === 'bond') g.cash = bond - 1
    if (reason === 'wounds') {
      g.units[1].wounded = 2
      g.units[2].wounded = 2
    }
    const before = money(w)
    tick(w)
    if (reason === 'traffic') assert.ok(w.actors.every((a) => !a.shift))
    else assert.equal(holder(w), player(w))
    assert.equal(w.totals.contests, 0)
    assert.equal(money(w), before)
  }
})

test('先前未能出勤的高价对手不能接管已签班，即使持约者暂时冷却', () => {
  const w = setup(3)
  const g = guard(w)
  assert.ok(recruit(g, 'guard'))
  g.cooldown = 2
  const start = money(w)
  tick(w)
  assert.equal(holder(w), player(w))
  assert.equal(player(w).shift.pay, 4)
  player(w).cooldown = 2
  tick(w)
  assert.equal(holder(w), player(w))
  assert.equal(player(w).shift.served, 1)
  assert.equal(contractOffer(w, g, post).holder, player(w).id)
  assert.equal(money(w), start)
  for (let i = 0; i < 3; i++) tick(w)
  assert.equal(w.totals.contractPay, 4)
  assert.equal(w.totals.contests, 0)
  tick(w)
  assert.equal(holder(w), g)
  assert.equal(g.shift.pay, 6)
  assert.equal(w.totals.contests, 1)
})

test('巡卫实战落败只没收巡卫押金，重载后玩家接班不承接旧罚款', () => {
  const w = setup()
  player(w).cooldown = 3
  tick(w)
  const g = guard(w)
  assert.equal(holder(w), g)
  const enemy = createWorld().actors.find((a) => a.kind === 'raider')
  enemy.pos = post
  enemy.mode = 'rest'
  for (const u of enemy.units) u.xp = 10
  w.actors.push(enemy)
  const before = money(w)
  const cash = g.cash
  const { source, pay } = g.shift
  const treasury = w.markets[source].cash
  tick(w)
  assert.equal(w.totals.fights, 1)
  assert.equal(g.cash, cash - 8)
  assert.ok(!g.shift)
  const bounty = w.bounties[enemy.id]
  const otherSpending = bounty?.source === source ? bounty.amount : 0
  assert.equal(w.markets[source].cash, treasury + pay + bond - otherSpending)
  assert.equal(money(w), before)
  assert.deepEqual(ledger(w), {
    contractPay: 0,
    forfeits: 0,
    guardPay: 0,
    guardForfeits: bond,
    contests: 0,
  })
  const loaded = JSON.parse(JSON.stringify(w))
  tick(loaded)
  assert.equal(holder(loaded), player(loaded))
  assert.equal(money(loaded), before)
  assert.deepEqual(ledger(loaded), ledger(w))
})

test('玩家撤单仅罚玩家，巡卫随后独立接班，没收押金仅记一次', () => {
  const w = setup()
  guard(w).cooldown = 2
  const before = money(w)
  tick(w)
  assert.equal(holder(w), player(w))
  assert.ok(command(w, { type: 'rest' }))
  assert.equal(money(w), before)
  tick(w)
  assert.equal(holder(w), guard(w))
  assert.equal(money(w), before)
  for (let i = 0; i < 3; i++) tick(w)
  assert.deepEqual(ledger(w), {
    contractPay: 0,
    forfeits: bond,
    guardPay: 4,
    guardForfeits: 0,
    contests: 0,
  })
})
