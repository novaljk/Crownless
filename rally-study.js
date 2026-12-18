// Same starting world and end night. The only change within a pair is
// whether the raiders may rally; a rally action does not imply a joint fight.
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { createClock, sync } from './src/clock.js'

const days = Number(process.argv.slice(2).find((s) => s !== '--offsets') ?? 84)
const offsets = process.argv.includes('--offsets')
const end = days * 4
assert(
  Number.isInteger(days) && Number.isSafeInteger(end) && days >= (offsets ? 3 : 1),
  '请输入正整数天数，延后七刻再招人至少需三日',
)
const jobs = [
  { name: '三人巡路' },
  { name: '三人就地', camp: true },
  { name: '增卫巡路', hire: 'guard' },
  { name: '增斥巡路', hire: 'scout' },
  { name: '增卫择机', hire: 'guard', response: 'safe' },
  { name: '增斥截援', hire: 'scout', response: 'split' },
  { name: '增斥求胜', hire: 'scout', press: true },
  { name: '增卫援商', hire: 'guard', relief: true },
]
const copy = (x) => JSON.parse(JSON.stringify(x))

function replay(saved, live, tag) {
  const clock = createClock(0)
  clock.running = true
  const until = (end - saved.tick) * clock.ms
  while (clock.at < until) sync(clock, Math.min(clock.at + 86400000, until), () => tick(saved))
  assert.equal(
    sync(clock, until, () => tick(saved)),
    0,
  )
  assert.deepEqual(copy(saved), copy(live), tag + ' 离线读档出现分歧')
}

function trial(job, enabled, delay) {
  const w = createWorld()
  if (!enabled) w.rally = false
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const tag = [job?.name ?? '无玩家', enabled, delay].join('/')
  const issue = (cmd) => assert(command(w, cmd), tag + ' 命令被拒 ' + JSON.stringify(cmd))
  const t = w.totals
  let saved,
    nights = 0,
    reports = 0,
    hurt = 0,
    jointHurt = 0
  const joint = [0, 0, 0]
  while (w.tick < end) {
    if (job?.hire && w.tick === delay) issue({ type: 'recruit', role: job.hire })
    if (job && w.tick === delay + (job.hire ? 1 : 0)) {
      if (job.hire) assert.equal(player.units.at(-1).role, job.hire, tag)
      issue({ type: 'response', value: job.response ?? 'hold' })
      issue({ type: 'stance', value: job.press ? 'press' : 'adaptive' })
      if (job.camp) issue({ type: 'care', value: 'camp' })
      if (job.relief) issue({ type: 'reliefFirst', value: true })
      issue({ type: 'patrol' })
    }
    const wins = t.playerWins,
      losses = t.losses,
      escapes = t.escapes
    tick(w)
    if (!delay && w.tick === end / 2 + 1) saved = copy(w)
    if (!player) continue
    if (w.tick % 4 === 0) nights += player.units.filter((u) => u.wounded > 0).length
    // Attribute only the just-settled result. Do not infer outcomes from
    // cooldowns, a pre-battle forecast, or the latest retained report alone.
    const result = [t.playerWins - wins, t.losses - losses, t.escapes - escapes]
    const r = w.battles?.[0]
    const fresh = r?.tick === w.tick
    assert.equal(result[0] + result[1] + result[2], Number(fresh), tag)
    if (!fresh) continue
    reports++
    const injuries = r.us.ranks.filter((u) => u.hurt > 0).length
    hurt += injuries
    if (!r.support) continue
    joint[result.indexOf(1)]++
    jointHurt += injuries
  }
  if (saved) replay(saved, w, tag)
  const rallies = t.rallies ?? 0,
    fights = t.jointFights ?? 0
  const met = joint[0] + joint[1] + joint[2]
  assert.equal(met, t.playerJoint ?? 0, tag)
  if (job) assert.equal(t.playerCuts ?? 0, w.automation.current.cuts ?? 0, tag)
  assert.equal(reports, t.playerWins + t.losses + t.escapes, tag)
  assert.equal(hurt, t.injuries, tag)
  assert(
    met <= fights && Number.isSafeInteger(fights) && Number.isSafeInteger(rallies) && rallies >= 0,
    tag,
  )
  if (!enabled) assert.equal(rallies + fights, 0, tag)
  return {
    队伍: job?.name ?? '无玩家',
    会合: enabled ? '默认' : '禁用',
    会合刻: rallies,
    全境合击: fights,
    遭合击: met,
    截援: t.playerCuts ?? 0,
    合击胜负逃: joint.join('/'),
    合击受伤: jointHurt,
    胜: t.playerWins,
    逃: t.escapes,
    总胜负逃: [t.playerWins, t.losses, t.escapes].join('/'),
    伤员夜: nights,
    余钱: player?.cash ?? null,
    救车: t.playerStops,
    商败: t.merchantLosses,
    载货败: t.merchantLoadedLosses,
    被劫: t.merchantStolen,
    商交: t.merchantSales,
    缺货: t.missed,
  }
}

const pair = (job, delay = 0) => [trial(job, false, delay), trial(job, true, delay)]
const rows = pair(null)
const summary = []
const byPolicy = new Map()
for (const job of jobs) {
  const initial = pair(job)
  rows.push(...initial)
  if (!offsets) continue
  const runs = [initial]
  for (let d = 1; d < 8; d++) runs.push(pair(job, d))
  byPolicy.set(
    job.name,
    runs.map(([, on]) => on),
  )
  const changes = (key) => runs.map(([off, on]) => on[key] - off[key])
  const range = (key) => {
    const values = changes(key)
    return Math.min(...values) + '至' + Math.max(...values)
  }
  summary.push({
    队伍: job.name,
    遭合击局: changes('遭合击').filter((n) => n > 0).length,
    遭合击: range('遭合击'),
    伤员夜: range('伤员夜'),
    余钱: range('余钱'),
    救车: range('救车'),
    商败: range('商败'),
    被劫: range('被劫'),
    商交: range('商交'),
  })
}
console.log(
  `第 ${days} 日夜末。除求胜外均应变巡路，三人就地养伤，其余照常。增员先招一人，援商开启优先增援。`,
)
console.log('首刻起步各组已核验中途读档离线一致。全境合击含脱离，胜负逃从本团看。伤员夜按夜结后累计。')
if (rows.every((r) => !r.会合刻 && !r.全境合击))
  console.log('首刻起步样本未观察到会合或合击，旧实现缺少计数时按零输出。')
const show = (...keys) => console.table(rows, ['队伍', '会合', ...keys])
show('会合刻', '全境合击', '遭合击', '截援', '合击胜负逃', '合击受伤', '总胜负逃', '伤员夜', '余钱')
console.log('救车为本团实际保护的车次。商败含空车，被劫和商交只计自治商队货物。')
show('救车', '商败', '载货败', '被劫', '商交', '缺货')
if (offsets) {
  console.log(
    '首令延后 0–7 刻。遭合击局为八局中本团遇到合击的局数，其余均为同延迟默认减禁用的差值范围。',
  )
  console.table(summary)
  const compare = (a, b) => {
    const pair = byPolicy.get(a).map((v, i) => [v, byPolicy.get(b)[i]])
    const advantage = (field, d = 1) => {
      const values = pair.map(([x, y]) => d * (x[field] - y[field]))
      return [
        values.filter((n) => n > 0).length,
        values.filter((n) => !n).length,
        values.filter((n) => n < 0).length,
      ].join('/')
    }
    return {
      前者: a,
      对照: b,
      胜场多: advantage('胜'),
      脱离少: advantage('逃', -1),
      伤员夜少: advantage('伤员夜', -1),
      余钱多: advantage('余钱'),
      商货被劫少: advantage('被劫', -1),
    }
  }
  console.log('开启会合，同一时点改变命令。依次为前者占优、持平、落后的时点数。')
  console.table([
    compare('增卫择机', '增卫巡路'),
    compare('增斥求胜', '增斥巡路'),
    compare('增斥截援', '增斥巡路'),
    compare('增斥截援', '增斥求胜'),
  ])
}
