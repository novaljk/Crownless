// Same start and end tick within each comparison. A saved cart is a real
// interception, not a payment. Track losses of the escort and of the merchant separately.
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { createClock, sync } from './src/clock.js'

const days = Number(process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 84)
const offsets = process.argv.includes('--offsets')
const end = days * 4
assert(
  Number.isInteger(days) && Number.isSafeInteger(end) && days >= (offsets ? 3 : 1),
  '天数须为正整数，延迟七刻后招人再出发至少需三日',
)
const jobs = [
  { name: '三人防守援商' },
  { name: '增斥应变援商', hire: true },
  { name: '三人防守随车', escort: true },
  { name: '增斥应变随车', escort: true, hire: true },
]
if (process.argv.includes('--wait') || process.argv.includes('--stay'))
  jobs.push(...jobs.filter((j) => j.escort).map((j) => ({ ...j, wait: true, name: j.name + '等候' })))
if (process.argv.includes('--stay'))
  jobs.push(...jobs.filter((j) => j.wait).map((j) => ({ ...j, stay: true, name: j.name + '先护' })))
const policies = { off: '原令', valuable: '贵货', all: '全部' }
const copy = (w) => JSON.parse(JSON.stringify(w))
function replay(saved, live, tag) {
  const clock = createClock(0)
  clock.running = true
  const until = (end - saved.tick) * clock.ms
  while (clock.at < until) sync(clock, Math.min(clock.at + 86400000, until), () => tick(saved))
  assert.equal(
    sync(clock, until, () => tick(saved)),
    0,
  )
  assert.deepEqual(copy(saved), copy(live), tag + ' 中途读档离线不同步')
}

function trial(job, policy, delay = 0) {
  const w = createWorld()
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const cart = w.actors.find((a) => a.id === 'cart')
  const t = w.totals
  const tag = [job?.name ?? '无玩家', policy, delay].join('/')
  const issue = (cmd) => assert(command(w, cmd), tag + ' 命令被拒 ' + JSON.stringify(cmd))
  let saved,
    nights = 0,
    injuries = 0,
    stops = 0,
    losses = 0,
    stolen = 0
  let silver = 0,
    apart = 0,
    escaped = 0,
    cross = 0
  while (w.tick < end) {
    if (job?.hire && w.tick === delay) issue({ type: 'recruit', role: 'scout' })
    if (player && w.tick === delay + (job.hire ? 1 : 0)) {
      if (job.hire) assert.equal(player.units.at(-1).role, 'scout', tag)
      issue({ type: 'stance', value: job.hire ? 'adaptive' : 'guard' })
      issue({ type: 'convoy', value: policy })
      if (job.stay) issue({ type: 'stayLoaded', value: true })
      if (job.wait) issue({ type: 'regroup', value: true })
      if (!job.escort) issue({ type: 'reliefFirst', value: true })
      issue(job.escort ? { type: 'escort', id: 'cart' } : { type: 'patrol' })
    }
    const together = cart.pos === player?.pos
    const { playerWins, losses: lost, escapes, convoyCommits = 0, convoySaves = 0, convoyValue = 0 } = t
    tick(w)
    if (!delay && w.tick === end / 2 + 1) saved = copy(w)
    if (player && w.tick % 4 === 0) nights += player.units.filter((u) => u.wounded).length
    const r = w.battles?.[0]
    const fresh = r?.tick === w.tick
    assert.equal(t.playerWins - playerWins + t.losses - lost + t.escapes - escapes, Number(fresh), tag)
    if (fresh) injuries += r.us.ranks.filter((u) => u.hurt > 0).length
    // A wagon can be hit when crossing into town, even if it does not
    // appear in this tick's road traffic. Count actual recorded outcomes.
    const before = stops
    for (const e of w.roadOutcomes ?? []) {
      if (e.tick !== w.tick) continue
      if (e.outcome === 'player') stops++
      if (e.outcome !== 'loss') continue
      losses++
      stolen += e.stolen
      if (e.cross) cross++
      if (e.merchant === cart.id) {
        silver++
        if (player && !together) apart++
      }
      if (fresh && t.escapes > escapes && r.enemy === e.enemy) escaped++
    }
    const commit = (t.convoyCommits ?? 0) - convoyCommits
    const saves = (t.convoySaves ?? 0) - convoySaves
    const value = (t.convoyValue ?? 0) - convoyValue
    assert(commit === 0 || (commit === 1 && fresh && policy && policy !== 'off'), tag)
    assert(saves >= 0 && saves <= stops - before && (!saves || commit), tag)
    assert(Number.isSafeInteger(value) && (saves ? value > 0 : value === 0), tag)
    assert.equal(stops, t.playerStops, tag)
    assert.equal(losses, t.merchantLoadedLosses, tag)
    assert.equal(stolen, t.merchantStolen, tag)
    assert.equal(injuries, t.injuries, tag)
  }
  if (player)
    for (const k of [
      'convoyCommits',
      'convoySaves',
      'convoyValue',
      'regroupTicks',
      'escortLosses',
      'escortLost',
    ])
      assert.equal(w.automation.current[k] ?? 0, t[k] ?? 0, tag + k)
  if (saved) replay(saved, w, tag)
  return {
    队伍: job?.name ?? '无玩家',
    方针: policies[policy] ?? '—',
    团失货: t.playerStolen ?? 0,
    卖缴获: t.spoilsIncome ?? 0,
    等候: t.regroupTicks ?? 0,
    护送败: t.escortLosses ?? 0,
    护送失货: t.escortLost ?? 0,
    变招: t.convoyCommits ?? 0,
    变招救: t.convoySaves ?? 0,
    免劫估值: t.convoyValue ?? 0,
    总救车: stops,
    胜负逃: [t.playerWins, t.losses, t.escapes].join('/'),
    伤员夜: nights,
    余钱: player?.cash ?? null,
    护卫费: t.fees,
    商败: t.merchantLosses,
    载货败: losses,
    对穿败: cross,
    银秤败: silver,
    分离败: player ? apart : null,
    同敌脱离败: escaped,
    被劫: stolen,
    商交: t.merchantSales,
  }
}

const rows = [trial(null)]
const summary = [],
  prior = new Map(),
  changes = []
for (const job of jobs) {
  const runs = Array.from({ length: offsets ? 8 : 1 }, (_, delay) =>
    Object.keys(policies).map((policy) => trial(job, policy, delay)),
  )
  rows.push(...runs[0])
  if (!offsets) continue
  if (job.escort) {
    const key = Number(!!job.hire)
    const base = prior.get(key)
    prior.set(key, runs)
    if (base)
      for (let i = 0; i < runs[0].length; i++) {
        const compare = (field, sign = 1) => {
          const d = runs.map((g, n) => (g[i][field] - base[n][i][field]) * sign)
          return [
            d.filter((x) => x > 0).length,
            d.filter((x) => x === 0).length,
            d.filter((x) => x < 0).length,
          ].join('/')
        }
        changes.push({
          改动: job.stay ? '变卖→先护' : '不等→等候',
          队伍: job.hire ? '增斥' : '三人',
          方针: runs[0][i].方针,
          护送失货少: compare('护送失货', -1),
          团失货少: compare('团失货', -1),
          余钱多: compare('余钱'),
          伤员夜少: compare('伤员夜', -1),
          救车多: compare('总救车'),
        })
      }
  }
  for (let i = 1; i < runs[0].length; i++) {
    const diff = (key) => runs.map((g) => g[i][key] - g[0][key])
    const compare = (key, sign) => {
      const d = diff(key).map((n) => n * sign)
      return [
        d.filter((n) => n > 0).length,
        d.filter((n) => !n).length,
        d.filter((n) => n < 0).length,
      ].join('/')
    }
    summary.push({
      队伍: job.name,
      方针: runs[0][i].方针,
      有变招局: runs.filter((g) => g[i].变招).length,
      救车多: compare('总救车', 1),
      伤员夜少: compare('伤员夜', -1),
      余钱多: compare('余钱', 1),
      被劫少: compare('被劫', -1),
      商败少: compare('商败', -1),
      商交多: compare('商交', 1),
    })
  }
}
console.log(`第 ${days} 日夜末。援商为巡路优先增援，随车护银秤。增斥先招人。首刻组中途读档离线一致。`)
console.log(
  '贵货以可劫货物基础估值至少 24 G 为准。变招救包含在总救车中，免劫估值不计入现金。伤员夜按夜末累计。',
)
const show = (...keys) => console.table(rows, ['队伍', '方针', ...keys])
show('变招', '变招救', '免劫估值', '总救车', '胜负逃', '伤员夜', '余钱', '护卫费')
console.log(
  '商败含空车。载货败中，分离败指银秤与本团刻初不同点，同敌脱离败指本团同刻避开同一敌人的商车败仗。各项可重叠。',
)
show(
  '团失货',
  '卖缴获',
  '等候',
  '护送败',
  '护送失货',
  '商败',
  '载货败',
  '对穿败',
  '银秤败',
  '分离败',
  '同敌脱离败',
  '被劫',
  '商交',
)
if (offsets) {
  console.log('首令延后 0–7 刻，各指标为相对同队同刻原令占优／持平／落后的局数。')
  console.table(summary)
}
if (changes.length) {
  console.log('固定出发刻、队伍和方针。等候比较均优先变卖，先护比较均允许等候。')
  console.table(changes)
}
