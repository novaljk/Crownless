// 同一开局，改变首令时点。后发组少跑几刻，组内四种阵形同刻开跑、同日结束。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { createClock, sync } from './src/clock.js'

const days = Number(process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 84)
const forget = process.argv.includes('--forget')
function step(w) {
  tick(w)
  if (forget && w.battles?.[0]?.tick === w.tick) {
    for (const a of w.actors) if (a.kind === 'raider') for (const u of a.units) delete u.read
  }
}
const phases = process.argv.includes('--offsets') ? 8 : 1
const end = days * 4
assert(
  Number.isInteger(days) && Number.isSafeInteger(end) && end > phases,
  '天数须为正整数，延后七刻后招人再出发至少需要三日',
)
const jobs = [
  { name: '三人应变' },
  { name: '三人守势', guard: true },
  { name: '三人护商', escort: true },
  { name: '增卫应变', hire: 'guard' },
  { name: '增斥应变', hire: 'scout' },
]
const labels = { line: '齐进', shield: '顶盾', skirmish: '游击', orders: '分地形' }
const forms = Object.keys(labels)
const copy = (value) => JSON.parse(JSON.stringify(value))

function trial(job, form, delay = 0) {
  const w = createWorld()
  if (process.argv.includes('--solo')) w.rally = false
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const tag = [job?.name ?? '无玩家', labels[form], delay].join('/')
  const issue = (cmd) => assert(command(w, cmd), tag + ' 命令被拒 ' + JSON.stringify(cmd))
  const t = w.totals
  const duel = { win: 0, loss: 0, tie: 0 }
  let saved,
    fights = 0,
    retreats = 0,
    hurt = 0,
    wounded = 0,
    disabled = 0
  while (w.tick < end) {
    if (job?.hire && w.tick === delay) issue({ type: 'recruit', role: job.hire })
    if (job && w.tick === delay + (job.hire ? 1 : 0)) {
      if (job.hire) assert.equal(player.units.at(-1).role, job.hire)
      issue({ type: 'stance', value: job.guard ? 'guard' : 'adaptive' })
      issue({ type: 'formation', value: form })
      issue(job.escort ? { type: 'escort', id: 'cart' } : { type: 'patrol' })
    }
    step(w)
    // Save between daily settlements. Catch up through the production clock,
    // then compare the full serialized world including the most recent battles.
    if (!delay && w.tick === end / 2 + 1) saved = copy(w)
    if (!player) continue
    if (w.tick % 4 === 0) wounded += player.units.filter((u) => u.wounded > 0).length
    const r = w.battles?.[0]
    if (r?.tick !== w.tick) continue
    fights++
    const injuries = r.us.ranks.filter((u) => u.hurt > 0).length
    hurt += injuries
    const o = r.opening
    if (!o) continue
    assert.equal(o.formation, form === 'orders' ? r.formation : form, tag)
    if (o.disabled) {
      disabled++
      continue
    }
    assert(form !== 'line' && Object.hasOwn(duel, o.result), tag)
    duel[o.result]++
    const lead = r.us.ranks[o.lead]
    assert.equal(lead.gain, 1, tag)
    assert.equal(r.them.ranks[o.rival].gain, 1, tag)
    if (o.injury > 0) {
      assert.equal(lead.hurt, o.injury, tag)
      assert(!lead.main, tag + ' 受伤先锋仍在主阵')
      retreats++
    }
  }
  if (saved) {
    const clock = createClock(0)
    clock.running = true
    const count = end - saved.tick
    const until = count * clock.ms
    let advanced = 0
    while (clock.at < until)
      advanced += sync(clock, Math.min(until, clock.at + 86400000), () => step(saved))
    assert.equal(advanced, count)
    assert.equal(
      sync(clock, until, () => tick(saved)),
      0,
    )
    assert.deepEqual(copy(saved), copy(w), tag + ' 离线读档与在线推进不一致')
  }
  assert.equal(fights, t.playerWins + t.losses + t.escapes, tag)
  assert.equal(hurt, t.injuries, tag + ' 伤者人次与战报不符')
  return {
    队伍: job?.name ?? '无玩家',
    阵形: labels[form] ?? '—',
    先锋: duel.win + duel.tie + duel.loss,
    胜平负: [duel.win, duel.tie, duel.loss].join('/'),
    伤退: retreats,
    未出: disabled,
    胜: t.playerWins,
    负: t.losses,
    逃: t.escapes,
    新伤: hurt,
    伤员夜: wounded,
    余钱: player?.cash ?? null,
    救车: t.playerStops,
    商败: t.merchantLosses,
    被劫: t.merchantStolen,
    商交: t.merchantSales,
    缺货: t.missed,
  }
}

const rows = [trial(null)]
const paired = []
for (const job of jobs) {
  const runs = Array.from({ length: phases }, (_, delay) => forms.map((f) => trial(job, f, delay)))
  rows.push(...runs[0])
  if (phases === 1) continue
  // Count ties separately. A mean can hide a reversal at a different departure time.
  for (const [i, j] of [
    [1, 0],
    [2, 0],
    [2, 1],
    [3, 0],
    [3, 1],
  ]) {
    function compare(key, direction = 1) {
      const diff = runs.map((group) => (group[i][key] - group[j][key]) * direction)
      return [
        diff.filter((d) => d > 0).length,
        diff.filter((d) => d === 0).length,
        diff.filter((d) => d < 0).length,
      ].join('/')
    }
    const money = runs.map((group) => group[i].余钱 - group[j].余钱)
    paired.push({
      队伍: job.name,
      对照: labels[forms[i]] + '比' + labels[forms[j]],
      胜场多: compare('胜'),
      伤员夜少: compare('伤员夜', -1),
      余钱多: compare('余钱'),
      现金差范围: Math.min(...money) + '至' + Math.max(...money),
      商败少: compare('商败', -1),
      被劫少: compare('被劫', -1),
      商交多: compare('商交'),
    })
  }
}
console.log(
  `敌军会合${process.argv.includes('--solo') ? '关' : '开'} · 敌兵记忆${forget ? '关' : '开'} · 第 ${days} 日夜末 · 首刻下令。护商为应变护银秤，其余巡路。增员组先招一人，次刻出发。均照常行动。`,
)
console.log(
  '先锋列为实际对决，胜平负只计先锋，伤退为先锋受伤退出，未出只计战报明确记载的无法出阵。伤员夜按夜结后仍负伤计。',
)
console.table(rows, [
  '队伍',
  '阵形',
  '先锋',
  '胜平负',
  '伤退',
  '未出',
  '胜',
  '负',
  '逃',
  '新伤',
  '伤员夜',
])
console.log(
  '救车为本团实际护住的商车。商败含空车，被劫与商交只统计自治商队货物件数。零延迟各组已验证中途读档离线与在线一致。',
)
console.table(rows, ['队伍', '阵形', '余钱', '救车', '商败', '被劫', '商交', '缺货'])
if (paired.length) {
  console.log(
    '首令延后 0–7 刻。各指标依次为前者占优／持平／落后的时点数。现金差为前者减后者，单位 G。时点不是独立随机样本。',
  )
  console.table(paired)
}
