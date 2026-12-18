// 同一世界、同一天夜末比较巡路选敌。护商、跑商和驻守不应受巡路开关影响。
import assert from 'node:assert/strict'
import { command, createWorld, tick } from './src/world.js'

const offsets = process.argv.includes('--offsets')
const days = Number(process.argv.slice(2).find((arg) => arg !== '--offsets') ?? 365)
assert(
  Number.isSafeInteger(days * 4) && Number.isInteger(days) && days >= (offsets ? 2 : 1),
  '请输入正整数天数，延后七刻至少需要两天',
)
const jobs = [
  { name: '三人照常' },
  { name: '三人就地', care: 'camp' },
  { name: '三人返镇14', care: 'town' },
  { name: '增卫强包', hire: true },
  { name: '护银秤', task: { type: 'escort', id: 'cart' } },
  { name: '自主跑商', task: { type: 'trade' } },
  { name: '守白麦', task: { type: 'watch', to: 'gray-wheat-1', contract: true } },
]

// 只读战报重建每张单的受害者顺序和应领金额。战报格式变更时用总交锋数防漏记。
// 这些样本不用器械，交锋必有夺金战报，绕开、撤伏不计为交锋。
function auditor(w) {
  const pending = new Map()
  let paid = 0,
    player = 0,
    self = 0,
    expired = 0,
    shared = 0,
    fights = 0,
    funded = 0
  return () => {
    const t = w.totals
    const tag = '第 ' + w.tick + ' 刻'
    for (const [id, p] of pending) {
      if (w.tick <= p.through) continue
      pending.delete(id)
      expired += 18
    }
    for (const event of w.log) {
      if (event.tick !== w.tick) break
      const text = event.text
      if (!text.includes('获胜夺得')) continue
      fights++
      const winner = w.actors.find((a) => text.includes(a.name + '获胜夺得'))
      const loser = w.actors.find((a) => text.includes('，' + a.name + '的'))
      assert(winner && loser, text)
      if (winner.kind === 'raider') {
        const p = pending.get(winner.id)
        if (p) {
          if (!p.second && loser.id !== p.victim) {
            p.second = loser.id
            shared++
          }
        } else if (text.includes('悬赏 18 G')) {
          pending.set(winner.id, { victim: loser.id, second: null, through: w.tick + 28 })
          funded += 18
        }
        continue
      }
      assert.equal(loser.kind, 'raider', text)
      const p = pending.get(loser.id)
      const eligible = !!p && (p.victim !== winner.id || !!p.second)
      assert.equal(text.includes('领赏 18 G'), eligible, text)
      if (!p) continue
      pending.delete(loser.id)
      if (eligible) {
        paid += 18
        if (winner.id === 'us') player += 18
      } else self += 18
    }
    assert.equal(fights, t.fights, tag)
    assert.equal(funded, t.bountyFunded, tag)
    assert.equal(shared, t.bountyShared, tag)
    assert.equal(paid, t.rewards, tag)
    assert.equal(player, t.playerRewards, tag)
    assert.equal(expired, t.bountyExpired, tag)
    assert.equal(expired + self, t.bountyReturned, tag)
    let held = 0
    for (const [id, b] of Object.entries(w.bounties)) {
      const p = pending.get(id)
      assert(p && p.victim === b.victim && p.second === b.second, tag)
      assert.equal(b.amount, 18, tag)
      assert.equal(b.through, p.through, tag)
      assert.equal(b.issuedAt, b.through - 28, tag)
      assert(b.pos.split('-').slice(0, 2).includes(b.source) && w.markets[b.source], tag)
      held += b.amount
    }
    assert.equal(held, pending.size * 18, tag)
    assert.equal(t.bountyFunded, t.rewards + t.bountyReturned + held, tag)
    for (const m of [...Object.values(w.markets), ...w.actors])
      assert(Number.isSafeInteger(m.cash) && m.cash >= 0, tag)
    return held
  }
}

function study(job, first = false, delay = 0) {
  const w = createWorld()
  if (!job) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const check = auditor(w)
  const issue = (cmd) => assert(command(w, cmd), '拒绝命令 ' + JSON.stringify(cmd))
  const cash = { 起始: a?.cash, 缴金: 0, 败损: 0, 卖货: 0, 理货: 0, 发薪: 0 }
  const patrol = job && !job.task && !job.hire
  let held,
    short = 0
  while (w.tick < days * 4) {
    if (job?.hire && w.tick === delay) issue({ type: 'recruit', role: 'guard' })
    if (job && w.tick === delay + (job.hire ? 1 : 0)) {
      issue({ type: 'stance', value: 'adaptive' })
      if (job.hire) {
        assert.equal(a.units.length, 4)
        issue({ type: 'flank', value: 'always' })
      }
      if (job.care) issue({ type: 'care', value: job.care })
      if (job.care === 'town') issue({ type: 'careMax', value: 14 })
      if (first) issue({ type: 'bountyFirst', value: true })
      issue(job.task ?? { type: 'patrol' })
    }
    tick(w)
    held = check()
    if (patrol) {
      for (const e of w.log) {
        if (e.tick !== w.tick) break
        if (!e.personal) continue
        const gold = e.text.match(/获胜夺得 (\d+) G/)
        if (gold) cash[e.text.includes(a.name + '获胜夺得') ? '缴金' : '败损'] += Number(gold[1])
        if (e.text.includes('售出缴获的')) cash.卖货 += Number(e.text.match(/收到 (\d+) G/)[1])
        if (e.text.includes('理货，领')) cash.理货 += 5
      }
      if (w.tick % 4 === 0) cash.发薪 += a.lastPaid
      assert.equal(w.totals.capturedGold, cash.缴金)
      assert.equal(w.totals.lostGold, cash.败损)
      assert.equal(w.totals.spoilsIncome, cash.卖货)
      assert.equal(
        a.cash,
        cash.起始 +
          cash.缴金 -
          cash.败损 +
          cash.卖货 +
          cash.理货 +
          w.totals.playerRewards -
          w.totals.herbSpent -
          cash.发薪,
        '巡路逐刻对账 ' + w.tick,
      )
    }
    if (w.tick % 4 === 0 && a?.shortfall) short++
  }
  const t = w.totals
  return {
    队伍: job?.name ?? '无玩家',
    优先: first ? '开' : '关',
    余钱: a?.cash ?? null,
    本团领赏: t.playerRewards,
    胜: t.playerWins,
    负: t.losses,
    伤: t.injuries,
    欠饷夜: short,
    商败: t.merchantLosses,
    缺货: t.missed,
    出资: t.bountyFunded,
    实领: t.rewards,
    反杀退: t.bountyReturned - t.bountyExpired,
    到期退: t.bountyExpired,
    在挂: held,
    转公开单: t.bountyShared,
    ...(patrol ? { ...cash, 药费: t.herbSpent } : {}),
  }
}

const rows = [study(null)]
for (const job of jobs) {
  const normal = study(job),
    priority = study(job, true)
  if (job.task) assert.deepEqual(priority, { ...normal, 优先: '开' }, job.name)
  rows.push(normal, priority)
}
console.log(`第 ${days} 日夜末。全队应变，前四组巡路，后面三组为非巡路对照。守白麦签约驻守。`)
console.table(rows, ['队伍', '优先', '余钱', '本团领赏', '胜', '负', '伤', '欠饷夜', '商败', '缺货'])
console.log('全境资金单位 G，实领含本团，转公开按单计。')
console.table(rows, ['队伍', '优先', '出资', '实领', '反杀退', '到期退', '在挂', '转公开单'])
console.log('三人巡路逐刻现金核对，败损、发薪与药费为支出。')
console.table(
  rows.filter((r) => r.起始 != null),
  ['队伍', '优先', '起始', '缴金', '败损', '卖货', '本团领赏', '理货', '发薪', '药费', '余钱'],
)
if (offsets) {
  const job = jobs.find((j) => j.care === 'town')
  const summary = []
  for (let delay = 0; delay < 8; delay++) {
    const [a, b] = delay
      ? [study(job, false, delay), study(job, true, delay)]
      : rows.filter((r) => r.队伍 === job.name)
    summary.push({
      延后: delay,
      默认余钱: a.余钱,
      优先余钱: b.余钱,
      现金差: b.余钱 - a.余钱,
      默认领赏: a.本团领赏,
      优先领赏: b.本团领赏,
      领赏差: b.本团领赏 - a.本团领赏,
      商败差: b.商败 - a.商败,
      缺货差: b.缺货 - a.缺货,
    })
  }
  console.log('三人巡路返镇，草药限价 14 G。各差值为优先减默认。')
  console.table(summary)
}
