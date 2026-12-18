// 同期开局比较原巡路、允许敌人撤离、两种主动包抄。雇人、整备都占世界刻。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { goods } from './src/market.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => arg !== '--offsets') ?? 365)
assert(
  Number.isSafeInteger(days * 4) && Number.isInteger(days) && days >= (offsets ? 3 : 1),
  '请输入正整数天数，延后对照至少三天',
)
const goodsList = Object.keys(goods)
const teams = [
  ['三人', []],
  ['增卫', ['guard']],
  ['增斥', ['scout']],
  ['增两卫', ['guard', 'guard']],
]
const policies = [
  ['旧巡路', 'off', false],
  ['不包抄', 'off', true],
  ['安全包抄', 'safe', true],
  ['一律包抄', 'always', true],
]

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻拒绝指令 ${JSON.stringify(cmd)}`)
}

function inventory(w) {
  const totals = Object.fromEntries(goodsList.map((g) => [g, 0]))
  let held = 0
  function count(stock, money, capacity = Infinity) {
    assert(Number.isSafeInteger(money) && money >= 0, `第 ${w.tick} 刻现金异常`)
    let load = 0
    for (const g of goodsList) {
      const n = stock[g]
      assert(Number.isSafeInteger(n) && n >= 0, `第 ${w.tick} 刻${goods[g]}异常`)
      totals[g] += n
      load += n
    }
    assert(load <= capacity, `第 ${w.tick} 刻超载`)
    return load
  }
  for (const a of w.actors) {
    const load = count(a.cargo, a.cash, a.capacity)
    if (a.kind === 'raider') held += load
  }
  for (const m of Object.values(w.markets)) count(m.stock, m.cash)
  for (const stores of [w.depots, w.rivals])
    for (const d of Object.values(stores ?? {})) count(d.cargo, d.cash, d.capacity)
  const t = w.totals
  assert.equal(t.stolen, held + t.recovered + t.fenced, `第 ${w.tick} 刻劫货去向不符`)
  totals.tools += t.kits
  return totals
}

function study(team, [policy, flank, enabled], delay = 0, line = false) {
  const w = createWorld()
  if (!enabled) w.withdrawal = false
  if (!team) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const t = w.totals
  const expected = inventory(w)
  const capital = a?.cash
  const [name, hires] = team ?? ['无玩家', []]
  const tag = [name, policy, delay].join('/')
  let short = 0
  while (w.tick < days * 4) {
    const elapsed = w.tick - delay
    if (a && elapsed >= 0 && elapsed < hires.length) order(w, { type: 'recruit', role: hires[elapsed] })
    if (a && elapsed === hires.length) {
      assert.equal(a.units.length, 3 + hires.length, tag)
      order(w, { type: 'stance', value: 'adaptive' })
      order(w, { type: 'flank', value: flank })
      if (line) {
        order(w, { type: 'tactic', value: 'line' })
        order(w, { type: 'kitMax', value: 16 })
      }
      order(w, { type: 'patrol' })
    }
    tick(w)
    const actual = inventory(w)
    if (w.tick % 4 === 0) {
      if (a?.shortfall > 0) short++
      for (const { last } of Object.values(w.markets)) {
        assert.equal(last.day, w.tick / 4)
        for (const g of goodsList) expected[g] += last.produced[g] - last.consumed[g]
      }
    }
    for (const g of goodsList)
      assert.equal(actual[g], expected[g], `${tag} 第 ${w.tick} 刻${goods[g]}不守恒`)
    assert.equal(t.kits * 3, (a?.kit ?? 0) + t.lines + t.screens, tag)
    for (const n of [t.withdrawals, t.driven, t.flanks, t.flankWins, t.merchantFights, t.merchantLosses])
      assert(Number.isSafeInteger(n) && n >= 0, tag + ' 统计缺失或为负')
    assert(t.merchantLosses <= t.merchantFights && t.merchantFights <= t.fights, tag)
    assert(t.driven <= t.withdrawals && t.flankWins <= t.playerWins, tag)
    assert(t.flankWins <= t.flanks && t.flanks <= t.playerWins + t.losses + t.escapes, tag)
    if (!enabled) assert.equal(t.withdrawals, 0, tag)
    if (!a) assert.equal(t.driven, 0, tag)
    if (!a || flank === 'off') assert.equal(t.flanks, 0, tag)
    if (a && elapsed >= hires.length)
      assert.equal(a.units.length + (a.reserves?.length ?? 0), 3 + hires.length, tag + ' 分兵后人数不符')
  }
  return {
    编制: name,
    规则: policy + (line ? '+阵' : ''),
    余钱: a?.cash ?? null,
    现金净变: a ? a.cash - capital : null,
    赏金: t.playerRewards,
    欠饷夜: short,
    胜: t.playerWins,
    负: t.losses,
    伤: t.injuries,
    逃: t.escapes,
    本团交战: t.playerWins + t.losses,
    敌撤: t.withdrawals,
    本团驱离: t.driven,
    包抄: t.flanks,
    包抄胜: t.flankWins,
    列阵: t.lines,
    整备费: t.kitSpent,
    商队交战: t.merchantFights,
    商队败: t.merchantLosses,
    商队交货: t.merchantSales,
    全境交锋: t.fights,
    被劫件次: t.stolen,
    缺货: t.missed,
  }
}

const rows = [study(null, policies[0]), study(null, policies[1])]
for (const team of teams) for (const policy of policies) rows.push(study(team, policy))
if (process.argv.includes('--line'))
  for (const policy of policies.slice(1)) rows.push(study(teams[1], policy, 0, true))

console.log(`第 ${days} 日夜末 · 应变巡路。旧巡路关闭撤伏，不包抄允许敌队撤伏。现金净变含招募与薪饷。`)
console.log(
  '交战只计分出胜负的战斗。包抄含截住后脱离，敌撤计改走或留城，仍可能撞上另一队。+阵为自动列阵，工具限价 16 G。',
)
console.table(rows, [
  '编制',
  '规则',
  '现金净变',
  '赏金',
  '胜',
  '负',
  '伤',
  '逃',
  '本团驱离',
  '包抄',
  '包抄胜',
])
console.table(rows, [
  '编制',
  '规则',
  '欠饷夜',
  '敌撤',
  '商队交战',
  '商队败',
  '商队交货',
  '全境交锋',
  '被劫件次',
  '缺货',
])
if (process.argv.includes('--line'))
  console.table(
    rows.filter((r) => r.编制 === '增卫'),
    ['规则', '余钱', '欠饷夜', '本团交战', '列阵', '整备费'],
  )

if (offsets) {
  const comparisons = []
  for (let delay = 0; delay < 8; delay++) {
    const cases = delay
      ? policies.map((p) => study(teams[1], p, delay))
      : rows.filter((r) => r.编制 === '增卫').slice(0, 4)
    const [old, off, safe, always] = cases
    comparisons.push({
      延后: delay,
      旧余钱: old.余钱,
      不包抄: off.余钱,
      安全: safe.余钱,
      一律: always.余钱,
      实战: cases.map((r) => r.本团交战).join('/'),
      受伤: cases.map((r) => r.伤).join('/'),
      商队败: cases.map((r) => r.商队败).join('/'),
      包抄: safe.包抄 + '/' + always.包抄,
    })
  }
  console.log('仅增卫组延后首令。余钱及四项数据依次为旧巡路、不包抄、安全、一律，包抄次数只列后两项。')
  console.table(comparisons)
}
