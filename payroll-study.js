// 同一支三人队增雇卫士，测试新增战力能否用日常营生维持。两个截点取自同一条时间线。
import { createWorld, command, tick } from './src/world.js'
import { roles, stats } from './src/company.js'
import { onDuty } from './src/traffic.js'

const capital = process.argv.includes('--funded') ? 180 : createWorld().actors[0].cash
const scenarios = [
  ['留城理货', { type: 'work' }],
  ['巡路', { type: 'patrol' }],
  ['驻白麦', { type: 'watch', to: 'gray-wheat-1' }],
  ['护银秤', { type: 'escort', id: 'cart' }],
  ['跑商', { type: 'trade' }],
  ['白麦后备', { type: 'watch', to: 'gray-wheat-1' }, true],
  ['白麦承包', { type: 'watch', to: 'gray-wheat-1', contract: true }, true],
  ['铁溪承包', { type: 'watch', to: 'gray-iron-1', contract: true }, true],
]
const checkpoints = new Map([
  [84, []],
  [365, []],
])

function order(w, cmd) {
  if (!command(w, cmd)) throw new Error(`第 ${w.tick} 刻指令被拒绝：${JSON.stringify(cmd)}`)
}

function study(size, label, job, reserveDuty = false) {
  const w = createWorld()
  const a = w.actors.find((actor) => actor.kind === 'player')
  a.cash = capital
  const hires = size - a.units.length
  let paid = 0,
    missed = 0,
    unpaid = 0,
    dutyDays = 0,
    shifts = 0,
    roster = 0
  let recalls = 0
  let arrivals = 0,
    guarded = 0
  let onShift = false
  for (let i = 0; i < 365 * 4; i++) {
    if (i < hires) order(w, { type: 'recruit', role: 'guard' })
    if (i === hires) {
      if (a.units.length !== size) throw new Error('招募未足额完成')
      if (['patrol', 'watch', 'escort'].includes(job.type))
        order(w, { type: 'stance', value: 'adaptive' })
      if (reserveDuty) order(w, { type: 'reserveDuty', value: true })
      order(w, job)
    }

    const { playerWins, losses, fees, playerSales } = w.totals
    const reserves = a.reserves?.length ?? 0
    tick(w)
    for (const e of w.traffic) {
      if (!e.trip || e.tick !== w.tick || e.pos !== job.to) continue
      arrivals++
      if (e.guarded) guarded++
    }
    recalls += Math.max(0, reserves - (a.reserves?.length ?? 0))
    const t = w.totals
    const day = Math.ceil(w.tick / 4)
    if (i >= hires) {
      if (job.type === 'work') onShift ||= a.lastShift === day
      else if (job.type === 'trade') onShift ||= t.playerSales > playerSales
      else if (job.type === 'escort') onShift ||= t.fees > fees
      else onShift ||= onDuty(a) || t.playerWins > playerWins || t.losses > losses
    }
    if (w.tick % 4) continue
    if (onShift) dutyDays++
    onShift = false
    if (a.lastShift === day) shifts++
    if (a.shortfall > 0) missed++
    unpaid += a.shortfall
    // 旧基线玩家不拆队。启用后备时一律读取当夜实付，避免用离队后的在册数倒算。
    if (reserveDuty && !Number.isFinite(a.lastPaid)) throw new Error('缺少实付薪金')
    if (job.contract && !Number.isFinite(t.contractPay)) throw new Error('缺少承包金统计')
    paid += a.lastPaid ?? a.units.length - a.shortfall
    roster += a.units.length
    if (paid + unpaid !== roster || (i >= hires && a.units.length + (a.reserves?.length ?? 0) !== size))
      throw new Error('薪饷或队员人数无法对账')
    if (!checkpoints.has(day)) continue
    checkpoints.get(day).push({
      初始人数: size,
      营生: label,
      余钱: a.cash,
      交货: t.playerSales,
      全境缺货: t.missed,
      有护商车: job.to ? guarded + '/' + arrivals : '—',
      欠饷夜: missed,
      未付: unpaid,
      出勤日: dutyDays,
      理货日: shifts,
      经营净入: a.cash - capital + hires * roles.guard.price + paid,
      实付: paid,
      承包金: t.contractPay ?? 0,
      没收押金: t.forfeits ?? 0,
      护费: t.fees,
      召回人次: recalls,
      平均在册: Number((roster / day).toFixed(2)),
      在册: a.units.length,
      后备: a.reserves?.length ?? 0,
      战力: stats(a).power,
      胜: t.playerWins,
      败: t.losses,
    })
  }
}

for (const size of [3, 5, 7]) {
  for (const scenario of scenarios) {
    if (scenario[2] && process.argv.includes('--baseline')) continue
    study(size, ...scenario)
  }
}

console.log(
  `招募前统一 ${capital} 金。增雇卫士每人 ${roles.guard.price} 金、1 刻，巡路、驻守和护商用应变。承包均开后备。`,
)
console.log(
  '出勤日按营生统计。理货看领工钱，跑商看交货，护商看收护费，巡驻看在岗或交锋。理货日含临时筹钱，可与出勤日重合。',
)
console.log(
  '经营净入按现金统计，含战损、货款、召回费、押金、护费和承包金，不含初次招募及日薪。未付按发生额累计。',
)
console.log('有护商车按指定路点有保护的商运到达数 / 总到达数统计，含其他巡卫的贡献。')
for (const [day, rows] of checkpoints) {
  console.log(`第 ${day} 日夜末`)
  console.table(rows, [
    '初始人数',
    '营生',
    '余钱',
    '交货',
    '全境缺货',
    '有护商车',
    '欠饷夜',
    '出勤日',
    '平均在册',
    '在册',
    '后备',
    '战力',
    '胜',
    '败',
  ])
  console.table(rows, [
    '初始人数',
    '营生',
    '经营净入',
    '理货日',
    '承包金',
    '没收押金',
    '护费',
    '召回人次',
    '实付',
    '未付',
  ])
}
