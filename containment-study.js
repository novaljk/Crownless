// Compare actual interceptions, not what the selected order promised to do.
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { createClock, sync } from './src/clock.js'
import { mastery } from './src/mastery.js'

const days = Number(process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 84)
const offsets = process.argv.includes('--offsets')
const counter = !process.argv.includes('--no-counter')
const end = days * 4
assert(
  Number.isInteger(days) && Number.isSafeInteger(end) && days >= (offsets ? 3 : 1),
  '天数须为正整数，延迟七刻后招人再出发至少需三日',
)
const names = { hold: '迎战', split: '斥截', guard: '卫截', safe: '择机', turn: '同伤转胜' }
const copy = (x) => JSON.parse(JSON.stringify(x))

function replay(saved, w, tag) {
  // All manual orders (including the optional purchase) precede this save.
  const clock = createClock(0)
  clock.running = true
  const until = clock.ms * (end - saved.tick)
  while (clock.at < until) sync(clock, Math.min(clock.at + 86400000, until), () => tick(saved))
  assert.equal(
    sync(clock, until, () => tick(saved)),
    0,
  )
  assert.deepEqual(copy(saved), copy(w), tag + ' 离线不一致')
}

function trial(hire, response, delay = 0, drill = false) {
  const w = createWorld()
  if (!counter) w.counter = false
  if (!hire) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const t = w.totals
  const label = hire
    ? (hire === 'guard' ? '增卫' : '增斥') + names[response] + (drill ? '合练' : '')
    : '无玩家'
  const tag = label + ' 延后' + delay
  const issue = (cmd) => assert(command(w, cmd), tag + ' 命令被拒 ' + JSON.stringify(cmd))
  let saved,
    bought = null,
    nights = 0,
    hurt = 0,
    guided = 0,
    guards = 0
  let full = 0,
    partial = 0,
    failed = 0,
    blocked = 0
  const joint = [0, 0, 0]
  while (w.tick < end) {
    if (a && w.tick === delay) issue({ type: 'recruit', role: hire })
    if (a && w.tick === delay + 1) {
      assert.equal(a.units.at(-1).role, hire)
      issue({ type: 'stance', value: 'adaptive' })
      issue({ type: 'formation', value: 'line' })
      issue({ type: 'response', value: response })
      issue({ type: 'patrol' })
    }
    if (drill && bought === null && w.tick > delay) {
      const option = mastery(w, a).options.find((o) => o.id === 'drill')
      if (!option.reason) {
        const cash = a.cash
        issue({ type: 'mastery', id: 'drill' })
        assert.equal(a.mastery.drill, 1)
        assert.equal(cash - a.cash, option.price)
        bought = w.tick
      }
    }
    if (!delay && !saved && w.tick >= end / 2 && (!drill || bought !== null)) saved = copy(w)
    const { playerWins, losses, escapes } = t
    tick(w)
    if (!a) continue
    if (w.tick % 4 === 0) nights += a.units.filter((u) => u.wounded > 0).length
    const result = [t.playerWins - playerWins, t.losses - losses, t.escapes - escapes]
    const r = w.battles?.[0]
    const fresh = r?.tick === w.tick
    assert.equal(result[0] + result[1] + result[2], Number(fresh), tag)
    if (!fresh) continue
    const injuries = r.us.ranks.filter((u) => u.hurt > 0).length
    hurt += injuries
    const h = r.support
    if (!h) continue
    joint[result.indexOf(1)]++
    if (h.guided) guided++
    assert(counter || !h.guided, tag)
    if (!h.cut) continue
    assert(response !== 'hold' && h.count > 0, tag)
    assert(Number.isInteger(h.blocked) && h.blocked >= 0 && h.blocked <= h.count, tag)
    blocked += h.blocked
    assert(['guard', 'scout'].includes(h.role), tag)
    if (response === 'safe') assert(result[0] && !injuries, tag + ' 择机未实现无伤胜')
    else if (response === 'turn') assert.equal(result[0], 1, tag)
    else assert.equal(h.role, response === 'split' ? 'scout' : 'guard', tag)
    if (h.role === 'guard') guards++
    if (h.blocked === h.count) full++
    else if (h.blocked) partial++
    else failed++
  }
  if (saved) replay(saved, w, tag)
  const cuts = full + partial + failed
  const met = joint[0] + joint[1] + joint[2]
  assert.equal(met, t.playerJoint ?? 0, tag)
  assert.equal(cuts, t.playerCuts ?? 0, tag)
  assert.equal(blocked, t.playerBlocked ?? 0, tag)
  assert.equal(guided, t.guided ?? 0, tag)
  assert.equal(hurt, t.injuries, tag)
  return {
    方案: label,
    购入刻末: bought ?? (drill ? '未购' : '—'),
    合击: met,
    带路: guided,
    分兵: cuts,
    斥卫: [cuts - guards, guards].join('/'),
    全拦: full,
    部分: partial,
    失手: failed,
    合击胜负逃: joint.join('/'),
    总胜负逃: [t.playerWins, t.losses, t.escapes].join('/'),
    伤员夜: nights,
    余钱: a?.cash ?? null,
    救车: t.playerStops,
    商败: t.merchantLosses,
    被劫: t.merchantStolen,
    商交: t.merchantSales,
    离线: !!saved,
  }
}

const rows = [trial(null)]
const summary = []
for (const hire of ['guard', 'scout']) {
  const cases = Object.keys(names).map((response) => [response, false])
  if (hire === 'guard') cases.push(['safe', true])
  const runs = Array.from({ length: offsets ? 8 : 1 }, (_, d) =>
    cases.map(([response, drill]) => trial(hire, response, d, drill)),
  )
  rows.push(...runs[0])
  if (!offsets) continue
  for (let i = 1; i < cases.length; i++) {
    // Isolate the effect of buying drill from the effect of changing orders.
    const ref = cases[i][1] ? cases.findIndex(([r]) => r === 'safe') : 0
    const delta = (key) => runs.map((group) => group[i][key] - group[ref][key])
    const compare = (key, sign) => {
      const diff = delta(key).map((n) => n * sign)
      return [
        diff.filter((n) => n > 0).length,
        diff.filter((n) => !n).length,
        diff.filter((n) => n < 0).length,
      ].join('/')
    }
    summary.push({
      方案: runs[0][i].方案,
      对照: runs[0][ref].方案,
      有分兵局: runs.filter((g) => g[i].分兵).length,
      购入局: cases[i][1] ? runs.filter((g) => Number.isInteger(g[i].购入刻末)).length : '—',
      伤员夜少: compare('伤员夜', -1),
      余钱多: compare('余钱', 1),
      现金差: Math.min(...delta('余钱')) + '至' + Math.max(...delta('余钱')),
      商败少: compare('商败', -1),
      被劫少: compare('被劫', -1),
    })
  }
}
console.log(
  `第 ${days} 日夜末 · 引路${counter ? '默认' : '禁用'}。首刻招人，次刻应变齐进巡路。合练在首次点数和资金均足时购买一级。`,
)
console.log('合击含脱离，仅计本团。斥卫为两种实际分兵次数，全／部分／失手只计已派人截援。')
console.table(rows, [
  '方案',
  '购入刻末',
  '合击',
  '带路',
  '分兵',
  '斥卫',
  '全拦',
  '部分',
  '失手',
  '合击胜负逃',
  '总胜负逃',
])
console.log('伤员夜按夜末仍负伤的人次累计，被劫与交货为自治商队件数。离线列表示已核验中途读档。')
console.table(rows, ['方案', '伤员夜', '余钱', '救车', '商败', '被劫', '商交', '离线'])
if (offsets) {
  console.log(
    '延后 0–7 刻。逐项为方案较同一时点对照占优／持平／落后的局数，现金差为方案减对照，单位 G。',
  )
  console.table(summary)
}
