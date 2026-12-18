// 同一开局、同一天结束。商队交货是转手量，居民实耗与炉料消耗才从世界库存扣除。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { createClock, configure, sync } from './src/clock.js'
import { goods } from './src/market.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 365)
assert(
  Number.isSafeInteger(days * 4) && Number.isInteger(days) && days >= (offsets ? 2 : 1),
  '请输入正整数天数，延后七刻至少需要两天',
)
const rules = [
  ['不保供'],
  ['铁溪粮≤2', { to: 'iron', good: 'grain', limit: 2 }],
  ['全境粮', { policy: 'needs', good: 'grain' }],
  ['全境四货', { policy: 'needs', good: 'all' }],
]
const kinds = Object.keys(goods)
const zero = () => Object.fromEntries(kinds.map((g) => [g, 0]))
const sum = (q) => Object.values(q).reduce((x, y) => x + y, 0)

function inventory(w) {
  const market = zero(),
    depot = zero(),
    cargo = zero()
  function count(row, owner, stock) {
    assert(Number.isSafeInteger(owner.cash) && owner.cash >= 0)
    if (owner.capacity !== undefined) assert(sum(stock) <= owner.capacity)
    for (const g of kinds) {
      assert(Number.isSafeInteger(stock[g]) && stock[g] >= 0)
      row[g] += stock[g]
    }
  }
  for (const m of Object.values(w.markets)) count(market, m, m.stock)
  for (const a of w.actors) count(cargo, a, a.cargo)
  for (const stores of [w.depots, w.rivals])
    for (const d of Object.values(stores ?? {})) count(depot, d, d.cargo)
  const total = zero()
  for (const g of kinds) total[g] = market[g] + depot[g] + cargo[g]
  return { market, depot, cargo, total }
}

function ledger(w) {
  const start = inventory(w).total
  const sales = zero(),
    stored = zero(),
    output = zero()
  const eaten = zero(),
    missed = zero(),
    fuel = zero(),
    shortage = zero()
  const merchants = w.actors.filter((a) => a.kind === 'merchant')
  let forged = 0,
    idle = 0,
    full = 0,
    end
  function check() {
    const tag = '第 ' + w.tick + ' 刻'
    const t = w.totals
    // 入仓是交货的子集。仓主日后卖给市场不会再记作商队交货。
    for (const { tick, text } of w.log) {
      if (tick !== w.tick) break
      const sale = text.match(/交付(\d+)份(\S{2})(?:（入仓 (\d+) 件）)?/)
      if (!sale || !merchants.some((a) => text.startsWith(a.name + '在'))) continue
      const g = kinds.find((k) => goods[k] === sale[2])
      sales[g] += Number(sale[1])
      stored[g] += Number(sale[3] ?? 0)
      assert(stored[g] <= sales[g], tag)
    }
    assert.equal(sum(sales), t.merchantSales, tag)
    if (w.tick % 4 === 0) {
      for (const [id, { last, stock, target }] of Object.entries(w.markets)) {
        assert.equal(last.day, w.tick / 4)
        for (const g of kinds) {
          output[g] += last.produced[g]
          const input = id === 'iron' && (g === 'grain' || g === 'coal')
          const use = input ? fuel : eaten
          const gap = input ? shortage : missed
          use[g] += last.consumed[g]
          gap[g] += last.shortage[g]
        }
        if (id !== 'iron') continue
        // 一天可能缺两种原料，只算一个停工日。用生产前的工具存量判断能否容纳两件新工具。
        if (last.forged) forged++
        else if (stock.tools + 2 > 3 * target.tools) full++
        else {
          assert(last.shortage.grain || last.shortage.coal, tag)
          idle++
        }
      }
      assert.equal(forged + idle + full, w.tick / 4, tag)
      assert.equal(forged * 2, output.tools, tag)
      assert.equal(fuel.grain, forged, tag)
      assert.equal(fuel.coal, forged, tag)
    }
    assert.equal(sum(missed) + sum(shortage), t.missed, tag)
    end = inventory(w)
    for (const g of kinds) {
      // 两个策略都不开器械和购药。若将来主动使用物资，也要核销。
      const extra = g === 'tools' ? t.kits : g === 'herb' ? t.treatments : 0
      assert.equal(end.total[g], start[g] + output[g] - eaten[g] - fuel[g] - extra, tag + goods[g])
    }
  }
  function summary() {
    return {
      supply: kinds.map((g) => ({
        货物: goods[g],
        商交: sales[g],
        入仓: stored[g],
        期初: start[g],
        产出: output[g],
        居民耗: eaten[g],
        炉耗: fuel[g],
        居民缺: missed[g],
        炉缺: shortage[g],
        市存: end.market[g],
        仓存: end.depot[g],
        队存: end.cargo[g],
      })),
      row: {
        居民缺: sum(missed),
        其中缺粮: missed.grain,
        炉缺件: sum(shortage),
        开炉日: forged,
        缺料日: idle,
        炉满日: full,
      },
    }
  }
  return { check, summary }
}

function study(mode, [name, rule] = rules[0], delay = 0) {
  const w = createWorld()
  if (!mode) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const escort = mode === '护银秤'
  const account = ledger(w)
  const issue = (cmd) => assert(command(w, cmd), '命令被拒 ' + JSON.stringify(cmd))
  while (w.tick < days * 4) {
    if (a && !escort && w.tick === delay) issue({ type: 'recruit', role: 'guard' })
    if (a && w.tick === delay + (escort ? 0 : 1)) {
      assert.equal(a.units.length, escort ? 3 : 4)
      issue({ type: 'stance', value: 'adaptive' })
      if (mode === '增援') issue({ type: 'reliefFirst', value: true })
      if (rule) issue({ type: 'reserve', ...rule, backhaul: false })
      issue(escort ? { type: 'escort', id: 'cart' } : { type: 'patrol' })
    }
    tick(w)
    account.check()
  }
  const t = w.totals
  if (!rule) assert.equal(t.supplied, 0)
  const { supply, row } = account.summary()
  return {
    supply: supply.map((q) => ({ 巡路: mode, ...q })),
    row: {
      队伍: mode ?? '无玩家',
      保供: mode ? name : '—',
      ...row,
      总缺: t.missed,
      余钱: a?.cash ?? null,
      保供交付: t.supplied,
      占用刻: t.supplyTicks,
      护卫费: t.fees,
      商败: t.merchantLosses,
      载货败: t.merchantLoadedLosses,
      商交: t.merchantSales,
    },
  }
}

function checkOffline() {
  const w = createWorld()
  const book = ledger(w)
  for (const order of [
    { type: 'escort', id: 'cart' },
    { type: 'stance', value: 'adaptive' },
    { type: 'reserve', policy: 'needs', good: 'all', gap: 3 },
  ])
    assert(command(w, order))
  tick(w)
  book.check()
  const a = w.actors[0]
  assert.equal(a.freight.good, 'tools')
  const saved = JSON.parse(JSON.stringify(w))
  const clock = createClock(0)
  configure(clock, 0, () => tick(saved), { ms: 5000, running: true })
  const count = sync(clock, 72 * 3600000, () => tick(saved))
  assert.equal(count, 51840)
  let streak = 0,
    max = 0
  for (let i = 0; i < count; i++) {
    tick(w)
    book.check()
    streak = a.errand ? streak + 1 : 0
    max = Math.max(streak, max)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify(w)))
  const t = w.totals
  console.log('三人护银秤 · 全境四货 · 间隔三日 · 装货后补算 72 小时，与前台状态一致。')
  console.table([
    {
      补算刻: count,
      占用刻: t.supplyTicks,
      最长连续在途: max,
      交付: t.supplied,
      护卫费: t.fees,
      余钱: a.cash,
      居民缺: book.summary().row.居民缺,
    },
  ])
}
if (process.argv.includes('--offline')) checkOffline()
else {
  const base = study('常规')
  const relief = study('增援')
  console.log(
    `第 ${days} 日夜末 · 四人增卫，应变巡路，不包抄、不保供。入仓含在商交内，市仓队三处为期末库存。`,
  )
  console.table([...base.supply, ...relief.supply])
  const diff = (k) => relief.row[k] - base.row[k]
  console.log(
    `增援减常规，商交变化 ${diff('商交')} 件。总缺变化 ${diff('总缺')} 件，其中居民 ${diff('居民缺')}、炉料 ${diff('炉缺件')}。`,
  )
  console.log(
    `铁溪炉满日变化 ${diff('炉满日')}，开炉日变化 ${diff('开炉日')}，缺料日变化 ${diff('缺料日')}。一天可缺两种原料。`,
  )
  const escorts = rules.map((rule) => study('护银秤', rule).row)
  const rows = [
    study(null).row,
    base.row,
    relief.row,
    ...rules.slice(1).map((rule) => study('增援', rule).row),
    ...escorts,
  ]
  console.log('增援为四人巡路，护银秤为三人应变随队。全境只考虑居民，铁溪单点看现货。均不带回程货。')
  console.table(rows, [
    '队伍',
    '保供',
    '居民缺',
    '其中缺粮',
    '炉缺件',
    '总缺',
    '开炉日',
    '缺料日',
    '炉满日',
  ])
  console.table(rows, ['队伍', '保供', '余钱', '保供交付', '占用刻', '护卫费', '商败', '载货败', '商交'])
  const cadence = [
    escorts[2],
    ...[3, 7].map((gap) => study('护银秤', ['全境粮', { policy: 'needs', good: 'grain', gap }]).row),
  ]
  console.log('三人应变护银秤，自动保粮之后原令至少维持的天数。占用刻包含整货和找买家。')
  console.table(
    cadence.map((r, i) => ({ 间隔日: [1, 3, 7][i], ...r })),
    ['间隔日', '占用刻', '保供交付', '护卫费', '余钱', '其中缺粮', '居民缺', '商败'],
  )
  if (offsets) {
    const summary = []
    for (let delay = 0; delay < 8; delay++) {
      const group = delay ? rules.map((rule) => study('护银秤', rule, delay).row) : escorts
      const cell = (key) => group.map((r) => r[key]).join('/')
      summary.push({
        延后: delay,
        居民缺: cell('居民缺'),
        缺粮: cell('其中缺粮'),
        开炉日: cell('开炉日'),
        余钱: cell('余钱'),
        保供交付: cell('保供交付'),
        护卫费: cell('护卫费'),
        商败: cell('商败'),
      })
    }
    console.log('护银秤首令延后 0–7 刻，各栏依次为不保供、铁溪粮≤2、全境粮、全境四货。')
    console.table(summary)
  }
}
