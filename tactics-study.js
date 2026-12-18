// 检验花现金和采购时间换取战斗优势，是否值得。对照使用同一开局和同一结算日。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { uses } from './src/kit.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => arg !== '--offsets') ?? 365)
assert(
  Number.isInteger(days) && days >= (offsets ? 2 : 1) && Number.isSafeInteger(days * 4),
  '请输入正整数天数，延后对照至少两天',
)

const patrol = { label: '应变巡路', type: 'patrol' }
const jobs = [
  { label: '防守巡路', type: 'patrol', stance: 'guard' },
  patrol,
  { label: '应变跑商', type: 'trade' },
  { label: '护银秤', type: 'escort', id: 'cart' },
  { label: '守白麦', type: 'watch', to: 'gray-wheat-1', contract: true },
  { label: '增卫巡路', type: 'patrol', recruit: true },
]
const policies = [
  ['不开', 'none', 0],
  ['列阵16', 'line', 16],
  ['列阵20', 'line', 20],
  ['掩护20', 'screen', 20],
]

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻命令被拒绝 ${JSON.stringify(cmd)}`)
}

// 工具可在任何队伍、聚落和仓库之间易手。只有真实消耗或制作器械才扣减全境总量。
function tools(w) {
  let total = 0
  function add(amount, cash) {
    assert(Number.isSafeInteger(amount) && amount >= 0, `第 ${w.tick} 刻工具数量异常`)
    assert(Number.isSafeInteger(cash) && cash >= 0, `第 ${w.tick} 刻现金异常`)
    total += amount
  }
  for (const m of Object.values(w.markets)) add(m.stock.tools, m.cash)
  for (const a of w.actors) add(a.cargo.tools, a.cash)
  for (const stores of [w.depots, w.rivals])
    for (const d of Object.values(stores ?? {})) add(d.cargo.tools, d.cash)
  return total
}

function run(job, [name, tactic, limit], delay = 0, once = false) {
  const w = createWorld()
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const t = w.totals
  let expected = tools(w)
  let woundedNights = 0,
    shortNights = 0
  while (w.tick < days * 4) {
    if (job?.recruit && w.tick === delay) order(w, { type: 'recruit', role: 'guard' })
    if (once && w.tick === delay) order(w, { type: 'equip', to: 'gray' })
    if (job && w.tick === delay + Number(!!job.recruit) + Number(once)) {
      const { label, recruit, stance = 'adaptive', ...cmd } = job
      assert.equal(a.units.length, recruit ? 4 : 3, label + ' 人数不符')
      order(w, { type: 'stance', value: stance })
      order(w, { type: 'tactic', value: tactic })
      order(w, { type: 'kitMax', value: limit })
      order(w, cmd)
    }
    const previous = t.kits
    const spent = t.kitSpent
    tick(w)
    const kit = a?.kit ?? 0
    for (const n of [kit, t.kits, t.kitSpent, t.lines, t.screens])
      assert(Number.isSafeInteger(n) && n >= 0, `第 ${w.tick} 刻器械统计缺失或为负`)
    assert.equal(t.kits * uses, kit + t.lines + t.screens, `第 ${w.tick} 刻器械次数不符`)
    const made = t.kits - previous
    const cost = t.kitSpent - spent
    assert(
      made === 0
        ? cost === 0
        : made === 1 && cost > 0 && (once ? w.tick === delay + 1 && t.kits === 1 : cost <= limit),
      `第 ${w.tick} 刻器械制作数量或采购限价不符`,
    )
    if (tactic !== 'line') assert.equal(t.lines, 0)
    if (tactic !== 'screen') assert.equal(t.screens, 0)
    if (w.tick % 4 === 0) {
      for (const { last } of Object.values(w.markets))
        expected += last.produced.tools - last.consumed.tools
      if (a) {
        woundedNights += a.units.filter((u) => u.wounded > 0).length
        if (a.shortfall > 0) shortNights++
      }
    }
    assert.equal(tools(w) + t.kits, expected, `第 ${w.tick} 刻工具账不符`)
  }
  return {
    营生: job?.label ?? '无玩家',
    策略: name,
    余钱: a?.cash ?? null,
    胜: t.playerWins,
    负: t.losses,
    伤: t.injuries,
    逃: t.escapes,
    伤员夜: woundedNights,
    制套: t.kits,
    花费: t.kitSpent,
    列阵: t.lines,
    掩护: t.screens,
    余次: a?.kit ?? 0,
    欠饷夜: shortNights,
    全境赏金: t.rewards,
    本团赏金: t.playerRewards ?? null,
    护费: t.fees,
    守路费: t.contractPay,
    失押: t.forfeits,
    丢货: t.playerStolen,
    交货: t.playerSales,
    全境交锋: t.fights,
    全境缺货: t.missed,
  }
}

const rows = [run(null, policies[0])]
for (const job of jobs) for (const policy of policies) rows.push(run(job, policy))
console.log(`第 ${days} 日夜末 · 三人开局，增卫组先花一刻招一名卫士。除防守巡路外均采用应变。`)
console.log('策略数字为工具限价。伤计受伤人次，伤员夜计夜末未愈人次。逃含所有脱离，掩护只计器械使用。')
console.table(rows, [
  '营生',
  '策略',
  '余钱',
  '胜',
  '负',
  '伤',
  '逃',
  '伤员夜',
  '制套',
  '花费',
  '列阵',
  '掩护',
  '余次',
])
console.table(rows, [
  '营生',
  '策略',
  '欠饷夜',
  '全境赏金',
  '本团赏金',
  '护费',
  '守路费',
  '失押',
  '丢货',
  '交货',
  '全境交锋',
  '全境缺货',
])

// 同刻购入同一套器械，隔离第一次消费与延迟出发的影响。
const single = [
  run(patrol, ['整备封存', 'none', 0], 0, true),
  run(patrol, ['只列三次', 'line', 0], 0, true),
  run(patrol, ['只掩三次', 'screen', 0], 0, true),
]
console.log('三人应变巡路，先在灰石花一刻手动整备，均不自动补充。')
console.table(single, [
  '策略',
  '余钱',
  '胜',
  '负',
  '伤',
  '花费',
  '列阵',
  '掩护',
  '余次',
  '本团赏金',
  '交货',
])

if (offsets) {
  const comparisons = []
  for (let delay = 0; delay < 8; delay++) {
    const cases =
      delay === 0
        ? rows.filter((row) => row.营生 === patrol.label)
        : policies.map((policy) => run(patrol, policy, delay))
    const base = cases[0]
    for (const r of cases) {
      comparisons.push({
        延后: delay,
        策略: r.策略,
        余钱: r.余钱,
        现金差: r.余钱 - base.余钱,
        胜: r.胜,
        负: r.负,
        伤: r.伤,
        逃: r.逃,
        伤员夜: r.伤员夜,
        花费: r.花费,
        使用: r.列阵 + r.掩护,
        全境缺货: r.全境缺货,
      })
    }
  }
  console.log('仅三人应变巡路。现金差相对同刻开始巡路且不开器械的队伍。')
  console.table(comparisons)
  for (const [name] of policies.slice(1)) {
    const diff = comparisons.filter((r) => r.策略 === name).map((r) => r.现金差)
    console.log(
      `${name} 余钱更高 ${diff.filter((n) => n > 0).length}/8，差额 ${Math.min(...diff)} 至 ${Math.max(...diff)} 金。`,
    )
  }
}
