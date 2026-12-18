import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceBounties, reportDefeat, rewardFor, settleBounty } from '../src/bounty.js'

const road = 'gray-wheat-1'
const bandit = { id: 'wolves', name: '山寇' }

function setup() {
  const player = { id: 'us', cash: 7, pos: 'gray' }
  const guard = { id: 'watch', cash: 10 }
  const merchant = { id: 'cart', cash: 0 }
  const w = {
    tick: 104,
    actors: [player, guard, merchant, bandit],
    markets: { gray: { cash: 58 }, wheat: { cash: 58 }, iron: { cash: 90 } },
    bounties: {},
    totals: {
      bountyFunded: 0,
      bountyReturned: 0,
      bountyExpired: 0,
      bountyShared: 0,
      rewards: 0,
      playerRewards: 0,
    },
  }
  return { w, player, guard, merchant }
}

test('按交锋路段挑有钱一端，同额取地图首端，出资后至少留 40 G', () => {
  const { w, player } = setup()
  assert.equal(rewardFor(undefined, player), 0)
  assert.equal(reportDefeat(w, player, bandit, 'gray'), '')
  assert.match(reportDefeat(w, player, bandit, road), /灰石城悬赏 18 G/)
  assert.deepEqual(w.bounties.wolves, {
    victim: 'us',
    second: null,
    source: 'gray',
    amount: 18,
    issuedAt: 104,
    through: 132,
    pos: road,
  })
  assert.equal(w.markets.gray.cash, 40)
  assert.equal(w.markets.wheat.cash, 58)
  const other = { id: 'outlaws' }
  w.markets.wheat.cash = 57
  const before = structuredClone(w)
  assert.match(reportDefeat(w, player, other, road), /未挂赏/)
  assert.deepEqual(w, before)
  w.markets.wheat.cash = 58
  reportDefeat(w, player, other, road)
  assert.equal(w.bounties.outlaws.source, 'wheat')
  assert.equal(w.markets.wheat.cash, 40)
  assert.equal(w.totals.bountyFunded, 36)
})

test('失守后换令追击，重复受害不改赏单，反杀只退款一次', () => {
  const { w, player, guard } = setup()
  player.mode = 'watch'
  reportDefeat(w, player, bandit, road)
  w.tick++
  const pursuer = { ...player, mode: 'hunt' }
  const before = structuredClone(w)
  assert.equal(rewardFor(w.bounties.wolves, pursuer), 0)
  assert.equal(rewardFor(w.bounties.wolves, guard), 18)
  assert.equal(reportDefeat(w, pursuer, bandit, 'gray-iron-2'), '')
  assert.deepEqual(w, before)
  assert.match(settleBounty(w, pursuer, bandit), /退回灰石城/)
  assert.equal(settleBounty(w, guard, bandit), '')
  assert.equal(pursuer.cash, 7)
  assert.equal(w.markets.gray.cash, 58)
  assert.equal(w.totals.bountyReturned, 18)
  assert.equal(w.totals.bountyExpired, 0)
  assert.equal(w.totals.rewards, 0)
  assert.equal(w.totals.playerRewards, 0)
})

test('另一队击败有赏匪队即结清，巡卫所得不计玩家', () => {
  const { w, player, guard } = setup()
  reportDefeat(w, player, bandit, road)
  assert.match(settleBounty(w, guard, bandit), /领赏 18 G/)
  assert.equal(guard.cash, 28)
  assert.equal(w.totals.rewards, 18)
  assert.equal(w.totals.playerRewards, 0)
  assert.equal(w.totals.bountyReturned, 0)
  assert.equal(w.bounties.wolves, undefined)
})

test('护卫败后商队实际再败才公开，换路或第三队受害不加钱不续期', () => {
  const { w, player, guard, merchant } = setup()
  player.mode = 'escort'
  player.job = { id: merchant.id }
  reportDefeat(w, player, bandit, road)
  assert.equal(rewardFor(w.bounties.wolves, player), 0)
  const original = structuredClone(w.bounties.wolves)
  w.tick = 120
  assert.match(reportDefeat(w, merchant, bandit, 'gray-iron-1'), /开放/)
  reportDefeat(w, guard, bandit, road)
  assert.deepEqual(w.bounties.wolves, { ...original, second: 'cart' })
  for (const a of [player, guard, merchant]) assert.equal(rewardFor(w.bounties.wolves, a), 18)
  assert.equal(w.totals.bountyShared, 1)
  assert.equal(w.totals.bountyFunded, 18)
  assert.equal(w.markets.iron.cash, 90)
  w.tick = 132
  advanceBounties(w, assert.fail)
  settleBounty(w, player, bandit)
  assert.equal(player.cash, 25)
  assert.equal(w.totals.playerRewards, 18)
  assert.equal(w.totals.rewards, 18)
  assert.equal(w.totals.bountyExpired, 0)
})

test('超期先退原镇，再交锋可另开新单，旧赏不会同时支付', () => {
  const { w, player, guard } = setup()
  reportDefeat(w, player, bandit, road)
  w.tick = 133
  const notes = []
  advanceBounties(w, (_, text) => notes.push(text))
  advanceBounties(w, assert.fail)
  assert.equal(notes.length, 1)
  assert.match(notes[0], /山寇.*18 G.*灰石城/)
  assert.equal(settleBounty(w, guard, bandit), '')
  assert.equal(w.totals.bountyExpired, 18)
  assert.equal(w.totals.bountyReturned, 18)
  assert.equal(w.markets.gray.cash, 58)
  reportDefeat(w, guard, bandit, 'gray-iron-1')
  assert.equal(w.bounties.wolves.source, 'iron')
  assert.equal(w.bounties.wolves.through, 161)
  assert.equal(w.totals.bountyFunded, 36)
})

test('旧赏公开、保留原金额，重载不续期也不重复出资', () => {
  const { w, player } = setup()
  w.bounties.wolves = { source: 'iron', amount: 11 }
  assert.equal(rewardFor(w.bounties.wolves, player), 11)
  advanceBounties(w, assert.fail)
  const saved = JSON.parse(JSON.stringify(w))
  saved.tick++
  advanceBounties(saved, assert.fail)
  reportDefeat(saved, saved.actors[0], bandit, road)
  assert.equal(saved.bounties.wolves.issuedAt, 104)
  assert.equal(saved.bounties.wolves.through, 132)
  assert.equal(saved.markets.iron.cash, 90)
  assert.equal(saved.totals.bountyFunded, 0)
  assert.equal(saved.totals.bountyShared, 0)
  settleBounty(saved, saved.actors[0], bandit)
  assert.equal(saved.totals.playerRewards, 11)
  assert.equal(saved.actors[0].cash, 18)
  w.tick = 133
  advanceBounties(w, () => {})
  assert.equal(w.totals.bountyExpired, 11)
  assert.equal(w.markets.iron.cash, 101)
})
