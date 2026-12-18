import { createClock, configure, sync } from './src/clock.js'
// 同档、同日结束。分开看运货经过、实际接敌和交货，不把同点出现当作救下商车。
import assert from 'node:assert/strict'
import { command, createWorld, tick } from './src/world.js'
import { towns, points } from './src/map.js'
import { goods } from './src/market.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 365)
assert(
  Number.isSafeInteger(days * 4) && Number.isInteger(days) && days >= (offsets ? 2 : 1),
  '请输入正整数天数，延后七刻至少需要两天',
)
const orders = [['常规'], ['追赏', 'bountyFirst'], ['增援', 'reliefFirst']]
const jobs = [
  { name: '三人照常' },
  { name: '三人返镇14', heal: true },
  { name: '四人增卫', hire: true },
  { name: '护银秤', task: { type: 'escort', id: 'cart' } },
  { name: '自主跑商', task: { type: 'trade' } },
]
const kinds = Object.entries(goods)
const sum = (cargo) => Object.values(cargo).reduce((a, b) => a + b, 0)

// 逐刻按购销和战报重建商队实物。夺回货物也能再次出售，不能把它算作新进货。
// 若同类原货与追回货物混装，优先假定卖掉原货、丢掉追回货，给出转售下界。
function audit(w) {
  const carts = w.actors
    .filter((a) => a.kind === 'merchant')
    .map((a) => ({
      a,
      stock: { ...a.cargo },
      recovered: { ...a.cargo },
    }))
  const r = { 过点: 0, 有护: 0, 入镇败: 0, 有护败: 0, 失金: 0, 自夺: 0, 至少转售: 0 }
  const player = w.actors.find((a) => a.kind === 'player')
  let prior = { ...w.totals }
  let losses = 0,
    loaded = 0,
    sales = 0,
    stolen = 0,
    fights = 0
  function check() {
    const t = w.totals
    const tag = '第 ' + w.tick + ' 刻'
    // 只看有正式运单的自治商车。玩家自运、商队无单的缴获物不进入过点分母。
    const steps = (w.traffic ?? []).filter((e) => e.tick === w.tick && e.trip)
    r.过点 += steps.length
    r.有护 += steps.filter((e) => e.guarded).length
    const reports = w.log.filter((e) => e.tick === w.tick).reverse()
    for (const { a, stock, recovered } of carts) {
      for (const { text } of reports) {
        if (!text.includes(a.name)) continue
        const sale = text.startsWith(a.name + '在') && text.match(/(购入|交付)(\d+)份(\S{2})/)
        if (sale) {
          const [g] = kinds.find(([, name]) => name === sale[3])
          const n = Number(sale[2])
          if (sale[1] === '购入') stock[g] += n
          else {
            sales += n
            stock[g] -= n
            r.至少转售 += Math.max(0, recovered[g] - stock[g])
            recovered[g] = Math.min(recovered[g], stock[g])
          }
          continue
        }
        const battle = text.match(/获胜夺得 (\d+) G，/)
        if (!battle) continue
        const lost = text.includes('，' + a.name + '的')
        if (!lost && !text.includes(a.name + '获胜夺得')) continue
        fights++
        if (lost) {
          losses++
          r.失金 += Number(battle[1])
          if (sum(stock)) {
            loaded++
            if (towns[a.pos]) r.入镇败++
            if (steps.some((e) => e.guarded && e.trip.startsWith(a.id + '/'))) r.有护败++
          }
        }
        for (const [, name, count] of text.matchAll(/(\S{2}) × (\d+)/g)) {
          const [g] = kinds.find(([, label]) => label === name)
          const n = Number(count)
          if (lost) {
            stolen += n
            stock[g] -= n
            recovered[g] = Math.max(0, recovered[g] - n)
          } else {
            r.自夺 += n
            stock[g] += n
            recovered[g] += n
          }
        }
      }
      for (const [g] of kinds) assert.equal(stock[g], a.cargo[g], tag + a.name + g)
      assert(sum(stock) <= a.capacity && a.cash >= 0, tag)
    }
    assert.equal(t.merchantFights, fights, tag)
    assert.equal(t.merchantLosses, losses, tag)
    assert.equal(t.merchantLoadedLosses, loaded, tag)
    assert.equal(t.merchantStolen, stolen, tag)
    assert.equal(t.merchantSales, sales, tag)
    const history = w.roadOutcomes ?? []
    assert(
      history.every((e) => points[e.pos] && !towns[e.pos] && e.tick <= w.tick && w.tick - e.tick < 28),
      tag,
    )
    const latest = history.filter((e) => e.tick === w.tick)
    for (const [outcome, counter] of [
      ['loss', 'merchantLoadedLosses'],
      ['guard', 'guardStops'],
      ['player', 'playerStops'],
    ]) {
      assert.equal(latest.filter((e) => e.outcome === outcome).length, t[counter] - prior[counter], tag)
    }
    assert.equal(
      latest.reduce((s, e) => s + e.stolen, 0),
      t.merchantStolen - prior.merchantStolen,
      tag,
    )
    const stops = t.playerStops + t.guardStops
    for (const v of [
      t.reliefTicks,
      t.threats,
      t.crossThreats,
      t.playerStops,
      t.guardStops,
      t.crossStops,
      t.reliefStops,
    ])
      assert(Number.isSafeInteger(v) && v >= 0, tag)
    assert(t.reliefTicks <= w.tick && t.reliefStops <= t.playerStops, tag)
    assert(stops <= t.threats && t.crossThreats <= t.threats, tag)
    assert(t.crossStops <= stops && t.crossStops <= t.crossThreats, tag)
    // 一胜可以同时救两车，提示仅保留一辆。核对该车免战、目标败北，以及是否为指定增援。
    const saved = t.playerStops - prior.playerStops
    const directed = t.reliefStops - prior.reliefStops
    assert.equal(w.lastDefense?.tick === w.tick, saved > 0, tag)
    assert(directed >= 0 && directed <= saved && directed <= t.reliefTicks - prior.reliefTicks, tag)
    if (saved) {
      const hint = w.lastDefense
      const enemy = w.actors.find((a) => a.id === hint.enemy)
      const cart = carts.find((c) => c.a.id === hint.merchant).a
      assert(sum(cart.cargo) && !cart.cooldown && !cart.breakaway, tag)
      assert.equal(!!hint.relief, directed > 0, tag)
      assert(
        reports.some(
          (e) => e.text.includes(player.name + '获胜夺得') && e.text.includes('，' + enemy.name + '的'),
        ),
        tag,
      )
    }
    prior = { ...t }
  }
  return { check, r }
}

function study(job, [label, priority] = [], delay = 0) {
  const w = createWorld()
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const { check, r } = audit(w)
  const issue = (cmd) => assert(command(w, cmd), '拒绝命令 ' + JSON.stringify(cmd))
  let away = 0
  while (w.tick < days * 4) {
    if (job?.hire && w.tick === delay) issue({ type: 'recruit', role: 'guard' })
    if (job && w.tick === delay + (job.hire ? 1 : 0)) {
      if (job.hire) assert.equal(a.units.length, 4)
      issue({ type: 'stance', value: 'adaptive' })
      if (job.heal) {
        issue({ type: 'care', value: 'town' })
        issue({ type: 'careMax', value: 14 })
      }
      if (priority) issue({ type: priority, value: true })
      issue(job.task ?? { type: 'patrol' })
    }
    tick(w)
    check()
    if (a && !towns[a.pos] && !a.recovering && !a.tending) away++
  }
  const t = w.totals
  if (job?.task || priority !== 'reliefFirst') assert.equal(t.reliefTicks, 0)
  return {
    队伍: job?.name ?? '无玩家',
    选路: label ?? '—',
    余钱: a?.cash ?? null,
    领赏: t.playerRewards,
    胜: t.playerWins,
    败: t.losses,
    在外刻: away,
    增援刻: t.reliefTicks,
    威胁对: t.threats,
    对穿对: t.crossThreats,
    本团救: t.playerStops,
    定向救: t.reliefStops,
    巡卫救: t.guardStops,
    对穿救: t.crossStops,
    ...r,
    载货败: t.merchantLoadedLosses,
    空车败: t.merchantLosses - t.merchantLoadedLosses,
    被劫: t.merchantStolen,
    交货: t.merchantSales,
    缺货: t.missed,
  }
}

if (process.argv.includes('--offline')) {
  const w = createWorld()
  tick(w)
  for (const [type, value] of [
    ['stance', 'adaptive'],
    ['care', 'town'],
    ['careMax', 14],
    ['reliefFirst', true],
    ['patrol'],
  ])
    assert(command(w, { type, value }))
  tick(w)
  assert.ok(w.actors[0].relief)
  const saved = JSON.parse(JSON.stringify(w))
  const c = createClock(0)
  configure(c, 0, () => tick(saved), { running: true, ms: 5000 })
  let max = 0
  for (let i = 0; i < 51840; i++) {
    tick(w)
    max = Math.max(max, w.roadOutcomes?.length ?? 0)
  }
  const count = sync(c, 72 * 3600000, () => tick(saved))

  assert.equal(count, 51840)
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify(w)))

  const t = w.totals
  console.log('第二刻增援途中读档，离线补算与逐刻推进的世界状态一致。')
  console.table([
    {
      补算刻: count,
      余钱: w.actors[0].cash,
      增援刻: t.reliefTicks,
      本团救: t.playerStops,
      定向救: t.reliefStops,
      载货败: t.merchantLoadedLosses,
      被劫: t.merchantStolen,
      交货: t.merchantSales,
      路况记录峰值: max,
    },
  ])
} else {
  const rows = [study(null)]
  for (const job of jobs) {
    const group = orders.map((order) => study(job, order))
    if (job.task)
      for (const row of group.slice(1)) assert.deepEqual(row, { ...group[0], 选路: row.选路 }, job.name)
    rows.push(...group)
  }
  const show = (...keys) => console.table(rows, ['队伍', '选路', ...keys])
  console.log(
    `第 ${days} 日夜末，玩家应变，不包抄。在外刻按刻末在镇外且未筹饷、未休养统计，含战后冷却。`,
  )
  show('余钱', '领赏', '胜', '败', '在外刻', '增援刻', '交货', '缺货')
  console.log(
    '过点、有护按有运单的商车经过路点计。威胁按车匪对，救援按车，定向救含在本团救内，对穿救含双方。',
  )
  show('过点', '有护', '威胁对', '对穿对', '本团救', '定向救', '巡卫救', '对穿救')
  console.log(
    '商队载货败含入镇对穿及过点有护时战败。失金含空车。自夺为商队自己夺回件数，至少转售为其中已售下界。',
  )
  show('载货败', '入镇败', '有护败', '空车败', '失金', '被劫', '自夺', '至少转售', '交货')
  if (offsets) {
    const job = jobs.find((j) => j.heal)
    const summary = []
    for (let delay = 0; delay < 8; delay++) {
      const group = delay
        ? orders.map((order) => study(job, order, delay))
        : rows.filter((r) => r.队伍 === job.name)
      const cell = (key) => group.map((r) => r[key]).join('/')
      summary.push({
        延后: delay,
        余钱: cell('余钱'),
        领赏: cell('领赏'),
        本团救: cell('本团救'),
        载货败: cell('载货败'),
        被劫: cell('被劫'),
        交货: cell('交货'),
        缺货: cell('缺货'),
      })
    }
    console.log('三人返镇限价 14 G，首令延后 0–7 刻。每栏依次为常规、追赏、增援。')
    console.table(summary)
  }
}
