import { towns, points, route, advance } from './map.js'
import { createMarkets, goods, quote, trade, produce } from './market.js'
import { createCompany, stats, recruit, roles, battle, upkeep } from './company.js'

const locations = Object.keys(towns)
const kinds = Object.keys(goods)
const distance = Object.fromEntries(
  Object.keys(points).map((p) => [
    p,
    Object.fromEntries(Object.keys(points).map((q) => [q, route(p, q).length])),
  ]),
)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
const byId = (w, id) => w.actors.find((a) => a.id === id)
const nearest = (pos, ids) => ids.reduce((p, q) => (distance[pos][q] < distance[pos][p] ? q : p))
export const modes = {
  rest: '原地休整',
  trade: '自主跑商',
  patrol: '巡路讨赏',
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
    totals: { sold: 0, forged: 0, missed: 0, fights: 0, rewards: 0, playerSales: 0, playerWins: 0 },
  }
}

function note(w, text, actor) {
  w.log.unshift({ tick: w.tick, text, personal: actor?.id === 'us' })
  w.log.length = Math.min(60, w.log.length)
}

// Orders are replaceable until the next tick. No resource changes on preview.
export function command(w, cmd) {
  const a = byId(w, 'us')
  if (!a) return false
  const { type, to, good, role, id } = cmd
  if (type === 'stance' && ['guard', 'attack', 'avoid'].includes(cmd.value)) {
    a.stance = cmd.value
    return true
  }
  if (type === 'move' && !Object.hasOwn(points, to)) return false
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
    a.capacity -= roles[u.role].capacity
    a.units.splice(id, 1)
    note(w, '在' + towns[a.pos].name + '遣散一名' + u.name + '。', a)
    return true
  }
  if (type === 'supply' && (!Object.hasOwn(towns, to) || !Object.hasOwn(goods, good))) return false
  if (['buy', 'sell', 'recruit'].includes(type)) {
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
  a.recovering = false
  a.jobTown = null
  a.goal = type === 'move' ? to : null
  a.job = type === 'supply' ? { to, good } : ['hunt', 'escort'].includes(type) ? { id } : null
  return true
}

// A notice describes current demand. No seller can reserve the same funds twice.
export function requests(w) {
  const out = []
  for (const to of locations) {
    const m = w.markets[to]
    for (const good of kinds) {
      const gap = m.target[good] - m.stock[good]
      const price = quote(m, good).sell
      if (gap > 0 && m.cash >= price) out.push({ to, good, gap, price, urgency: gap / m.target[good] })
    }
  }
  return out.sort((a, b) => b.urgency - a.urgency || b.gap - a.gap)
}

// Quote marginal units on scratch stock. No income until an actual buyer accepts.
function offer(w, a, job) {
  const loaded = sum(a.cargo) > 0
  let best = null
  for (const good of job ? [job.good] : kinds) {
    if (loaded && !a.cargo[good]) continue
    for (const from of loaded ? [a.pos] : locations) {
      const seller = w.markets[from]
      if (!loaded && seller.stock[good] <= seller.target[good]) continue
      const available = loaded
        ? a.cargo[good]
        : Math.min(a.capacity, seller.stock[good] - seller.target[good])
      for (const to of job ? [job.to] : locations) {
        if (!loaded && to === from) continue
        const buyer = w.markets[to]
        const n = Math.min(buyer.target[good] - buyer.stock[good], available)
        if (n <= 0) continue
        const length = distance[a.pos][from] + distance[from][to] + (loaded ? 1 : 2)
        let cost = 0,
          revenue = 0
        for (let i = 0; i < n; i++) {
          const ask = loaded
            ? 0
            : quote({ target: seller.target, stock: { [good]: seller.stock[good] - i } }, good).buy
          const bid = quote(
            { target: buyer.target, stock: { [good]: buyer.stock[good] + i } },
            good,
          ).sell
          if (
            bid <= ask ||
            revenue + bid > buyer.cash ||
            (!loaded && cost + ask + Math.ceil(length / 4) * a.units.length > a.cash)
          )
            break
          cost += ask
          revenue += bid
          const score = (revenue - cost) / length
          if (!best || score > best.score)
            best = { from, to, good, count: i + 1, score, cost, revenue, loaded, length }
        }
      }
    }
  }
  return best
}

export function proposal(w, a, job = null) {
  return offer(w, a, job)
}

function work(w, a) {
  if (a.recovering && a.jobTown && a.pos !== a.jobTown) return a.jobTown
  a.jobTown = null
  if (!towns[a.pos]) return nearest(a.pos, locations)
  const m = w.markets[a.pos]
  if (!w.worked[a.pos] && m.cash >= 5) {
    w.worked[a.pos] = true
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

function marketTurn(w, a) {
  const job = a.mode === 'supply' ? a.job : null
  if (a.goal && a.goal !== a.pos && !towns[a.pos]) return a.goal
  const deal = offer(w, a, job)
  if (!deal) {
    if (job) {
      note(w, '没有可成交的' + goods[job.good] + '订单，货物保留。', a)
      a.mode = 'rest'
      a.job = null
      return null
    }
    return work(w, a)
  }
  const { from, to, good, count, loaded } = deal
  const target = loaded ? to : from
  if (a.pos !== target) return target
  const start = a.cash
  let moved = 0
  while (moved < count && trade(w.markets[target], a, good, loaded ? 'sell' : 'buy')) moved++
  a.busy = true
  if (loaded) {
    w.totals.sold += moved
    if (a.id === 'us') w.totals.playerSales += moved
    if (job) {
      a.mode = 'rest'
      a.job = null
    }
  }
  note(
    w,
    a.name +
      '在' +
      towns[target].name +
      (loaded ? '交付' : '购入') +
      moved +
      '份' +
      goods[good] +
      '，' +
      (loaded ? '+' : '−') +
      Math.abs(a.cash - start) +
      ' G。',
    a,
  )
  return null
}

function plan(w, a) {
  if (!stats(a).ready) return null
  if (a.pending) {
    const { type, good, role } = a.pending
    const before = a.cash
    const ok = type === 'recruit' ? recruit(a, role) : trade(w.markets[a.pos], a, good, type)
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
  if (a.mode === 'patrol' || a.mode === 'trade' || a.mode === 'escort') {
    const wage = a.units.length
    if (a.cash >= wage * 6 || (a.mode === 'trade' && sum(a.cargo))) a.recovering = false
    else if (a.cash < wage * 4 && wage < 5) a.recovering = true
    if (a.recovering) return work(w, a)
  }
  if (a.mode === 'trade' || a.mode === 'supply') return marketTurn(w, a)
  if (a.mode === 'work') return work(w, a)
  if (a.mode === 'move') return a.goal
  if (a.mode === 'hunt') return byId(w, a.job.id)?.pos
  if (a.mode === 'escort') return byId(w, a.job.id).pos
  if (a.mode === 'rest') return null
  const raiding = a.kind === 'raider'
  const view = 3 + stats(a).scouts
  const marks = w.actors.filter((b) => {
    if (raiding)
      return (
        !b.cooldown &&
        ['merchant', 'player'].includes(b.kind) &&
        !towns[b.pos] &&
        distance[a.pos][b.pos] <= view
      )
    return b.kind === 'raider' && !b.cooldown && (w.bounties[b.id] || distance[a.pos][b.pos] <= view)
  })
  if (!a.cooldown && marks.length)
    return nearest(
      a.pos,
      marks.map((b) => b.pos),
    )
  const circuit = raiding
    ? ['iron-pine-1', 'gray-iron-1', 'gray-wheat-1', 'gray-reed-1', 'gray-fort-2']
    : ['gray', 'iron', 'fort', 'wheat']
  if (a.waypoint == null) a.waypoint = circuit.indexOf(nearest(a.pos, circuit))
  if (a.pos === circuit[a.waypoint]) a.waypoint = (a.waypoint + 1) % circuit.length
  return circuit[a.waypoint]
}

function encounter(w, a, b) {
  if (a.kind === 'raider' || a.cooldown || b.cooldown || (towns[b.pos] && towns[a.pos])) return
  const { winner, report } = battle(a, b, a.stance)
  if (!winner) {
    a.cooldown = 2
    note(w, report, a)
    return
  }
  w.totals.fights++
  a.busy = b.busy = true
  a.cooldown = winner === b.id ? 6 : 2
  b.cooldown = winner === a.id ? 8 : 3
  let extra = ''
  if (winner === a.id) {
    if (a.id === 'us') w.totals.playerWins++
    if (w.bounties[b.id]) {
      const { amount } = w.bounties[b.id]
      a.cash += amount
      delete w.bounties[b.id]
      w.totals.rewards += amount
      extra = ' 领赏 ' + amount + ' G。'
    }
  } else if (!w.bounties[b.id]) {
    const source = nearest(a.pos, locations)
    if (w.markets[source].cash >= 18) {
      w.markets[source].cash -= 18
      w.bounties[b.id] = { source, amount: 18 }
      extra = ' ' + towns[source].name + '悬赏 18 G。'
    }
  }
  note(w, report + extra, a)
}

export function tick(w) {
  w.tick++
  const goals = {}
  const n = w.orderSize
  // Rotate priority for competing claims. All targets use pre-movement positions.
  for (let i = 0; i < n; i++) {
    const a = w.actors.find((p) => p.priority === (i + w.tick - 1) % n)
    if (!a) continue
    if (a.cooldown) a.cooldown--
    a.goal = goals[a.id] = plan(w, a) ?? null
    if (a.goal && a.goal !== a.pos) a.busy = true
  }
  // A company that has caught up can follow the actual route of a merchant.
  // At most one escort gets a fee for the same loaded step.
  const protectedBy = new Map()
  for (const a of w.actors) {
    if (a.mode !== 'escort' || a.recovering || !stats(a).ready) continue
    const merchant = byId(w, a.job.id)
    if (a.pos !== merchant.pos || protectedBy.has(merchant.id)) continue
    goals[a.id] = a.goal = merchant.goal
    if (!merchant.goal || merchant.goal === merchant.pos) continue
    protectedBy.set(merchant.id, a)
    a.busy = true
    if (sum(merchant.cargo) > 0 && merchant.cash >= merchant.units.length + 2) {
      merchant.cash -= 2
      a.cash += 2
      note(w, merchant.name + '支付随车护卫费 2 G。', a)
    }
  }
  const contacts = advance(w.actors, goals)
  contacts.sort(
    (x, y) =>
      Number(y.some((id) => byId(w, id).mode === 'escort')) -
      Number(x.some((id) => byId(w, id).mode === 'escort')),
  )
  for (const [x, y] of contacts) {
    const a = byId(w, x),
      b = byId(w, y)
    const resolve = (ally, enemy) => {
      const shield = protectedBy.get(ally.id)
      if (shield && !shield.cooldown) encounter(w, shield, enemy)
      else encounter(w, ally, enemy)
    }
    if (a.kind === 'raider') resolve(b, a)
    else if (b.kind === 'raider') resolve(a, b)
    for (const [p, q] of [
      [a, b],
      [b, a],
    ])
      if (p.mode === 'hunt' && p.job.id === q.id) {
        p.mode = 'rest'
        p.job = p.goal = null
        note(w, '已接触' + q.name + '。', p)
      }
  }
  for (const a of w.actors)
    if (a.mode === 'move' && a.pos === a.goal) {
      a.mode = 'rest'
      a.goal = null
      note(w, '抵达' + points[a.pos].name + '。', a)
    }
  if (w.tick % 4 === 0) {
    produce(w.markets, w.tick / 4)
    w.totals.forged += w.markets.iron.last.forged
    for (const m of Object.values(w.markets)) w.totals.missed += sum(m.last.shortage)
    w.worked = {}
    for (const a of w.actors) {
      const paid = upkeep(a, !a.busy)
      if (a.kind === 'player' && paid < a.units.length)
        note(w, '薪饷不足，士气下降。可在聚落理货复业。', a)
      a.busy = false
    }
  }
  return w
}
