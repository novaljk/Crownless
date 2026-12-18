// 比较照常出勤、停下休整、返镇和限价治疗。对照同一天结束，赶路和就医都占用时间。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { goods } from './src/market.js'
import { createClock, sync } from './src/clock.js'

const offline = process.argv.includes('--offline')
const offsets = process.argv.includes('--offsets')
const days = Number(
  process.argv.slice(2).find((arg) => arg !== '--offsets' && arg !== '--offline') ?? 365,
)
assert(
  Number.isInteger(days) && Number.isSafeInteger(days * 4) && days >= (offsets ? 2 : 1),
  '请输入正整数天数，延后七刻至少需要两天',
)
const types = Object.keys(goods)
const jobs = [
  ['三人巡路', 'patrol'],
  ['增卫巡路', 'patrol', 'guard'],
  ['三人跑商', 'trade'],
  ['增脚夫巡路', 'patrol', 'porter'],
]
const policies = [
  ['照常', 'continue', 0],
  ['就地', 'camp', 0],
  ['返镇', 'town', 0],
  ['返镇10', 'town', 10],
  ['返镇14', 'town', 14],
  ['返镇18', 'town', 18],
]

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻指令被拒绝 ${JSON.stringify(cmd)}`)
}

// 货物更换持有人时总量不变。工具制成器械、药材用于治疗时分别记入已消耗量。
function inventory(w) {
  const totals = Object.fromEntries(types.map((g) => [g, 0]))
  function count(stock, cash, capacity = Infinity) {
    assert(Number.isSafeInteger(cash) && cash >= 0, `第 ${w.tick} 刻资金异常`)
    let load = 0
    for (const g of types) {
      assert(Number.isSafeInteger(stock[g]) && stock[g] >= 0, `第 ${w.tick} 刻的${goods[g]}异常`)
      totals[g] += stock[g]
      load += stock[g]
    }
    assert(load <= capacity, `第 ${w.tick} 刻超载`)
  }
  for (const m of Object.values(w.markets)) count(m.stock, m.cash)
  for (const a of w.actors) {
    count(a.cargo, a.cash, a.capacity)
    for (const u of a.units)
      assert(Number.isSafeInteger(u.wounded) && u.wounded >= 0, `第 ${w.tick} 刻伤期异常`)
  }
  for (const stores of [w.depots, w.rivals])
    for (const d of Object.values(stores ?? {})) count(d.cargo, d.cash, d.capacity)
  return totals
}

function study(job, [label, care, cap], delay = 0) {
  const w = createWorld()
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const [name, type, role] = job ?? ['无玩家']
  const tag = `${name} ${label} 延后${delay}刻`
  const expected = inventory(w)
  const t = w.totals
  let woundedNights = 0,
    shortNights = 0,
    shortage = 0,
    used = 0,
    produced = 0
  function advance() {
    if (role && w.tick === delay) order(w, { type: 'recruit', role })
    if (a && w.tick === delay + (role ? 1 : 0)) {
      if (role) assert.equal(a.units.at(-1).role, role)
      order(w, { type: 'stance', value: 'adaptive' })
      order(w, { type: 'flank', value: role ? 'always' : 'off' })
      order(w, { type: 'care', value: care })
      order(w, { type: 'careMax', value: cap })
      order(w, { type })
    }

    const before = t.treatments
    const money = t.herbSpent
    const position = a?.pos
    tick(w)
    for (const n of [t.treatments, t.herbSpent, t.careTicks, t.woundedFights, t.woundedLosses])
      assert(Number.isSafeInteger(n) && n >= 0, tag + ' 统计缺失或为负')
    const treated = t.treatments - before
    const price = t.herbSpent - money
    if (treated) {
      assert.equal(treated, 1, tag + ' 一刻只能治疗一人')
      assert(w.markets[position] && a.pos === position, tag + ' 治疗必须占用同城一刻')
      assert(price > 0 && price <= cap, tag + ' 药费不符')
    } else assert.equal(price, 0, tag + ' 未治疗却扣费')
    assert(t.woundedLosses <= t.losses && t.woundedLosses <= t.woundedFights, tag)
    assert(t.woundedFights <= t.playerWins + t.losses, tag)

    if (w.tick % 4 === 0) {
      if (a) {
        woundedNights += a.units.filter((u) => u.wounded > 0).length
        if (a.shortfall > 0) shortNights++
      }
      for (const { last } of Object.values(w.markets)) {
        assert.equal(last.day, w.tick / 4)
        shortage += last.shortage.herb
        used += last.consumed.herb
        produced += last.produced.herb
        for (const g of types) expected[g] += last.produced[g] - last.consumed[g]
      }
    }
    const actual = inventory(w)
    actual.tools += t.kits
    actual.herb += t.treatments
    for (const g of types)
      assert.equal(actual[g], expected[g], `${tag} 第 ${w.tick} 刻${goods[g]}不守恒`)
  }
  if (offline) {
    if (role) advance()
    const clock = { ...createClock(0), running: true }
    assert.equal(sync(clock, 72 * 3600 * 1000, advance), 51840)
  } else while (w.tick < days * 4) advance()
  return {
    队伍: name,
    方案: job ? label : '—',
    余钱: a?.cash ?? null,
    胜: t.playerWins,
    负: t.losses,
    新伤: t.injuries,
    带伤战: t.woundedFights,
    带伤败: t.woundedLosses,
    伤员夜: woundedNights,
    休养刻: t.careTicks,
    医治: t.treatments,
    药费: t.herbSpent,
    欠饷夜: shortNights,
    本团交货: t.playerSales,
    商队败: t.merchantLosses,
    产药: produced,
    居民用药: used,
    居民缺药: shortage,
    全境缺货: t.missed,
  }
}

if (offline) {
  console.log('增卫后或三人直接开始，以每刻 5 秒离线 72 小时，按刻核账。')
  console.table(
    [study(jobs[1], policies[0]), study(jobs[1], policies[4]), study(jobs[0], policies[4])],
    ['队伍', '方案', '胜', '负', '带伤战', '带伤败', '休养刻', '医治', '药费', '余钱'],
  )
} else {
  const rows = [study(null, policies[0])]
  for (const job of jobs) for (const policy of policies) rows.push(study(job, policy))
  console.log(`第 ${days} 日夜末 · 全部应变。增卫和增脚夫先招一人并一律包抄，三人组不包抄。`)
  console.log('返镇后的数字为草药限价，无数字不购药。伤员夜按每晚恢复后仍未痊愈的人数累计。')
  console.table(rows, [
    '队伍',
    '方案',
    '胜',
    '负',
    '新伤',
    '带伤战',
    '带伤败',
    '伤员夜',
    '休养刻',
    '医治',
    '药费',
  ])
  console.table(rows, [
    '队伍',
    '方案',
    '余钱',
    '欠饷夜',
    '本团交货',
    '商队败',
    '产药',
    '居民用药',
    '居民缺药',
    '全境缺货',
  ])

  if (offsets) {
    // 复用零延迟结果，只对三人巡路比较三种休养方式和一档购药上限。
    const subset = policies.filter(([, , cap]) => !cap || cap === 14)
    const summary = []
    for (let delay = 0; delay < 8; delay++) {
      const cases = subset.map((policy) =>
        delay
          ? study(jobs[0], policy, delay)
          : rows.find((r) => r.队伍 === jobs[0][0] && r.方案 === policy[0]),
      )
      const column = (key) => cases.map((r) => r[key]).join('/')
      summary.push({
        延后: delay,
        余钱: column('余钱'),
        伤员夜: column('伤员夜'),
        带伤败: column('带伤败'),
        商队败: column('商队败'),
        居民缺药: column('居民缺药'),
        药费: cases.at(-1).药费,
      })
    }
    console.log(
      '三人巡路首令延后 0–7 刻。各栏依次为照常、就地、返镇不购药、返镇限价14。仅最后一组有药费。',
    )
    console.table(summary)
  }
}
