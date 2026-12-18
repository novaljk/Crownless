// 同一时点的九种选择从同一个存档分叉，检验绕路或等待能否抵消伤损和少跑的生意。
import { createWorld, command, tick } from './src/world.js'

const args = process.argv
  .slice(2)
  .filter((arg) => arg !== '--detail' && arg !== '--loss-only' && arg !== '--adaptive')
const lossOnly = process.argv.includes('--loss-only')
const adaptive = process.argv.includes('--adaptive')
const days = Number(args[0] ?? 84)
const end = days * 4
if (args.length > 1 || !Number.isSafeInteger(end) || !Number.isInteger(days) || days < 3)
  throw new Error('用法：node route-study.js [天数，至少 3 日] [--detail] [--loss-only] [--adaptive]')

function order(w, cmd) {
  if (!command(w, cmd)) throw new Error(`第 ${w.tick} 刻命令被拒绝：${JSON.stringify(cmd)}`)
}

function run(snapshot, role, routing) {
  const w = structuredClone(snapshot)
  const player = w.actors.find((a) => a.id === 'us')
  if (role) {
    const size = player.units.length
    order(w, { type: 'recruit', role })
    tick(w)
    if (player.units.length !== size + 1 || player.units.at(-1).role !== role)
      throw new Error(`第 ${w.tick} 刻招募 ${role} 未生效`)
  }
  order(w, { type: 'routing', value: routing })
  order(w, { type: 'lossOnly', value: lossOnly })
  if (adaptive) order(w, { type: 'stance', value: 'adaptive' })
  order(w, { type: 'trade' })
  while (w.tick < end) tick(w)
  const { playerSales, losses, injuries, detours, waits, missed } = w.totals
  const result = {
    现金: player.cash,
    交货: playerSales,
    余货: Object.values(player.cargo).reduce((n, count) => n + count, 0),
    败仗: losses,
    受伤人次: injuries,
    绕行: detours,
    等待: waits,
    脱离: w.totals.escapes,
    全境缺货: missed,
  }
  for (const [key, value] of Object.entries(result))
    if (!Number.isFinite(value)) throw new Error(`统计缺失或无效：${key}`)
  return result
}

// 只改变下令时机。等待与招募都占世界时间，其他队伍照常行动。
const world = createWorld()
const starts = Array.from({ length: 8 }, (_, offset) => {
  if (offset) tick(world)
  return structuredClone(world)
})
const summary = []
const detail = []
for (const [编制, role] of [
  ['原队', null],
  ['加卫士', 'guard'],
  ['加斥候', 'scout'],
]) {
  let direct
  for (const [路线, routing] of [
    ['直行', 'fast'],
    ['绕路', 'detour'],
    ['谨慎', 'cautious'],
  ]) {
    const rows = starts.map((w) => run(w, role, routing))
    if (routing === 'fast') direct = rows
    const mean = { 编制, 路线, 最低现金: Math.min(...rows.map((row) => row.现金)) }
    for (const key of Object.keys(rows[0])) {
      const total = rows.reduce((sum, row) => sum + row[key], 0)
      mean[key] = Number((total / rows.length).toFixed(2))
    }
    mean.胜直行 = routing === 'fast' ? '—' : rows.filter((r, i) => r.现金 > direct[i].现金).length
    summary.push(mean)
    rows.forEach((row, 延后) => detail.push({ 编制, 路线, 延后, ...row }))
  }
}

console.log(lossOnly ? '只避预计伤败' : '全部预警', adaptive ? '应变' : '防守')
console.log(`第 ${days} 日夜末 · 首令延后 0–7 刻 · 每行独立比较 8 个时点`)
console.log(
  '最低现金取八次期末最低值，胜直行计同编制同时点现金更高的次数，其余列为均值。余货按件列出，未折入现金。',
)
console.table(summary)
if (process.argv.includes('--detail')) console.table(detail)
