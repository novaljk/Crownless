// 同一初始世界分别推进，检查敌队能否长期欠饷出勤，以及筹饷后能否回到路上。
import { createWorld, command, tick } from './src/world.js'
import { stats } from './src/company.js'

const days = Number(process.argv[2] ?? 365)
if (!Number.isSafeInteger(days * 4) || !Number.isInteger(days) || days < 1)
  throw new Error('用法：node patrol-study.js [正整数天数]')

function observe(a) {
  let reserves = a.reserves?.length ?? 0
  let active = 0,
    recovering = 0,
    roster = 0
  const row = {
    敌队: a.name,
    空饷夜: 0,
    空钱夜: 0,
    欠饷在岗: 0,
    在岗日: 0,
    最长在岗: 0,
    最长筹饷: 0,
    转后备: 0,
    后备减少: 0,
  }
  return {
    sample(night) {
      // 复业可在日间发生。只看最后一天的后备总数会漏掉多次离队、归队。
      const next = a.reserves?.length ?? 0
      row.转后备 += Math.max(0, next - reserves)
      row.后备减少 += Math.max(0, reserves - next)
      reserves = next
      if (!night) return

      const unpaid = a.shortfall > 0
      if (unpaid) row.空饷夜++
      if (a.cash === 0) row.空钱夜++
      if (!a.recovering) {
        row.在岗日++
        if (unpaid) row.欠饷在岗++
      }
      active = a.recovering ? 0 : active + 1
      recovering = a.recovering ? recovering + 1 : 0
      row.最长在岗 = Math.max(row.最长在岗, active)
      row.最长筹饷 = Math.max(row.最长筹饷, recovering)
      roster += a.units.length
    },
    summary() {
      return {
        ...row,
        平均在册: Number((roster / days).toFixed(2)),
        余钱: a.cash,
        期末战力: stats(a).power,
      }
    },
  }
}

const worlds = []
const enemies = []
for (const [策略, mode, stance, to] of [
  ['无玩家', 'absent'],
  ['留城理货', 'work'],
  ['自主跑商', 'trade'],
  ['巡路', 'patrol'],
  ['护送银秤', 'escort'],
  ['应变巡路', 'patrol', 'adaptive'],
  ['守白麦路', 'watch', 'adaptive', 'gray-wheat-1'],
  ['守铁溪路', 'watch', 'adaptive', 'gray-iron-1'],
]) {
  const w = createWorld()
  if (mode === 'absent') w.actors = w.actors.filter((a) => a.kind !== 'player')
  else if (!command(w, mode === 'escort' ? { type: mode, id: 'cart' } : { type: mode, to }))
    throw new Error(`命令被拒绝：${策略}`)

  if (stance) command(w, { type: 'stance', value: stance })
  const raiders = w.actors.filter((a) => a.kind === 'raider').map(observe)
  while (w.tick < days * 4) {
    tick(w)
    for (const r of raiders) r.sample(w.tick % 4 === 0)
  }
  for (const r of raiders) enemies.push({ 策略, ...r.summary() })

  const player = w.actors.find((a) => a.kind === 'player')
  const { fights, missed, playerWins, losses, playerSales, fees } = w.totals
  worlds.push({
    策略,
    全境交战: fights,
    全境缺货: missed,
    本团余钱: player?.cash ?? null,
    士气: player?.morale ?? null,
    在册: player?.units.length ?? null,
    可战: player ? stats(player).ready : null,
    胜: player ? playerWins : null,
    败: player ? losses : null,
    交货: player ? playerSales : null,
    护费: player ? fees : null,
  })
}

console.log(`同一开局 · 第 ${days} 日夜末 · 胜败按本团交锋结算统计`)
console.table(worlds)
console.log('空饷指当晚未能全额支付工资。空钱以发薪后余额为准。在岗按夜末未筹饷计，未必正在行军。')
console.log('平均在册含伤员，不含后备。后备人数的增减按每刻净变化分别累计人次。')
console.table(enemies)
