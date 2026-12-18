import { createWorld, tick, command } from './src/world.js'
import { stats } from './src/company.js'

const days = Number(process.argv[2] ?? 84)
if (!Number.isSafeInteger(days) || days < 1) throw new Error('请输入正整数天数')
const limit = Number(process.argv[3] ?? 2)
if (!Number.isInteger(limit) || limit < 0 || limit > 7) throw new Error('请选择 0–7 份的保供下限')

const modes = [
  'absent',
  'rest',
  'work',
  'trade',
  'patrol',
  'invest',
  'reinforce',
  'escort',
  'supply',
  'backhaul',
]
function study(mode, start = 0) {
  const w = createWorld()
  const p = w.actors[0]
  if (mode === 'absent') w.actors.shift()
  // Offset the player's first order only. Resources, timing, AI and rules are unchanged.
  for (let t = 0; t < start; t++) tick(w)
  if (['escort', 'supply', 'backhaul'].includes(mode)) {
    command(w, { type: 'escort', id: 'cart' })
    if (mode !== 'escort')
      command(w, { type: 'reserve', to: 'iron', good: 'grain', limit, backhaul: mode === 'backhaul' })
  } else if (mode === 'invest' || mode === 'reinforce') {
    command(w, { type: 'recruit', role: mode === 'invest' ? 'porter' : 'guard' })
    tick(w)
    command(w, { type: 'trade' })
  } else if (mode !== 'absent') command(w, { type: mode })
  let grain = 0,
    coal = 0,
    full = 0,
    open = 0
  while (w.tick < days * 4) {
    tick(w)
    if (w.tick % 4) continue
    const m = w.markets.iron.last
    grain += m.shortage.grain
    coal += m.shortage.coal
    if (m.forged) open++
    else if (!m.shortage.grain && !m.shortage.coal) full++
  }
  const { sold, missed, playerSales, playerWins, fees, blocks, delays, supplied } = w.totals
  return {
    mode,
    start,
    cash: mode === 'absent' ? null : p.cash,
    power: mode === 'absent' ? null : stats(p).power,
    playerSales,
    playerWins,
    sold,
    missed,
    open,
    grain,
    coal,
    full,
    fees,
    blocks,
    delays,
    supplied,
  }
}
console.log(`${days} 日 · 铁溪粮 ≤ ${limit} 份 · 同一起点`)
const rows = modes.map((m) => study(m))
console.table(
  rows.map(({ mode, cash, power, playerSales, playerWins, sold, missed, open }) => ({
    mode,
    cash,
    power,
    playerSales,
    playerWins,
    sold,
    missed,
    open,
  })),
)
console.log(
  '开炉与配送 · grain / coal 为缺料日，可重合。full 为工具仓满的天数。delays 统计全境因战败而停下整货的队伍刻数。',
)
console.table(
  rows
    .filter((r) => ['absent', 'escort', 'supply', 'backhaul'].includes(r.mode))
    .map(({ mode, grain, coal, full, supplied, fees, blocks, delays }) => ({
      mode,
      grain,
      coal,
      full,
      supplied,
      fees,
      blocks,
      delays,
    })),
)
if (process.argv.includes('--offsets')) {
  const summary = []
  for (let i = 0; i < Math.min(days * 4, 8); i++) {
    const [base, supply, haul] = ['escort', 'supply', 'backhaul'].map((m) => study(m, i))
    summary.push({
      start: i,
      escortMissed: base.missed,
      supplyMissed: supply.missed,
      backhaulMissed: haul.missed,
      escortFurnace: base.open,
      supplyFurnace: supply.open,
      backhaulFurnace: haul.open,
    })
  }
  console.log('首道命令延后 0–7 刻，统一在同一夜结束')
  console.table(summary)
}
