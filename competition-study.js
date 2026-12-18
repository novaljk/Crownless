// 同一世界只切换巡卫签约权，比较岗位收入、欠饷和全路网的实际覆盖。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { roadOf } from './src/contracts.js'

const days = Number(process.argv[2] ?? 365)
assert(Number.isInteger(days) && days > 0 && Number.isSafeInteger(days * 4), '天数须为正整数')
const wheat = 'gray-wheat-1'
const iron = 'gray-iron-1'
const scenarios = [
  ['无玩家', null],
  ['固定白麦', { type: 'watch', to: wheat, contract: true }],
  ['固定铁溪', { type: 'watch', to: iron, contract: true }],
  ['自动寻约', { type: 'contract' }],
  ['优先补防', { type: 'contract', gaps: true }],
]

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻指令被拒绝：${JSON.stringify(cmd)}`)
}

function check(w) {
  const occupied = new Set()
  for (const a of w.actors) {
    if (!a.shift) continue
    const pos = roadOf(a.shift.pos)
    assert(!occupied.has(pos), `第 ${w.tick} 刻 ${pos} 重复占班`)
    occupied.add(pos)
  }
  for (const [id, market] of Object.entries(w.markets))
    assert(market.cash >= 0, `第 ${w.tick} 刻 ${id} 市场余额异常`)
}

function study(label, job, enabled, offset = 0) {
  const w = createWorld()
  if (!enabled) w.guardContracts = false
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const guard = w.actors.find((a) => a.kind === 'guard')
  let playerNights = 0,
    guardNights = 0,
    movement = 0
  const coverage = { all: [0, 0], [wheat]: [0, 0], [iron]: [0, 0] }

  while (w.tick < days * 4) {
    // 招募也占用世界时间。前两刻照常观察巡卫和车流。
    if (job && w.tick >= offset && w.tick < offset + 2) order(w, { type: 'recruit', role: 'guard' })
    if (job && w.tick === offset + 2) {
      assert.equal(player.units.length, 5)
      order(w, { type: 'stance', value: 'adaptive' })
      order(w, { type: 'reserveDuty', value: true })
      if (job.gaps) order(w, { type: 'coverGaps', value: true })
      order(w, job)
    }
    const pos = player?.pos
    tick(w)
    if (player?.pos !== pos) movement++
    check(w)
    if (!enabled) assert(!guard.shift, '禁止签约时巡卫仍持有守路委托')
    if (w.tick % 4 === 0) {
      if (player?.shortfall > 0) playerNights++
      if (guard.shortfall > 0) guardNights++
    }
    // 交通记录是滚动窗口。只读取刚刚发生的过点，同一车经多个路点各算一次。
    for (const event of w.traffic) {
      if (!event.trip || event.tick !== w.tick) continue
      for (const counts of [coverage.all, coverage[event.pos]]) {
        if (!counts) continue
        if (event.guarded) counts[0]++
        counts[1]++
      }
    }
  }

  const { contractPay, guardPay, contests, wonContests, missed, fights, forfeits, guardForfeits } =
    w.totals
  for (const value of [contractPay, guardPay, contests, wonContests, forfeits, guardForfeits])
    assert(Number.isInteger(value) && value >= 0, '缺少有效的签约收入或争班统计')
  assert(wonContests <= contests, '本团争得班次多于争班总数')
  if (!enabled) assert.equal(guardPay, 0)
  if (!player) assert.equal(contractPay, 0)
  if (!enabled || !player) assert.equal(contests, 0)
  const [guarded, arrivals] = coverage.all
  return {
    策略: label,
    巡卫签约: enabled ? '默认' : '禁签',
    争班: contests,
    本团争得: player ? wonContests : null,
    本团实收: player ? contractPay : null,
    巡卫实收: guardPay,
    本团失押: player ? forfeits : null,
    巡卫失押: guardForfeits,
    本团欠饷夜: player ? playerNights : null,
    巡卫欠饷夜: guardNights,
    本团余钱: player?.cash ?? null,
    巡卫余钱: guard.cash,
    本团在册: player?.units.length ?? null,
    巡卫在册: guard.units.length,
    全境缺货: missed,
    交锋: fights,
    行军: movement,
    保护率: arrivals ? ((100 * guarded) / arrivals).toFixed(1) + '%' : '—',
    全境: coverage.all.join('/'),
    白麦: coverage[wheat].join('/'),
    铁溪: coverage[iron].join('/'),
  }
}

const rows = scenarios.flatMap(([name, job]) => [study(name, job, true), study(name, job, false)])
console.log(`第 ${days} 日夜末 · 原始开局 · 玩家先招两名卫士，再开启应变和后备。禁签只关闭巡卫签约。`)
console.log('实收为已结清的守路报酬。余钱计入其他收入、押金收支和军饷。')
console.table(rows, [
  '策略',
  '巡卫签约',
  '争班',
  '本团争得',
  '本团实收',
  '巡卫实收',
  '本团失押',
  '巡卫失押',
  '本团欠饷夜',
  '巡卫欠饷夜',
  '本团余钱',
  '巡卫余钱',
])
console.log(
  '保护率按全境有护卫的商车重载过点次数计算。各栏为受护次数/总次数，白麦与铁溪只取灰石外第一格。',
)
console.table(rows, [
  '策略',
  '巡卫签约',
  '本团在册',
  '巡卫在册',
  '全境缺货',
  '交锋',
  '行军',
  '保护率',
  '全境',
  '白麦',
  '铁溪',
])
if (process.argv.includes('--offsets')) {
  const comparisons = []
  for (let i = 0; i < Math.min(8, days * 4 - 2); i++) {
    const [rate, gaps] = scenarios.slice(-2).map(([label, job]) => study(label, job, true, i))
    comparisons.push({
      延后: i,
      报酬行军: rate.行军,
      补防行军: gaps.行军,
      报酬受护: rate.保护率,
      补防受护: gaps.保护率,
      报酬实收: rate.本团实收,
      补防实收: gaps.本团实收,
      报酬缺货: rate.全境缺货,
      补防缺货: gaps.全境缺货,
    })
  }
  console.log('从不同开局刻招募，再比较两种自动寻约方针。均在同一夜收市。')
  console.table(comparisons)
}
