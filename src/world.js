import { nextRankPair } from './coordination-growth.js'
import { withOrders, patrolChoice, redirectPatrol, followPatrol } from './patrol.js'
import { orderRebuild, cancelRebuild, rebuildTurn, afterLoss } from './rebuild.js'
import { rematch, decisiveHire } from './rematch.js'
import { holdDeparture, convoyOrders, decideCover, resolveCover } from './cover.js'
import { responses, settleJoint, jointPlan, meetingPlan, contactAlly } from './joint.js'
import { orderFormation, creditTerrain } from './formations.js'
import { setSkill } from './combat-skill.js'
import { beginFight, endFight } from './combat-log.js'
import { syncAutomation, finishAutomation } from './automation.js'
import { upgradeMastery } from './mastery.js'
import { raidTarget } from './raids.js'
import { reportDefeat, settleBounty, advanceBounties, rewardFor } from './bounty.js'
import { bestBounty } from './quarry.js'
import { rankRelief } from './relief.js'
import { startDefense, recordDefense, finishDefense, recordRoadOutcome } from './defense.js'
import { carePolicies, careCaps, carePlan, treatmentQuote, treat } from './care.js'
import { flankBattle } from './flank.js'
import { flankPolicies, observe, resolveWithdrawals } from './pursuit.js'
import { tactics, caps, kitQuote, prepareKit } from './kit.js'
import { fieldPoint, terrainAt, terrainNames } from './terrain.js'
import { depotIssue, executeDepot, settleDepots, validDelivery, acceptShipment } from './depot.js'
import { invest, reviewRivals } from './invest.js'
import { loaded, seize, reclaim, sellSpoils } from './spoils.js'
import { closeAccounts } from './accounts.js'
import { standDown, recall, autoRecallCost } from './roster.js'
import { awardShifts, serveShift, staffed, cancelShift, rankPosts } from './contracts.js'
import { guardPost } from './guard.js'
import { payrollResponse, muster, readyToReturn } from './muster.js'
import { ambushPoint, recordTraffic, onDuty } from './traffic.js'
import { towns, points, advance, isWild } from './map.js'
import { createMarkets, goods, quote, trade, produce } from './market.js'
import { createCompany, stats, recruit, roles, battle, upkeep } from './company.js'

import { distance, marketTurn, configureSupply, considerSupply, sendAid } from './freight.js'
import { policies, hasRouteChoice, travelStep, lookout } from './march.js'
export { proposal, requests } from './freight.js'
const locations = Object.keys(towns)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
const byId = (w, id) => w.actors.find((a) => a.id === id)
const nearest = (pos, ids) => ids.reduce((p, q) => (distance[pos][q] < distance[pos][p] ? q : p))
export const modes = {
  rest: '原地休整',
  trade: '自主跑商',
  patrol: '巡路讨赏',
  watch: '驻守路点',
  contract: '自动寻约',
  work: '当地谋生',
  move: '前往目的地',
  supply: '运送缺货',
  hunt: '追踪队伍',
  escort: '随队护商',
}

export function createWorld() {
  const actors = [
    createCompany('us', '无冠战团', 'gray', 'player'),
    createCompany('cart', '银秤商队', 'wheat', 'merchant'),
    createCompany('pack', '山径驮队', 'kiln', 'merchant'),
    createCompany('watch', '北境巡卫', 'fort', 'guard'),
    createCompany('outlaws', '断索帮', 'gray-fort-2', 'raider'),
    createCompany('wolves', '山寇', 'iron-pine-1', 'raider'),
  ]
  for (const [priority, a] of actors.entries())
    Object.assign(a, {
      priority,
      mode: { player: 'rest', merchant: 'trade', guard: 'patrol', raider: 'raid' }[a.kind],
      stance: a.kind === 'merchant' ? 'avoid' : 'guard',
      goal: null,
      cooldown: 0,
      busy: false,
    })
  return {
    version: 1,
    tick: 0,
    orderSize: actors.length,
    actors,
    markets: createMarkets(),
    log: [],
    bounties: {},
    worked: {},
    totals: {
      bountyFunded: 0,
      bountyReturned: 0,
      bountyExpired: 0,
      bountyShared: 0,
      woundedFights: 0,
      woundedLosses: 0,
      treatments: 0,
      herbSpent: 0,
      capturedGold: 0,
      lostGold: 0,
      spoilsIncome: 0,
      careTicks: 0,
      merchantFights: 0,
      merchantLosses: 0,
      rallies: 0,
      jointFights: 0,
      withdrawals: 0,
      driven: 0,
      flanks: 0,
      flankWins: 0,
      kits: 0,
      kitSpent: 0,
      lines: 0,
      screens: 0,
      playerRewards: 0,
      sold: 0,
      merchantSales: 0,
      threats: 0,
      crossThreats: 0,
      playerStops: 0,
      guardStops: 0,
      crossStops: 0,
      reliefStops: 0,
      reliefTicks: 0,
      merchantLoadedLosses: 0,
      merchantStolen: 0,
      stolen: 0,
      recovered: 0,
      fenced: 0,
      fenceIncome: 0,
      playerStolen: 0,
      playerRecovered: 0,
      packed: 0,
      forged: 0,
      missed: 0,
      fights: 0,
      rewards: 0,
      playerSales: 0,
      playerWins: 0,
      fees: 0,
      contractPay: 0,
      guardPay: 0,
      guardForfeits: 0,
      contests: 0,
      wonContests: 0,
      forfeits: 0,
      blocks: 0,
      delays: 0,
      supplied: 0,
      supplyTicks: 0,
      detours: 0,
      waits: 0,
      losses: 0,
      injuries: 0,
      escapes: 0,
    },
  }
}

function note(w, text, actor) {
  w.log.unshift({ tick: w.tick, text, personal: actor?.id === 'us' })
  w.log.length = Math.min(60, w.log.length)
}

// Orders are replaceable until the next tick. No resource changes on preview.
export function command(w, cmd) {
  const ok = applyCommand(w, cmd)
  if (ok) {
    const a = byId(w, 'us')
    if (
      a.coverOnce &&
      (a.mode !== a.coverOnce.mode || a.job?.id !== a.coverOnce.target || cmd.type === 'convoy')
    )
      delete a.coverOnce
    syncAutomation(w, a)
  }
  return ok
}
function applyCommand(w, cmd) {
  const a = byId(w, 'us')
  if (!a) return false
  const { type, to, good, role, id } = cmd
  if (type === 'sidestep' && typeof cmd.value === 'boolean') {
    a.sidestep = cmd.value
    return true
  }
  if (type === 'stepOnce') {
    if (to === null) {
      delete a.stepOnce
      return true
    }
    if (cmd.tick !== w.tick + 1) return false
    const pick = patrolPreview(w)
    if (
      !pick ||
      (to !== 'stand' && !pick.options.includes(to) && !pick.alternatives.some((o) => o.id === to))
    )
      return false
    a.stepOnce = { tick: cmd.tick, to, lead: pick.lead, ally: pick.ally }
    return true
  }
  if (type === 'rebuild') return orderRebuild(w, a, cmd, note)
  if (type === 'coverOnce') {
    if (id === null) {
      delete a.coverOnce
      return true
    }
    if (
      !['escort', 'patrol', 'watch', 'contract'].includes(a.mode) ||
      (a.mode === 'escort' && a.job.id !== id) ||
      cmd.tick !== w.tick + 1 ||
      !rankRelief(w, a).some((row) => row.eta === 1 && row.merchant === id && row.enemy === cmd.enemy)
    )
      return false
    a.coverOnce = { tick: cmd.tick, id, enemy: cmd.enemy, mode: a.mode, target: a.job?.id }
    return true
  }
  if (type === 'stayLoaded' && typeof cmd.value === 'boolean') {
    a.stayLoaded = cmd.value
    if (a.mode === 'escort' && a.stayLoaded) a.haul = null
    return true
  }
  if (type === 'regroup' && typeof cmd.value === 'boolean') {
    a.regroup = cmd.value
    return true
  }
  if (type === 'convoy' && typeof cmd.value === 'string' && Object.hasOwn(convoyOrders, cmd.value)) {
    a.convoy = cmd.value
    return true
  }
  if (type === 'formation') return orderFormation(a, cmd)
  if (type === 'skill') return setSkill(a, cmd.value)
  if (type === 'mastery') return upgradeMastery(w, a, id, note)
  if ((type === 'bountyFirst' || type === 'reliefFirst') && typeof cmd.value === 'boolean') {
    a[type] = cmd.value
    if (cmd.value) a[type === 'bountyFirst' ? 'reliefFirst' : 'bountyFirst'] = false
    if (!a.bountyFirst) delete a.quarry
    if (!a.reliefFirst) delete a.relief
    return true
  }
  if (type === 'care' && typeof cmd.value === 'string' && Object.hasOwn(carePolicies, cmd.value)) {
    if (a.care === cmd.value) return true
    a.care = cmd.value
    if (a.tending) {
      a.tending = false
      a.goal = null
    }
    return true
  }
  if (type === 'careMax' && careCaps.includes(cmd.value)) {
    a.careMax = cmd.value
    return true
  }
  if (type === 'response' && typeof cmd.value === 'string' && Object.hasOwn(responses, cmd.value)) {
    // Promoting the displayed one-off maneuver to a standing order
    // supersedes its one-off ticket, never a requested retreat.
    if (cmd.value === 'coordinate' && a.stepOnce && patrolPreview(w)?.change?.coordination)
      delete a.stepOnce
    a.response = cmd.value
    return true
  }
  if (type === 'flank' && typeof cmd.value === 'string' && Object.hasOwn(flankPolicies, cmd.value)) {
    a.flank = cmd.value
    return true
  }
  if (type === 'tactic' && typeof cmd.value === 'string' && Object.hasOwn(tactics, cmd.value)) {
    a.tactic = cmd.value
    return true
  }
  if (type === 'kitMax' && caps.includes(cmd.value)) {
    a.kitMax = cmd.value
    return true
  }
  if (type === 'secure' && (typeof cmd.value === 'boolean' || cmd.value === 'risk')) {
    a.secure = cmd.value
    return true
  }
  if (type === 'coverGaps' && typeof cmd.value === 'boolean') {
    a.coverGaps = cmd.value
    return true
  }
  if (type === 'renew' && a.mode === 'contract' && a.shift && cmd.value === false) {
    a.mode = 'watch'
    a.job = { to: a.shift.pos, contract: false }
    a.bid = null
    return true
  }
  if (type === 'renew' && a.mode === 'watch' && typeof cmd.value === 'boolean') {
    a.job.contract = cmd.value
    return true
  }
  if (type === 'reserveDuty' && typeof cmd.value === 'boolean') {
    a.reserveDuty = cmd.value
    if (!cmd.value && a.units.length >= 5) a.recovering = false
    return true
  }
  if (type === 'standDown' || type === 'recall') {
    if (!towns[a.pos] || !Number.isInteger(id)) return false
    const unit = (type === 'standDown' ? standDown : recall)(a, { manual: true, index: id })
    if (!unit) return false
    cancelRebuild(a)
    note(w, unit.name + (type === 'standDown' ? '转入后备。' : '归队，花费 6 G。'), a)
    return true
  }
  if (type === 'reserve') return configureSupply(w, a, cmd)
  if (type === 'aid') return sendAid(w, a, cmd, note)
  if (type === 'lossOnly' && typeof cmd.value === 'boolean') {
    a.lossOnly = cmd.value
    return true
  }
  if (type === 'routing' && Object.hasOwn(policies, cmd.value)) {
    if (a.routing !== cmd.value) a.leg = null
    a.routing = cmd.value
    return true
  }
  if (type === 'stance' && ['guard', 'attack', 'avoid', 'adaptive', 'press'].includes(cmd.value)) {
    a.stance = cmd.value
    return true
  }
  if (
    type === 'watch' &&
    (typeof to !== 'string' || isWild(to) || !Object.hasOwn(points, to) || towns[to])
  )
    return false
  if (type === 'move' && (typeof to !== 'string' || !Object.hasOwn(points, to))) return false
  if (type === 'hunt' && (!byId(w, id) || id === a.id)) return false
  if (type === 'escort' && byId(w, id)?.kind !== 'merchant') return false
  if (type === 'dismiss') {
    const u = a.units[id]
    if (
      !towns[a.pos] ||
      !u ||
      u.role === 'leader' ||
      u.wounded ||
      !Number.isInteger(id) ||
      sum(a.cargo) > a.capacity - roles[u.role].capacity
    )
      return false
    cancelRebuild(a)
    a.capacity -= roles[u.role].capacity
    a.units.splice(id, 1)
    note(w, '在' + towns[a.pos].name + '遣散一名' + u.name + '。', a)
    return true
  }
  if (type === 'supply' && (!Object.hasOwn(towns, to) || !Object.hasOwn(goods, good))) return false
  if (type === 'equip' || type === 'treat') {
    const { price, reason } = type === 'equip' ? kitQuote(w, a) : treatmentQuote(w, a)
    if (reason || (to && to !== a.pos)) return false
    a.pending = { type, price }
    a.mode = 'rest'
  } else if (type === 'sellRival') {
    if (!validDelivery(w, a, cmd)) return false
    a.pending = { ...cmd, count: Math.min(cmd.count, a.cargo[good]) }
    a.mode = 'rest'
  } else if (type === 'depot') {
    if (depotIssue(w, a, cmd)) return false
    if (cmd.action === 'policy') {
      note(w, executeDepot(w, a, cmd), a)
      return true
    }
    a.pending = { ...cmd }
    if (cmd.action === 'store' || cmd.action === 'take') a.pending.good = w.depots[to].good
    a.mode = 'rest'
  } else if (['buy', 'sell', 'recruit'].includes(type)) {
    if (
      !w.markets[a.pos] ||
      (type === 'recruit' ? !Object.hasOwn(roles, role) : !Object.hasOwn(goods, good))
    )
      return false
    a.pending = { type, good, role }
    a.mode = 'rest'
  } else {
    if (!Object.hasOwn(modes, type)) return false
    delete a.pending
    a.mode = type
  }
  if (
    a.shift &&
    type !== 'contract' &&
    !(type === 'watch' && cmd.contract === true && a.shift.pos === to)
  )
    cancelShift(w, a, note)
  a.bid = null
  if (a.rebuild || a.afterLoss) note(w, '改派撤销补员，未扣招募费。', a)
  cancelRebuild(a)
  delete a.stepOnce
  a.haul = a.salvage = null
  delete a.quarry
  delete a.relief
  a.tending = false
  if (type !== 'trade') a.packing = 0
  a.leg = null
  a.errand = null
  if (type !== 'trade') a.freight = null
  a.recovering = false
  a.jobTown = null
  a.goal = type === 'move' || type === 'watch' ? to : null
  a.job =
    type === 'watch'
      ? { to, contract: cmd.contract === true }
      : type === 'supply'
        ? { to, good, ...(cmd.privateSale === true ? { privateSale: true } : {}) }
        : ['hunt', 'escort'].includes(type)
          ? { id }
          : null
  return true
}

function work(w, a) {
  if (a.recovering && a.jobTown && a.pos !== a.jobTown) return a.jobTown
  a.jobTown = null
  if (!towns[a.pos]) return nearest(a.pos, locations)
  const m = w.markets[a.pos]
  if (!w.worked[a.pos] && m.cash >= 5) {
    w.worked[a.pos] = true
    if (a.id === 'us' && a.lastShift !== Math.ceil(w.tick / 4))
      w.totals.workDays = (w.totals.workDays ?? 0) + 1
    a.lastShift = Math.ceil(w.tick / 4)
    a.cash += 5
    m.cash -= 5
    a.busy = true
    note(w, a.name + '在' + towns[a.pos].name + '理货，领 5 G。', a)
  } else if (a.recovering && a.lastShift !== Math.ceil(w.tick / 4)) {
    const available = locations.filter((id) => !w.worked[id] && w.markets[id].cash >= 5)
    if (available.length) return (a.jobTown = nearest(a.pos, available))
  }
  return null
}

function manageRoster(w, a) {
  if (
    !a.reserveDuty ||
    a.kind !== 'player' ||
    !['work', 'trade', 'watch', 'contract', 'patrol', 'escort'].includes(a.mode) ||
    a.shift ||
    sum(a.cargo)
  )
    return false
  const n = a.units.length
  if (n >= 5 && a.cash < n * 3) a.recovering = true
  if (a.recovering && n >= 5 && a.cash >= n * 3) a.recovering = false
  if (a.recovering && n >= 5) {
    if (!towns[a.pos]) return { goal: work(w, a) }
    const u = standDown(a)
    if (!u) return { goal: work(w, a) }
    a.busy = true
    note(w, '军饷吃紧，' + u.name + '暂入后备。', a)
    return { goal: null }
  }
  if (a.recovering || !a.reserves?.length || a.mode === 'work') return false
  // Return only with a buffer for travel and several bad trading days.
  if (a.cash < autoRecallCost(a)) return false
  if (!towns[a.pos]) {
    if (a.mode === 'watch' || a.mode === 'contract') {
      const to = nearest(a.pos, locations)
      const nights = Math.floor((w.tick - 1 + distance[a.pos][to]) / 4) - Math.floor((w.tick - 1) / 4)
      if (a.cash >= autoRecallCost(a) + n * nights) return { goal: to }
    }
    return false
  }
  const u = recall(a)
  if (!u) return false
  a.busy = true
  a.recalledAt = w.tick
  note(w, '花 6 G 召回' + u.name + '，保留 ' + u.xp + ' 次参战经验。', a)
  return { goal: null }
}

function plan(w, a, relief, march) {
  a.bid = null
  a.haul = null
  if (a.shift) return a.shift.pos
  if (a.pending?.type === 'treat') {
    treat(w, a, note, false, a.pending.price)
    delete a.pending
    return null
  }
  if (a.pending?.type === 'equip') {
    prepareKit(w, a, note, false, a.pending.price)
    delete a.pending
    return null
  }
  if (a.pending?.type === 'sellRival') {
    const order = a.pending
    let n = 0
    const d = w.rivals?.[order.id]
    const cash = a.cash
    if (validDelivery(w, a, order)) {
      while (n < order.count && acceptShipment(d, a, order.good)) n++
    }
    if (n) {
      d.lastReceipt = w.tick
      w.totals.sold += n
      w.totals.playerSales += n
    }
    note(
      w,
      n
        ? `卖给${byId(w, order.id).name}货仓${goods[order.good]} × ${n}，收到 ${a.cash - cash} G。`
        : '同行报价或余量已变，货物留在本团。',
      a,
    )
    a.busy = true
    delete a.pending
    return null
  }
  if (a.pending?.type === 'depot') {
    note(w, executeDepot(w, a, a.pending), a)
    a.busy = true
    delete a.pending
    return null
  }
  if (a.pending) {
    const { type, good, role } = a.pending
    const before = a.cash
    const ok = type === 'recruit' ? recruit(a, role) : trade(w.markets[a.pos], a, good, type)
    if (ok && type === 'recruit') a.units.at(-1).enlistedAt = w.tick
    if (ok && type === 'sell') {
      w.totals.sold++
      w.totals.playerSales++
    }
    const action =
      type === 'recruit' ? '招募' + roles[role].name : (type === 'buy' ? '买入' : '卖出') + goods[good]
    note(
      w,
      action +
        (ok ? '，资金变化 ' + (a.cash - before) + ' G。' : '未成交，检查现货、需求、人数与资金。'),
      a,
    )
    a.busy = ok || a.busy
    delete a.pending
    return null
  }
  if (a.rebuild) return rebuildTurn(w, a, work, note)
  if (a.errand) return marketTurn(w, a, note, work)
  const sale = sellSpoils(w, a, note)
  if (sale) return sale.goal
  const roster = manageRoster(w, a)
  if (roster) return roster.goal
  if (a.kind === 'guard' || a.kind === 'raider') {
    if (a.recovering) {
      const unit = towns[a.pos] && muster(a)
      if (unit) {
        a.busy = true
        note(w, a.name + '花 6 G 召回' + unit.name + '，参战 ' + unit.xp + ' 次。', a)
        return null
      }
      return work(w, a)
    }
  } else if (
    !a.shift &&
    (['watch', 'contract', 'patrol', 'trade', 'escort'].includes(a.mode) ||
      (a.mode === 'work' && a.recovering))
  ) {
    const wage = a.units.length
    if (a.cash >= wage * 6 || (a.mode === 'trade' && sum(a.cargo))) a.recovering = false
    else if (a.cash < wage * 4 && wage < 5) a.recovering = true
    if (a.recovering) return work(w, a)
  }
  if (a.kind === 'merchant' && a.mode === 'trade' && invest(w, a, note)) return null
  if (a.care && a.care !== 'continue') {
    const care = carePlan(w, a, note)
    if (care) {
      a.leg = null
      return care.goal
    }
  }
  if (a.kitMax && !a.kit && prepareKit(w, a, note)) return null
  considerSupply(w, a, note)
  if (a.mode === 'trade' || a.mode === 'supply' || a.errand) return marketTurn(w, a, note, work)
  if (a.mode === 'watch') return a.job.to
  if (a.mode === 'contract') {
    const best = rankPosts(w, a, w.tick)[0]
    if (!best) return work(w, a)
    a.bid = {
      pos: best.pos,
      reason: '每班 ' + best.offer.terms.pay + ' G，预计能遇 ' + best.incoming + ' 支商队。',
    }
    return best.pos
  }
  if (a.mode === 'work') return work(w, a)
  if (a.mode === 'move') return a.goal
  if (a.mode === 'hunt') return byId(w, a.job.id)?.pos
  if (a.mode === 'escort') return byId(w, a.job.id).pos
  if (a.mode === 'rest') return null
  if (a.mode === 'patrol' && a.kind === 'player') march.patrol = true
  if (relief && a.kind === 'player' && a.mode === 'patrol') {
    a.relief = relief
    w.totals.reliefTicks++
    return relief.pos
  }
  // Intercept laden raiders while they sort cargo. Signed watches stay put.
  if (a.mode === 'patrol' && a.kind === 'player' && a.bountyFirst) {
    const target = bestBounty(w, a, w.tick)
    if (target) {
      a.quarry = { id: target.id, issuedAt: w.bounties[target.id].issuedAt }
      return target.pos
    }
  }
  if (a.mode === 'patrol' && !a.cooldown) {
    const targets = w.actors.filter(
      (b) =>
        b.kind === 'raider' &&
        loaded(b) &&
        !towns[b.pos] &&
        distance[a.pos][b.pos] <= 3 + stats(a).scouts,
    )
    if (targets.length)
      return nearest(
        a.pos,
        targets.map((b) => b.pos),
      )
  }
  if (a.kind === 'guard' && a.mode === 'patrol' && w.guardContracts !== false) {
    a.bid = guardPost(w, a)
    if (a.bid) return a.bid.pos
  }
  const raiding = a.kind === 'raider'
  const view = 3 + stats(a).scouts
  if (raiding) {
    if (a.intent) return a.intent.pos
    if (a.ambush) return a.ambush
  } else {
    const marks = w.actors.filter(
      (b) =>
        b.kind === 'raider' &&
        !b.cooldown &&
        !(b.recovering && towns[b.pos]) &&
        ((!a.bountyFirst && rewardFor(w.bounties[b.id], a) > 0) || distance[a.pos][b.pos] <= view),
    )
    if (!a.cooldown && marks.length)
      return nearest(
        a.pos,
        marks.map((b) => b.pos),
      )
  }
  const circuit = raiding
    ? ['iron-pine-1', 'gray-iron-1', 'gray-wheat-1', 'gray-reed-1', 'gray-fort-2']
    : ['gray', 'iron', 'fort', 'wheat']
  if (a.waypoint == null) a.waypoint = circuit.indexOf(nearest(a.pos, circuit))
  if (a.pos === circuit[a.waypoint]) a.waypoint = (a.waypoint + 1) % circuit.length
  return circuit[a.waypoint]
}

function encounter(
  w,
  a,
  b,
  flank = false,
  contact = '遭遇',
  ally,
  defense,
  escorted,
  temporary,
  manualCoordination,
) {
  if (a.kind === 'raider' || a.cooldown || b.cooldown || (towns[b.pos] && towns[a.pos])) return
  if (!stats(a).ready || !stats(b).ready) return
  const before = stats(a).wounded
  const startCash = a.cash
  const pos = fieldPoint(a.pos, b.pos)
  const day = Math.ceil(w.tick / 4)
  const lonePower = ally && stats(b).power
  const cover = decideCover(w, defense, a, b, escorted, flank, pos, ally)
  const orders = cover?.commit ? { ...a, stance: 'press' } : a
  const joint = ally && jointPlan(orders, b, ally, pos, w.counter)
  const enemy = joint?.enemy ?? b
  const coordinated = joint?.coordination ?? manualCoordination
  const front = joint?.cut || joint?.coordination ? joint.front : a
  const deployed = joint?.coordination ? { ...orders, formation: coordinated.formation } : orders
  const trace =
    a.id === 'us'
      ? beginFight(w, deployed, enemy, pos, flank, contact, front === a ? null : front)
      : null
  if (trace && coordinated) {
    trace.record.coordination = coordinated
    const t = w.totals
    t.coordinated = (t.coordinated ?? 0) + 1
    if (coordinated.auto) t.autoCoordinated = (t.autoCoordinated ?? 0) + 1
    if (coordinated.both) t.pairedWins = (t.pairedWins ?? 0) + 1
  }
  if (temporary) trace.record.temporary = temporary
  if (cover) trace.record.convoy = cover
  const decisive =
    trace?.record.plan.outcome === 'win' && !flank && decisiveHire(orders, b, pos, ally, w.counter)
  if (trace?.record.plan.outcome === 'loss' && joint) {
    const lesson = nextRankPair(orders, b, ally, pos, w.counter)
    if (lesson) trace.record.pairGrowth = lesson
  }
  const opponents = trace?.record.plan.outcome === 'loss' && !flank ? structuredClone([b, ally]) : null
  const interception = flank && flankBattle(a, b, orders.stance, pos, day)
  const result = interception || battle(front, enemy, orders.stance, pos, day)
  const { winner } = result
  const assembly = joint ? settleJoint(w, a, b, ally, joint, pos, trace, winner, lonePower) : ''
  if (interception) {
    w.totals.flanks++
    if (winner === a.id) w.totals.flankWins++
  }
  const report =
    (coordinated?.auto ? '自动协同，' + coordinated.label + '。' : '') +
    (temporary ? '仅此战改用' + temporary + '。' : '') +
    (cover?.commit ? '为' + cover.name + '临时改用求胜。' : '') +
    assembly +
    (interception ? '一名卫士包抄封路，余部接敌。' : '') +
    (result.tactic ? terrainNames[terrainAt(pos)] + ' · ' : '') +
    result.report
  if (result.tactic && a.id === 'us') w.totals[result.tactic === 'line' ? 'lines' : 'screens']++
  if (!winner) {
    a.cooldown = 2
    a.breakaway = 1
    if (a.id === 'us') {
      w.totals.escapes++
      w.totals.injuries += stats(a).wounded - before
    }
    endFight(w, trace, a, enemy, report + ' 下刻用于脱离追兵。')
    note(w, report + ' 下刻用于脱离追兵。', a)
    return
  }
  w.totals.fights++
  if (a.kind === 'merchant') {
    w.totals.merchantFights++
    if (winner === b.id) w.totals.merchantLosses++
  }
  if (a.id === 'us') {
    if (before) {
      w.totals.woundedFights++
      if (winner === b.id) w.totals.woundedLosses++
    }
    if (winner === a.id) w.totals.capturedGold += a.cash - startCash
    else w.totals.lostGold += startCash - a.cash
    w.totals.injuries += stats(a).wounded - before
    if (winner === b.id) w.totals.losses++
  }
  a.busy = b.busy = true
  a.cooldown = winner === b.id ? 6 : 2
  b.cooldown = winner === a.id ? 8 : 3
  let extra = ''
  if (winner === a.id) {
    if (a.id === 'us') {
      if (decisive) {
        const u = a.units[decisive.index]
        u.decisiveAt = w.tick
        trace.record.decisive = decisive
        trace.record.us.ranks[decisive.index].decisive = true
        w.totals.decisiveHires = (w.totals.decisiveHires ?? 0) + 1
      }
      w.totals.playerWins++
      const terrain = creditTerrain(a, pos)
      if (terrain) {
        trace.record.unlocked = terrain
        note(w, terrainNames[terrain] + '首胜，已解锁该地形的自动布阵。', a)
      }
    }
    extra = settleBounty(w, a, b)
    if (result.tactic !== 'line') extra += reclaim(w, a, b)
  } else {
    const laden = loaded(a)
    if (laden) {
      w.raids ??= {}
      w.raids[towns[a.pos] ? b.pos : a.pos] = { tick: w.tick, name: a.name }
    }
    delay(w, a)
    extra = reportDefeat(w, a, b, pos)
    const beforeTheft = w.totals.merchantStolen
    extra += seize(w, a, b)
    if (laden && a.kind === 'merchant') {
      w.totals.merchantLoadedLosses++
      recordRoadOutcome(w, pos, a, b, 'loss', w.totals.merchantStolen - beforeTheft)
    }
  }
  if (opponents) trace.record.rematch = rematch(a, opponents[0], pos, opponents[1], w.counter)
  endFight(w, trace, a, enemy, report + extra)
  note(w, report + extra, a)
  return result
}

function delay(w, a) {
  if (!sum(a.cargo)) return
  a.stall = 2
  note(w, a.name + '重新捆货，接下来两刻不能继续赶路或交割。', a)
}

function finishHunt(w, p, q) {
  if (q.kind === 'raider' && q.cooldown && q.sorting && !towns[q.pos] && p.pos === q.pos) return
  p.mode = 'rest'
  p.job = p.goal = null
  note(w, '已接触' + q.name + '。', p)
}

// Preview only a scouted rally. Plan on a copy through the ordinary duty,
// payroll and route decisions. The previous goal may already be obsolete.
export function patrolPreview(w) {
  const a = byId(w, 'us')
  if (a?.mode !== 'patrol' || !lookout(w, a).joint) return null
  return prepareMarch(structuredClone(w)).pick
}

function prepareMarch(w) {
  // Read the same closed-tick snapshot as the player, before purchases or new orders.
  const player = byId(w, 'us')
  const relief =
    player?.mode === 'patrol' && player.reliefFirst ? rankRelief(w, player).find((r) => !r.reason) : null
  if (!w.accounts && w.tick % 4 === 0) closeAccounts(w, byId(w, 'us'))
  syncAutomation(w, player)
  w.tick++
  // Keep old local saves usable as new counters are added.
  for (const key of [
    'rebuildHires',
    'rebuildSpent',
    'rebuildTicks',
    'bountyReturned',
    'bountyExpired',
    'bountyShared',
    'woundedFights',
    'woundedLosses',
    'treatments',
    'herbSpent',
    'capturedGold',
    'lostGold',
    'spoilsIncome',
    'careTicks',
    'merchantFights',
    'merchantLosses',
    'rallies',
    'jointFights',
    'withdrawals',
    'driven',
    'flanks',
    'flankWins',
    'kits',
    'kitSpent',
    'lines',
    'screens',
    'playerRewards',
    'merchantSales',
    'threats',
    'crossThreats',
    'playerStops',
    'guardStops',
    'crossStops',
    'reliefStops',
    'reliefTicks',
    'merchantLoadedLosses',
    'merchantStolen',
    'stolen',
    'recovered',
    'fenced',
    'fenceIncome',
    'playerStolen',
    'playerRecovered',
    'packed',
    'fees',
    'contractPay',
    'guardPay',
    'guardForfeits',
    'contests',
    'wonContests',
    'forfeits',
    'blocks',
    'delays',
    'supplied',
    'supplyTicks',
    'detours',
    'waits',
    'losses',
    'injuries',
    'escapes',
  ])
    w.totals[key] ??= 0
  w.totals.bountyFunded ??=
    w.totals.rewards +
    w.totals.bountyReturned +
    Object.values(w.bounties).reduce((n, b) => n + b.amount, 0)
  if (player?.rebuild) w.totals.rebuildTicks++
  advanceBounties(w, note)
  const goals = {}
  const march = { patrol: false }
  const n = w.orderSize
  // All decisions use the same cooldown snapshot. A shift in who bids first
  // may affect goods and jobs but cannot make a target invisible.
  for (const a of w.actors) if (a.cooldown > 0) a.cooldown--
  for (const a of w.actors) {
    if (a.kind !== 'guard' && a.kind !== 'raider') continue
    if (a.recovering && towns[a.pos] && readyToReturn(a)) {
      a.recovering = false
      a.jobTown = null
      note(w, a.name + '已备足五日军饷，重返道路。', a)
    }
  }
  const waiting = new Set()
  const onErrand = new Set(w.actors.filter((a) => a.errand).map((a) => a.id))
  for (const a of w.actors) {
    if (a.tending) a.tending = false
    if (a.quarry) delete a.quarry
    if (a.relief) delete a.relief
    if (a.sorting > 0) {
      a.sorting--
      a.sortingAt = w.tick
      a.busy = true
      waiting.add(a.id)
    }
    if (a.breakaway > 0) {
      a.breakaway--
      a.busy = true
      waiting.add(a.id)
    }
    if (a.stall > 0) {
      a.stall--
      a.busy = true
      waiting.add(a.id)
      w.totals.delays++
    }
    if (!stats(a).ready) waiting.add(a.id)
    if (waiting.has(a.id)) continue
    if (a.packing > 0 && a.freight) {
      a.secured = { good: a.freight.good, count: Math.min(a.packing, a.cargo[a.freight.good]) }
      a.packing = 0
      a.busy = true
      waiting.add(a.id)
      w.totals.packed++
      note(w, '花一刻加固了 ' + a.secured.count + ' 份' + goods[a.freight.good] + '。', a)
      continue
    }
  }
  // Pre-move contact must not consume the first sorting tick just because
  // the target occurs later in the actor list.
  for (const a of w.actors) {
    if (a.mode === 'hunt' && !waiting.has(a.id)) {
      const target = byId(w, a.job.id)
      if (a.pos === target.pos) {
        if (target.kind === 'raider') {
          const group = meetingPlan(w, waiting)
          const companion =
            group?.target === a && [group.lead, group.ally].includes(target)
              ? target === group.lead
                ? group.ally
                : group.lead
              : null
          encounter(w, a, target, false, '追击', companion?.pos === target.pos ? companion : null)
        }
        if (target.sorting) waiting.add(target.id)
        finishHunt(w, a, target)
        waiting.add(a.id)
      }
    }
  }
  const pursuits = new Map()
  for (const a of w.actors) {
    if (a.mode === 'hunt' && !waiting.has(a.id)) pursuits.set(a.id, a.job.id)
    if (a.mode !== 'raid') continue
    a.intent = waiting.has(a.id) || loaded(a) ? null : raidTarget(w, a)
    a.ambush =
      loaded(a) || a.intent || a.cooldown || a.recovering || waiting.has(a.id) ? null : ambushPoint(w, a)
  }
  const joint = meetingPlan(w, waiting)
  const starts = new Map(w.actors.map((a) => [a.id, a.pos]))
  const view = observe(w)
  for (let i = 0; i < n; i++) {
    const a = w.actors.find((p) => p.priority === (i + w.tick - 1) % n)
    if (!a) continue
    goals[a.id] = waiting.has(a.id) ? null : (plan(w, a, relief, march) ?? null)
    if (!waiting.has(a.id)) a.goal = goals[a.id]
    if (a === player && w.lastRebuild?.tick === w.tick) waiting.add(a.id)
  }
  if (onErrand.has('us') || player?.errand) w.totals.supplyTicks++
  if (!onErrand.has('us')) holdDeparture(w, player, goals, waiting, note)
  // Resolve the leg after every company has planned. Keep a.goal as the destination.
  for (const a of w.actors) {
    if (waiting.has(a.id)) continue
    if (hasRouteChoice(a) && a.routing && a.routing !== 'fast')
      goals[a.id] = travelStep(w, a, a.goal, note)
    if (goals[a.id] && goals[a.id] !== a.pos) a.busy = true
  }

  // Follow even during a rest between battles. Only a ready escort can bill
  // the merchant or interpose. Protect the exact road step, not a nearby flag.
  const escorts = new Map()
  for (const a of w.actors) {
    if (
      a.mode !== 'escort' ||
      a.tending ||
      a.haul ||
      a.unloadedAt === w.tick ||
      a.recalledAt === w.tick ||
      a.equippedAt === w.tick ||
      onErrand.has(a.id) ||
      a.errand ||
      a.recovering ||
      waiting.has(a.id) ||
      !stats(a).ready
    )
      continue
    const m = byId(w, a.job.id)
    if (a.pos !== m.pos || escorts.has(m.id)) continue
    goals[a.id] = goals[m.id]
    a.goal = m.goal
    if (!goals[m.id] || goals[m.id] === a.pos) continue
    a.busy = true
    escorts.set(m.id, { a, m, start: m.pos, eligible: !a.cooldown })
  }

  if (joint) {
    w.totals.rallies++
    for (const band of [joint.lead, joint.ally]) {
      band.intent = band.ambush = null
      band.goal = goals[band.id] = joint.to
      band.busy = true
    }
    note(
      w,
      `${joint.lead.name}与${joint.ally.name}向${points[joint.to].name}会合，试图合击${joint.target.name}。`,
      joint.target,
    )
  }
  const pick = march.patrol ? patrolChoice(w, player, joint, goals, starts) : null
  return {
    patrolling: march.patrol,
    pick,
    player,
    goals,
    waiting,
    view,
    starts,
    joint,
    pursuits,
    escorts,
  }
}

export function tick(w) {
  const { patrolling, pick, player, goals, waiting, view, starts, joint, pursuits, escorts } =
    prepareMarch(w)
  redirectPatrol(w, player, pick, goals, note)
  const pinned = resolveWithdrawals(w, view, goals, waiting, note, joint)
  awardShifts(w, goals, waiting, note)
  const shifts = w.actors.filter((a) => a.shift)
  const present = new Set(shifts.filter((a) => staffed(a) && !waiting.has(a.id)))
  const failed = new Set()
  const contacts = advance(w.actors, goals)
  recordTraffic(w, starts, escorts)
  const enemyPairs = []
  for (const [x, y] of contacts) {
    const a = byId(w, x),
      b = byId(w, y)
    if (a.kind === 'raider' && b.kind !== 'raider') enemyPairs.push([b, a])
    if (b.kind === 'raider' && a.kind !== 'raider') enemyPairs.push([a, b])
    if (a.mode === 'hunt' && a.job.id === y) finishHunt(w, a, b)
    if (b.mode === 'hunt' && b.job.id === x) finishHunt(w, b, a)
  }
  const assistance = contactAlly(joint, enemyPairs)
  if (assistance) {
    // An escort interposes on its merchant's contact. Keep that pair in
    // the same lead/support order as the escort's own contact.
    const cart = [...escorts.values()].find((e) => e.a === joint.target)?.m
    for (const actor of [joint.target, cart]) {
      if (!actor) continue
      const index = (b) => enemyPairs.findIndex(([a, r]) => a === actor && r === b)
      const i = index(joint.ally),
        j = index(joint.lead)
      if (i >= 0 && i < j) [enemyPairs[i], enemyPairs[j]] = [enemyPairs[j], enemyPairs[i]]
    }
  }
  const defense = startDefense(w, enemyPairs, starts)
  // An escort gets first refusal. If it evades, the merchant keeps its
  // ordinary priority so guards on the same contact can still intervene.
  const paired = new Set([...escorts.values()].map((e) => e.a.id))
  if (escorts.size)
    for (const [m, enemy] of enemyPairs) {
      const e = escorts.get(m.id)
      if (!e?.eligible || enemy.cooldown || enemy.recovering) continue
      const result = encounter(
        w,
        e.a,
        enemy,
        false,
        '护送' + e.m.name,
        assistance?.(e.a, enemy),
        defense,
        m,
      )
      recordDefense(defense, e.a, enemy, result)
      if (result?.winner === e.a.id) w.totals.blocks++
      else {
        e.eligible = false
        if (result?.winner === enemy.id) delay(w, m)
      }
    }
  const priority = (a) => (present.has(a) ? 3 : onDuty(a) ? (a.mode === 'watch' ? 2 : 1) : 0)
  enemyPairs.sort(([a], [b]) => priority(b) - priority(a))
  for (const [ally, enemy] of enemyPairs) {
    if (paired.has(ally.id) || enemy.cooldown) continue
    if (enemy.recovering && !onDuty(ally) && pursuits.get(ally.id) !== enemy.id) continue
    const support = assistance?.(ally, enemy)
    const result = withOrders(pick, ally, enemy, support, (temporary, coordination) =>
      encounter(
        w,
        ally,
        enemy,
        ally === player && enemy === pinned,
        pursuits.get(ally.id) === enemy.id
          ? '追击'
          : ally.pos === enemy.pos
            ? '遭遇'
            : starts.get(ally.id) === enemy.pos && starts.get(enemy.id) === ally.pos
              ? '迎面拦截'
              : '野外交锋',
        support,
        defense,
        undefined,
        temporary,
        coordination,
      ),
    )
    recordDefense(defense, ally, enemy, result)
    if (ally.shift && (result?.winner === enemy.id || ally.breakaway)) failed.add(ally)
  }
  finishDefense(w, defense)
  resolveCover(w, player, starts, escorts)
  if (w.lastDefense?.tick === w.tick && w.battles?.[0]?.tick === w.tick)
    w.battles[0].defense = w.lastDefense.text
  for (const a of shifts) serveShift(w, a, present.has(a), failed.has(a), note)
  for (const { a, m, start, eligible } of escorts.values()) {
    if (!eligible || m.pos === start || m.pos !== a.pos || !sum(m.cargo) || m.cash < m.units.length + 2)
      continue
    m.cash -= 2
    a.cash += 2
    if (w.battles?.[0]?.tick === w.tick && w.battles[0].convoy?.id === m.id) w.battles[0].convoy.fee = 2
    w.totals.fees += 2
    note(w, m.name + '支付随车护卫费 2 G。', a)
  }
  for (const a of w.actors)
    if (a.mode === 'move' && a.pos === a.goal) {
      a.mode = 'rest'
      a.goal = null
      note(w, '抵达' + points[a.pos].name + '。', a)
    }
  if (w.tick % 4 === 0) {
    if (w.depots || w.rivals) settleDepots(w, note)
    produce(w.markets, w.tick / 4)
    if (w.rivals) reviewRivals(w, note)
    w.totals.forged += w.markets.iron.last.forged
    for (const m of Object.values(w.markets)) w.totals.missed += sum(m.last.shortage)
    w.worked = {}
    for (const a of w.actors) {
      const paid = upkeep(a, !a.busy, w.tick / 4)
      a.shortfall = a.units.length - paid
      const withdrawn = payrollResponse(a, paid)
      if (withdrawn) note(w, a.name + '连续两夜欠饷，' + withdrawn.name + '转入后备。', a)
      if (
        !a.shift &&
        (a.kind === 'guard' || a.kind === 'raider') &&
        (a.reserves.length || a.cash < a.units.length)
      ) {
        if (!a.recovering) note(w, a.name + '不足一日薪饷，回城筹钱。', a)
        a.recovering = true
        a.intent = a.ambush = null
      }
      if (a.kind === 'player' && paid < a.units.length)
        note(w, '薪饷不足，士气下降。可在聚落理货复业。', a)
      a.busy = false
    }
    closeAccounts(w, player)
  }
  if (player?.tending && !stats(player).wounded) {
    player.tending = false
    player.goal = null
    note(w, '伤员全部归队，下刻恢复原令。', player)
  }
  if (player?.quarry && w.bounties[player.quarry.id]?.issuedAt !== player.quarry.issuedAt)
    delete player.quarry
  afterLoss(w, player, note)
  if (pick?.change && (w.battles?.[0]?.tick !== w.tick || !w.battles[0].temporary)) w.missedStep = w.tick
  followPatrol(w, player, patrolling)
  finishAutomation(w, player)
  return w
}
