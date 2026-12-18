// 劫货改变物权，不能凭空改变产量。对照只切换劫货规则，其他行动照常结算。
import assert from 'node:assert/strict'
import { createWorld, command, tick } from './src/world.js'
import { goods } from './src/market.js'

const days = Number(process.argv[2] ?? 365)
assert(Number.isInteger(days) && days > 0 && Number.isSafeInteger(days * 4), '天数须为正整数')
const types = Object.keys(goods)
const scenarios = [
  ['无玩家', 0, null],
  ['三人跑商', 0, { type: 'trade' }],
  ['加固跑商', 0, { type: 'trade' }, true],
  ['见险加固', 0, { type: 'trade' }, 'risk'],
  ['增卫跑商', 1, { type: 'trade' }],
  ['三人巡路', 0, { type: 'patrol' }],
  ['三人护银秤', 0, { type: 'escort', id: 'cart' }],
  ['五人补防', 2, { type: 'contract' }],
]

function order(w, cmd) {
  assert(command(w, cmd), `第 ${w.tick} 刻拒绝指令 ${JSON.stringify(cmd)}`)
}

function inventory(w) {
  const totals = Object.fromEntries(types.map((g) => [g, 0]))
  function count(stock, id) {
    let load = 0
    for (const g of types) {
      const n = stock[g]
      assert(Number.isSafeInteger(n) && n >= 0, `第 ${w.tick} 刻 ${id} 的${goods[g]}数量异常`)
      totals[g] += n
      load += n
    }
    return load
  }
  for (const [id, m] of Object.entries(w.markets)) count(m.stock, id)
  for (const d of Object.values(w.rivals ?? {})) assert(count(d.cargo, d.owner) <= d.capacity)
  let held = 0
  for (const a of w.actors) {
    const load = count(a.cargo, a.id)
    assert(load <= a.capacity, `第 ${w.tick} 刻 ${a.name} 超载 ${load}/${a.capacity}`)
    const saved = a.secured?.count ?? 0
    assert(Number.isInteger(saved) && saved >= 0, '加固数量异常')
    if (saved) assert(saved <= a.cargo[a.secured.good], '加固件数超过实货')
    if (a.salvage)
      for (const g of types) assert(a.salvage[g] >= 0 && a.salvage[g] <= a.cargo[g], '代售缴获超过实货')
    if (a.kind === 'raider') held += load
  }
  return { totals, held }
}

function study(enabled, label, hires, job, secure = false, start = 0) {
  const w = createWorld()
  if (!enabled) w.plunder = false
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const player = w.actors.find((a) => a.kind === 'player')
  const expected = inventory(w).totals
  let held = 0,
    furnaceDays = 0
  while (w.tick < days * 4) {
    if (w.tick >= start && w.tick < start + hires) order(w, { type: 'recruit', role: 'guard' })
    if (job && w.tick === start + hires) {
      assert.equal(player.units.length, 3 + hires)
      order(w, { type: 'stance', value: 'adaptive' })
      if (secure) order(w, { type: 'secure', value: secure })
      if (job.type === 'contract') {
        order(w, { type: 'reserveDuty', value: true })
        order(w, { type: 'coverGaps', value: true })
      }
      order(w, job)
    }
    tick(w)
    const current = inventory(w)
    held = current.held
    const t = w.totals
    assert.equal(t.stolen, t.recovered + t.fenced + held, `${label} 第 ${w.tick} 刻劫货去向不符`)
    if (!enabled) assert.equal(t.stolen, 0, '禁劫时仍发生劫货')

    // 每天只计一次日结。炉料和成品已在各地生产、消耗中登记，无需再扣。
    if (w.tick % 4 === 0) {
      if (w.markets.iron.last.forged > 0) furnaceDays++
      for (const { last } of Object.values(w.markets)) {
        assert.equal(last.day, w.tick / 4)
        for (const g of types) expected[g] += last.produced[g] - last.consumed[g]
      }
    }
    for (const g of types)
      assert.equal(current.totals[g], expected[g], `${label} 第 ${w.tick} 刻${goods[g]}不守恒`)
  }
  const t = w.totals
  for (const key of [
    'stolen',
    'recovered',
    'fenced',
    'fenceIncome',
    'playerStolen',
    'playerRecovered',
    'merchantSales',
    'packed',
  ])
    assert(Number.isSafeInteger(t[key]) && t[key] >= 0, `${label} 统计异常 ${key}`)
  assert(t.playerStolen <= t.stolen && t.playerRecovered <= t.recovered)
  if (!t.fenced) assert.equal(t.fenceIncome, 0)
  return {
    开局: label,
    劫货: enabled ? '默认' : '禁用',
    被劫: t.stolen,
    夺回: t.recovered,
    销赃: t.fenced,
    敌队在手: held,
    销赃所得: t.fenceIncome,
    本团被劫: player ? t.playerStolen : null,
    本团夺回: player ? t.playerRecovered : null,
    加固批次: player ? t.packed : null,
    本团余钱: player?.cash ?? null,
    本团交货: player ? t.playerSales : null,
    本团余货: player ? Object.values(player.cargo).reduce((sum, n) => sum + n, 0) : null,
    商队交货: t.merchantSales,
    全境交锋: t.fights,
    全境缺货: t.missed,
    开炉日: furnaceDays,
  }
}

const rows = scenarios.flatMap((args) => [study(true, ...args), study(false, ...args)])
console.log(`第 ${days} 日夜末 · 玩家采用应变，增卫招一名卫士，五人补防招两名卫士并开启后备。`)
console.log('劫货按件次计。每刻核对敌队在手等于被劫减夺回和销赃，并检查运力及全境各类实物总量。')
console.table(rows, [
  '开局',
  '劫货',
  '被劫',
  '夺回',
  '销赃',
  '敌队在手',
  '销赃所得',
  '本团被劫',
  '本团夺回',
  '加固批次',
])
console.table(rows, [
  '开局',
  '劫货',
  '本团余钱',
  '本团余货',
  '本团交货',
  '商队交货',
  '全境交锋',
  '全境缺货',
  '开炉日',
])

if (process.argv.includes('--offsets')) {
  console.table(
    Array.from({ length: 8 }, (_, start) => {
      const [direct, risk, always] = [false, 'risk', true].map((secure) =>
        study(true, '三人跑商', 0, { type: 'trade' }, secure, start),
      )
      return {
        延后: start,
        直接失货: direct.本团被劫,
        遇险失货: risk.本团被劫,
        每趟失货: always.本团被劫,
        遇险加固: risk.加固批次,
        每趟加固: always.加固批次,
        直接余钱: direct.本团余钱,
        遇险余钱: risk.本团余钱,
        每趟余钱: always.本团余钱,
      }
    }),
  )
}
