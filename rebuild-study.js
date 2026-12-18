import { lastDecisive, reportAt } from './src/combat-log.js'
// One manual intervention after the first defeat (or first recovery order).
// No free roster edits, no command retries and no resumption by the script.
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { roles } from './src/company.js'
import { towns } from './src/map.js'
import { createClock, sync } from './src/clock.js'

const days = Number(process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 84)
const late = process.argv.includes('--late')
const offsets = process.argv.includes('--offsets')
const end = days * 4
assert(
  Number.isInteger(days) && Number.isSafeInteger(end) && days >= (offsets ? 2 : 1),
  '请输入正整数天数，延后七刻至少需要两天',
)
const policies = [
  { name: '原令' },
  { name: '求胜', stance: 'press' },
  { name: '应变返镇', stance: 'adaptive', town: true },
  { name: '顶盾应变返镇', formation: 'shield', stance: 'adaptive', town: true },
  { name: '补卫', role: 'guard' },
  { name: '补斥', role: 'scout' },
  { name: '补卫求胜', role: 'guard', stance: 'press' },
]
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
  assert.deepEqual(copy(saved), copy(live), tag + ' 离线续跑与在线不一致')
}

function study(mode, policy = {}, delay = 0) {
  const w = createWorld()
  if (!mode) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const name = !mode ? '无玩家' : mode === 'patrol' ? '巡路' : '护银秤'
  const tag = [name, policy.name, delay].join('/')
  const issue = (cmd) => assert(command(w, cmd), tag + ' 命令被拒 ' + JSON.stringify(cmd))
  const t = w.totals
  let saved,
    trigger = null,
    hired = null,
    injured = 0,
    recovering = 0,
    short = 0
  let joint = 0,
    jointLoss = 0
  while (w.tick < end) {
    if (a && w.tick === delay) {
      issue({ type: 'stance', value: 'guard' })
      issue(mode === 'escort' ? { type: mode, id: 'cart' } : { type: mode })
    }
    const cash = a?.cash
    const losses = t.losses
    tick(w)
    if (!a) {
      if (w.tick === end / 2) saved = copy(w)
      continue
    }
    if (w.tick <= delay) continue
    if (w.tick % 4 === 0) {
      injured += a.units.filter((u) => u.wounded > 0).length
      recovering += Number(!!a.recovering)
      short += Number(a.shortfall > 0)
    }
    const r = w.battles?.[0]
    if (r?.tick === w.tick && r.support) {
      joint++
      jointLoss += t.losses - losses
    }
    if (trigger === null && (late ? a.recovering : t.losses > losses)) {
      trigger = w.tick
      if (policy.stance) issue({ type: 'stance', value: policy.stance })
      if (policy.formation) issue({ type: 'formation', value: policy.formation })
      if (policy.town) {
        issue({ type: 'care', value: 'town' })
        issue({ type: 'careMax', value: 0 })
      }
      if (policy.role) {
        issue({ type: 'rebuild', role: policy.role })
        assert(a.rebuild, tag)
      }
      // Save immediately after acceptance, before the first rebuilding tick.
      if (!delay) saved = copy(w)
    }
    assert.equal(a.mode, mode, tag + ' 原任务丢失')
    if (mode === 'escort') assert.equal(a.job?.id, 'cart', tag)
    if (a.units.length > 3 && hired === null) {
      hired = w.tick
      const price = roles[policy.role]?.price
      assert(trigger !== null && hired > trigger && towns[a.pos], tag)
      assert.equal(a.units[3].role, policy.role, tag)
      assert.equal(w.lastRebuild?.tick, hired, tag)
      assert.equal(w.lastRebuild.role, policy.role, tag)
      assert.equal(w.lastRebuild.price, price, tag)
      assert(!a.rebuild, tag + ' 招募完成后仍在补员')
      // In these groups there are no depots, contracts or same-tick shop orders.
      const paid = w.tick % 4 === 0 ? a.lastPaid : 0
      assert.equal(cash - a.cash - paid, price, tag + ' 招募扣款不符')
      assert(a.cash + paid >= 6 * a.units.length, tag + ' 招募时未留足六日薪饷')
    }
    assert.equal(a.units.length, hired === null ? 3 : 4, tag)
    assert.equal(t.rebuildHires ?? 0, Number(hired !== null), tag)
    assert.equal(t.rebuildSpent ?? 0, hired === null ? 0 : roles[policy.role].price, tag)
    if (!delay && trigger === null && w.tick === end / 2) saved = copy(w)
  }
  if (saved) replay(saved, w, tag)
  assert.equal(joint, t.playerJoint ?? 0, tag)
  if (policy.town) assert.equal(t.herbSpent, 0, tag)
  const rebuilding = t.rebuildTicks ?? 0
  if (hired !== null) assert(rebuilding > 0, tag)
  const decisive = lastDecisive(w)
  if (a) {
    const run = w.automation.current
    assert.equal(run.rebuildSpent ?? 0, t.rebuildSpent, tag)
    assert.equal(run.rebuildTicks ?? 0, rebuilding, tag)
    assert.equal(t.decisiveHires ?? 0, Number(Boolean(decisive)), tag)
    if (decisive) {
      assert.equal(decisive.decisive.joined, hired, tag)
      assert.equal(reportAt(w, decisive.tick), decisive, tag)
      assert.equal(decisive.plan.outcome, 'win', tag)
      assert.notEqual(decisive.decisive.without.outcome, 'win', tag)
    }
  }
  return {
    任务: name,
    助胜刻: decisive?.tick ?? '—',
    带伤败: t.woundedLosses ?? 0,
    选择: policy.name ?? '—',
    触发刻: trigger ?? '—',
    入队刻: hired ?? (a?.rebuild ? '未完' : '—'),
    补员刻: rebuilding,
    招募费: t.rebuildSpent ?? 0,
    胜: t.playerWins,
    败: t.losses,
    逃: t.escapes,
    遭合击: joint,
    合击败: jointLoss,
    伤员夜: injured,
    筹饷夜: recovering,
    欠饷夜: short,
    余钱: a?.cash ?? null,
    救车: t.playerStops,
    商败: t.merchantLosses,
    被劫: t.merchantStolen,
    商交: t.merchantSales,
  }
}

const rows = [study(null)]
const summary = []
for (const mode of ['escort', 'patrol']) {
  const runs = Array.from({ length: offsets ? 8 : 1 }, (_, delay) =>
    policies.map((policy) => study(mode, policy, delay)),
  )
  rows.push(...runs[0])
  if (!offsets) continue
  for (const group of runs) {
    for (const r of group) assert.equal(r.触发刻, group[0].触发刻)
  }
  for (let i = 1; i < policies.length; i++) {
    const diff = (key) => runs.map((g) => g[i][key] - g[0][key])
    const compare = (key, direction) => {
      const d = diff(key).map((n) => n * direction)
      return [
        d.filter((n) => n > 0).length,
        d.filter((n) => !n).length,
        d.filter((n) => n < 0).length,
      ].join('/')
    }
    summary.push({
      任务: runs[0][i].任务,
      选择: policies[i].name,
      触发局: runs.filter((g) => g[i].触发刻 !== '—').length,
      入队局: policies[i].role ? runs.filter((g) => Number.isInteger(g[i].入队刻)).length : '—',
      少败: compare('败', -1),
      少伤员夜: compare('伤员夜', -1),
      少筹饷夜: compare('筹饷夜', -1),
      多余钱: compare('余钱', 1),
      少被劫: compare('被劫', -1),
      多救车: compare('救车', 1),
    })
  }
}
console.log(
  `第 ${days} 日夜末 · 三人守势，${late ? '首次进入筹饷' : '首次落败'}后只干预一次，应变返镇不购药。首刻组已验证离线读档。`,
)
console.log('触发与入队按刻末标记，补员刻为累计占用。筹饷夜按夜末筹饷状态，伤员夜按夜末仍负伤人次。')
const show = (...keys) => console.table(rows, ['任务', '选择', ...keys])
show('触发刻', '入队刻', '助胜刻', '补员刻', '招募费', '余钱', '筹饷夜', '欠饷夜', '伤员夜')
show('胜', '败', '带伤败', '逃', '遭合击', '合击败', '救车', '商败', '被劫', '商交')
if (offsets) {
  console.log('延后 0–7 刻，相对同起点原令占优／持平／落后的局数。未触发和未完成也计入八局。')
  console.table(summary)
}
