// 让投仓与否、同行是否参与、出发时机分别变化。所有队伍都靠自身现金经营。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { opening } from './src/depot.js'
import { goods } from './src/market.js'
import { towns } from './src/map.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => arg !== '--offsets') ?? 365)
assert(
  Number.isInteger(days) && days >= (offsets ? 3 : 1) && Number.isSafeInteger(days * 4),
  '请输入正整数天数，延后对照至少三天',
)
const keys = Object.keys(goods)
const prices = { '7/10': [7, 10], '9/11': [9, 11], '11/12': [11, 12] }
const cache = new Map()

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻拒绝指令 ${JSON.stringify(cmd)}`)
}

// 资金转入、提取不算盈亏。商品从商队进仓、再出售给市场，只能各记一次。
function inventory(w, deposit) {
  const total = Object.fromEntries(keys.map((g) => [g, 0]))
  function count(stock, capacity, name) {
    let load = 0
    for (const g of keys) {
      assert(
        Number.isSafeInteger(stock[g]) && stock[g] >= 0,
        `第 ${w.tick} 刻 ${name} 的${goods[g]}异常`,
      )
      total[g] += stock[g]
      load += stock[g]
    }
    assert(load <= capacity, `第 ${w.tick} 刻 ${name} 超载`)
  }
  function warehouse(d, funded, name) {
    count(d.cargo, d.capacity, name)
    for (const value of [funded, d.cash, d.bought, d.sold, d.spent, d.earned, d.collected])
      assert(Number.isSafeInteger(value) && value >= 0, `第 ${w.tick} 刻 ${name} 仓账数值异常`)
    assert.equal(d.cash, funded + d.earned - d.spent - d.collected, `第 ${w.tick} 刻 ${name} 仓款不符`)
    for (const g of keys)
      assert.equal(d.cargo[g], d.good === g ? d.bought - d.sold : 0, `第 ${w.tick} 刻 ${name} 库存不符`)
  }
  for (const [id, m] of Object.entries(w.markets)) {
    assert(Number.isSafeInteger(m.cash) && m.cash >= 0, `第 ${w.tick} 刻 ${id} 市场余额异常`)
    count(m.stock, Infinity, id)
  }
  for (const a of w.actors) {
    assert(Number.isSafeInteger(a.cash) && a.cash >= 0, `第 ${w.tick} 刻 ${a.name} 余额异常`)
    count(a.cargo, a.capacity, a.name)
  }
  for (const [id, d] of Object.entries(w.depots ?? {})) warehouse(d, deposit, id)
  for (const [id, d] of Object.entries(w.rivals ?? {})) {
    assert.equal(d.owner, id)
    assert(w.actors.some((a) => a.id === id && a.kind === 'merchant'))
    assert(towns[d.to] && d.openedAt <= w.tick)
    warehouse(d, d.funded, id)
    assert(Number.isSafeInteger(d.fromPlayer) && d.fromPlayer >= 0 && d.fromPlayer <= d.bought)
    assert(Number.isSafeInteger(d.paidPlayer) && d.paidPlayer >= 0 && d.paidPlayer <= d.spent)
  }
  return total
}

function run(mode, enabled, delay = 0) {
  const key = [mode, enabled, delay].join('/')
  if (cache.has(key)) return cache.get(key)
  const w = createWorld()
  if (!enabled) w.investment = false
  if (mode === '无玩家') w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const expected = inventory(w, 0)
  const policy = prices[mode]
  const depot = { type: 'depot', to: 'gray', good: 'grain' }
  let deposit = 0,
    shortage = 0
  if (player) order(w, { type: 'stance', value: 'adaptive' })
  while (w.tick < 4 * days) {
    const elapsed = w.tick - delay
    if (player && elapsed === 0) {
      if (mode === '直接跑商') order(w, { type: 'trade' })
      else if (policy) order(w, { ...depot, action: 'open' })
      else order(w, { type: 'rest' })
    }
    if (policy && elapsed === 1) {
      order(w, { ...depot, action: 'fund' })
      deposit = 40
    }
    if (player && mode !== '直接跑商' && elapsed === 2) {
      if (policy) {
        const [bid, floor] = policy
        order(w, { ...depot, action: 'policy', bid, floor, keep: 0 })
        assert.equal(w.depots.gray.bid, bid)
        assert.equal(w.depots.gray.floor, floor)
      }
      order(w, { type: 'trade' })
    }
    tick(w)
    if (policy && elapsed >= 0) assert(w.depots?.gray, '开仓未完成')
    if (!enabled) assert.equal(Object.keys(w.rivals ?? {}).length, 0, '禁投时出现同行仓')
    const actual = inventory(w, deposit)
    if (w.tick % 4 === 0) {
      shortage += w.markets.gray.last.shortage.grain
      for (const { last } of Object.values(w.markets)) {
        assert.equal(last.day, w.tick / 4)
        for (const g of keys) expected[g] += last.produced[g] - last.consumed[g]
      }
    }
    for (const g of keys)
      assert.equal(actual[g], expected[g], `${key} 第 ${w.tick} 刻${goods[g]}总量不符`)
  }

  const d = w.depots?.gray
  let delivered = 0,
    receipts = 0
  const merchants = w.actors
    .filter((a) => a.kind === 'merchant')
    .map((a) => {
      const r = w.rivals?.[a.id]
      delivered += r?.fromPlayer ?? 0
      receipts += r?.paidPlayer ?? 0
      return {
        情形: mode,
        同行: a.name,
        设仓: r ? towns[r.to].name + goods[r.good] : '未开',
        开仓刻: r?.openedAt ?? null,
        末收售价: r ? r.bid + '/' + r.floor : null,
        注资: r?.funded ?? 0,
        购: r?.bought ?? 0,
        售: r?.sold ?? 0,
        仓款: r?.cash ?? 0,
        已提: r?.collected ?? 0,
        随队余钱: a.cash,
        合计: a.cash + (r?.cash ?? 0),
      }
    })
  if (!player) assert.equal(delivered + receipts, 0)
  const row = {
    情形: mode,
    同行开仓: enabled ? '默认' : '禁止',
    本团余钱: player?.cash ?? null,
    仓款: d?.cash ?? null,
    合计: player ? player.cash + (d?.cash ?? 0) : null,
    交同行仓: delivered,
    收同行款: receipts,
    自仓购: d?.bought ?? null,
    自仓售: d?.sold ?? null,
    自仓收益: d ? d.earned - d.sold * d.bid - opening : null,
    灰石缺粮: shortage,
    全境缺货: w.totals.missed,
  }
  const competitors = Object.values(w.rivals ?? {}).filter((r) => r.to === 'gray' && r.good === 'grain')
  const result = { row, merchants, competitors: competitors.length }
  cache.set(key, result)
  return result
}

const rows = [],
  merchants = []
for (const mode of ['无玩家', '直接跑商', '等两刻', ...Object.keys(prices)]) {
  const base = run(mode, false)
  const active = run(mode, true)
  rows.push(base.row, active.row)
  active.merchants.forEach((m, i) => merchants.push({ ...m, 禁投余钱: base.merchants[i].合计 }))
}
console.log(`第 ${days} 日夜末 · 应变三人队。灰石粮仓存 40 金，不取款。等两刻组与投资组同时出发。`)
console.log('本团合计只计随队现金与仓款。自仓收益为售出毛利扣建仓费。交同行仓按件，收同行款按金。')
console.table(rows)
console.log('同行合计为随队与仓内现金，已提金额不重复相加。禁投余钱取相同玩家行动下的同行对照。')
console.table(merchants)

if (offsets) {
  console.log('灰石粮仓 9/11 与不投资同时开跑。两组均先等指定刻数，再用两刻建仓存款或休整。')
  const results = []
  for (let delay = 0; delay < 8; delay++) {
    for (const enabled of [false, true]) {
      const base = run('等两刻', enabled, delay).row
      const { row: active, competitors } = run('9/11', enabled, delay)
      results.push({
        延后: delay,
        同行开仓: active.同行开仓,
        不投资: base.合计,
        建仓合计: active.合计,
        现金差: active.合计 - base.合计,
        同行粮仓: competitors,
        自仓售: active.自仓售,
        自仓收益: active.自仓收益,
        对照缺粮: base.灰石缺粮,
        建仓缺粮: active.灰石缺粮,
        对照全境缺货: base.全境缺货,
        建仓全境缺货: active.全境缺货,
      })
    }
  }
  console.table(results)
  for (const setting of ['禁止', '默认']) {
    const cases = results.filter((r) => r.同行开仓 === setting)
    const change = cases.map((r) => r.现金差)
    const higher = change.filter((n) => n > 0).length
    console.log(
      `同行开仓${setting} · 建仓现金更高 ${higher}/8，差额范围 ${Math.min(...change)} 至 ${Math.max(...change)} 金。`,
    )
  }
}
