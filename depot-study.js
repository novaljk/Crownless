// 本地代购能否赚回开仓费，并把货留到断供时？每处对照都走同一条路，少投钱但不少花时间。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { goods } from './src/market.js'
import { towns } from './src/map.js'
import { opening } from './src/depot.js'

const days = Number(process.argv[2] ?? 365)
assert(Number.isInteger(days) && days >= 2 && Number.isSafeInteger(days * 4), '至少模拟两天')
const sites = { iron: 'grain', pine: 'tools', elm: 'grain', gray: 'grain' }
const keys = Object.keys(goods)
const deposit = 40

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻指令被拒绝 ${JSON.stringify(cmd)}`)
}

function inventory(w) {
  const totals = Object.fromEntries(keys.map((g) => [g, 0]))
  function add(stock, id, capacity = Infinity) {
    let load = 0
    for (const g of keys) {
      const n = stock[g]
      assert(Number.isSafeInteger(n) && n >= 0, `第 ${w.tick} 刻 ${id} 的${goods[g]}异常`)
      totals[g] += n
      load += n
    }
    assert(load <= capacity, `第 ${w.tick} 刻 ${id} 超载`)
  }
  for (const [id, m] of Object.entries(w.markets)) {
    assert(Number.isSafeInteger(m.cash) && m.cash >= 0, `第 ${w.tick} 刻 ${id} 市场余额异常`)
    add(m.stock, id)
  }
  for (const a of w.actors) add(a.cargo, a.id, a.capacity)
  for (const d of Object.values(w.rivals ?? {})) add(d.cargo, d.owner, d.capacity)
  for (const [id, d] of Object.entries(w.depots ?? {})) add(d.cargo, id, d.capacity)
  return totals
}

function checkDepot(d, good, funded, bid, floor, time) {
  assert.equal(d.capacity, 8)
  assert.equal(d.good, good)
  for (const k of ['cash', 'bought', 'spent', 'sold', 'earned'])
    assert(Number.isSafeInteger(d[k]) && d[k] >= 0, `第 ${time} 刻仓库 ${k} 异常`)
  assert.equal(d.cash, funded + d.earned - d.spent - d.collected, `第 ${time} 刻仓款不符`)
  assert.equal(d.spent, d.bought * bid, `第 ${time} 刻未按固定价收货`)
  assert(d.earned >= d.sold * floor, `第 ${time} 刻仓库销售低于底价`)
  for (const g of keys)
    assert.equal(d.cargo[g], g === good ? d.bought - d.sold : 0, `第 ${time} 刻仓内${goods[g]}不符`)
}

function run(to, bid, floor, keep = 0, delay = 0) {
  const w = createWorld()
  const good = sites[to]
  const invest = bid !== undefined
  if (!to) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const expected = inventory(w)
  const gaps = Object.fromEntries(Object.keys(sites).map((id) => [id, 0]))
  let funded = 0,
    furnace = 0,
    start = null,
    deliveries = 0
  if (player) {
    order(w, { type: 'stance', value: 'adaptive' })
    if (player.pos !== to) order(w, { type: 'move', to })
  }
  while (w.tick < days * 4) {
    if (player && player.pos === to && start === null && w.tick >= delay) start = w.tick
    if (start !== null) {
      const elapsed = w.tick - start
      if (elapsed === 0) {
        if (invest) order(w, { type: 'depot', to, action: 'open', good })
        else order(w, { type: 'rest' })
      } else if (elapsed === 1 && invest) {
        order(w, { type: 'depot', to, action: 'fund' })
        funded = deposit
      } else if (elapsed === 2) {
        if (invest) {
          order(w, { type: 'depot', to, action: 'policy', good, bid, floor, keep })
          assert.equal(w.depots[to].bid, bid)
          assert.equal(w.depots[to].floor, floor)
        }
        order(w, { type: 'trade' })
      }
    }
    // 送货占用当刻。只计原本就在仓点、且持有指定货物的自治商队。
    const prior = w.depots?.[to]
    const priorCollected = prior?.collected ?? 0
    const bought = prior?.bought ?? 0
    const sold = prior?.sold ?? 0
    const earned = prior?.earned ?? 0
    const carriers = prior
      ? w.actors
          .filter((a) => a.kind === 'merchant' && a.pos === to && a.cargo[good])
          .map((a) => ({ a, before: a.cargo[good] }))
      : []
    tick(w)
    if (w.depots?.[to]?.collected > priorCollected) {
      assert.equal(w.tick % 4, 0)
      assert.equal(player.pos, to)
      assert.equal(w.depots[to].cash, keep)
    }
    const stock = inventory(w)
    if (invest && start !== null) {
      const d = w.depots?.[to]
      assert(d, `第 ${w.tick} 刻开仓未生效`)
      checkDepot(d, good, funded, bid, floor, w.tick)
      if (d.bought > bought) {
        const unloaded = carriers.reduce(
          (n, { a, before }) => n + Math.max(0, before - a.cargo[good]),
          0,
        )
        assert(d.bought - bought <= unloaded, `第 ${w.tick} 刻仓库进货超过当地商队卸货`)
        deliveries++
      }
      if (d.sold > sold) {
        assert.equal(w.tick % 4, 0, '仓库在日结前提前出售')
        assert(d.earned - earned >= floor * (d.sold - sold), '某批未达到最低售价')
      }
    }
    if (w.tick % 4 === 0) {
      if (w.markets.iron.last.forged) furnace++
      for (const [id, m] of Object.entries(w.markets)) {
        assert.equal(m.last.day, w.tick / 4)
        if (sites[id]) gaps[id] += m.last.shortage[sites[id]]
        for (const g of keys) expected[g] += m.last.produced[g] - m.last.consumed[g]
      }
    }
    for (const g of keys)
      assert.equal(stock[g], expected[g], `第 ${w.tick} 刻 ${to ?? '无玩家'} ${goods[g]}总量不符`)
  }
  if (player) assert(start !== null && start + 2 < w.tick, '模拟结束时尚未开跑')
  const d = w.depots?.[to]
  return {
    仓点: to ? towns[to].name + goods[good] : '无玩家',
    自动取款: d?.collected,
    进出价: invest ? bid + '/' + floor : '—',
    到货刻数: deliveries,
    购: d?.bought,
    售: d?.sold,
    支出: d?.spent,
    回款: d?.earned,
    余货: d?.cargo[good],
    仓款: d?.cash,
    已售扣建仓: d ? d.earned - d.sold * bid - opening : null,
    开跑刻: player ? start + 3 : null,
    本团余钱: player?.cash ?? null,
    交货: player ? w.totals.playerSales : null,
    当地缺货: gaps[to] ?? null,
    全境缺货: w.totals.missed,
    开炉日: furnace,
    gaps,
  }
}

const absent = run()
const rows = [absent]
for (const [to, good] of Object.entries(sites)) {
  const control = run(to)
  rows.push(control)
  const prices =
    good === 'grain'
      ? [
          [7, 10],
          [9, 11],
          [11, 12],
        ]
      : [
          [14, 17],
          [16, 18],
          [18, 19],
        ]
  for (const [bid, floor] of prices) {
    const row = run(to, bid, floor)
    assert.equal(row.开跑刻, control.开跑刻)
    row.合计现金差 = row.本团余钱 + row.仓款 - control.本团余钱
    rows.push(row)
  }
}

console.log(
  `第 ${days} 日夜末 · 应变三人队 · 开仓 ${opening} 金，存入 ${deposit} 金，未取款。进出价为代购价/最低售价。`,
)
console.log('已售扣建仓 = 回款 − 售出件数 × 代购价 − 开仓费。未售货物仍在仓内。')
console.table(
  rows.filter((r) => r.仓款 !== undefined),
  ['仓点', '进出价', '到货刻数', '购', '售', '支出', '回款', '余货', '仓款', '已售扣建仓'],
)
console.log('同地对照闲置两刻后跑商。合计现金差含本团和仓款，相对同地对照，不折现货物。')
console.log(
  '无玩家的当地缺货',
  Object.entries(sites)
    .map(([id, g]) => towns[id].name + goods[g] + ' ' + absent.gaps[id])
    .join('，'),
)
console.table(rows, [
  '仓点',
  '进出价',
  '开跑刻',
  '本团余钱',
  '合计现金差',
  '交货',
  '当地缺货',
  '全境缺货',
  '开炉日',
])

if (process.argv.includes('--offsets')) {
  assert(days >= 3, '延后对照至少三天')
  console.log('灰石粮仓 9/11 · 对照、全留仓和同城过夜留仓 40 G。三组同一时刻开跑。')
  console.table(
    Array.from({ length: 8 }, (_, delay) => {
      const control = run('gray', undefined, undefined, 0, delay)
      const saved = run('gray', 9, 11, 0, delay)
      const pickup = run('gray', 9, 11, 40, delay)
      return {
        延后: delay,
        不开仓: control.本团余钱,
        全留仓合计: saved.本团余钱 + saved.仓款,
        取款后合计: pickup.本团余钱 + pickup.仓款,
        自动取款: pickup.自动取款,
        期末仓款: pickup.仓款,
        全留仓销量: saved.售,
        取款后销量: pickup.售,
        不开仓缺货: control.当地缺货,
        全留仓缺货: saved.当地缺货,
        取款后缺货: pickup.当地缺货,
      }
    }),
  )
}
