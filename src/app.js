import { contractOffer, bond, rankPosts } from './contracts.js'
import { recentAccounts } from './accounts.js'
import { autoRecallCost } from './roster.js'
import { trafficAt, onDuty } from './traffic.js'
import { createWorld, tick, command, proposal, requests, modes } from './world.js'
import { towns, points, route } from './map.js'
import { render } from './chart.js'
import { fightingLine, stats, roles, maxUnits, attackBonus } from './company.js'
import { carePanel } from './care-view.js'
import { bountyLabel } from './bounty-view.js'
import { patrolBrief, patrolPanel, roadDefense } from './patrol-view.js'
import { rankRelief } from './relief.js'
import { goods, quote } from './market.js'
import { createClock, configure, sync } from './clock.js'
import { forecast, travelView, roadPanel, stances } from './road-view.js'
import { tacticPanel, ground } from './kit-view.js'
import { lastRetreat, flankPanel, flankForecast } from './pursuit-view.js'
import { rankNeeds } from './dispatch.js'
import { supplyHeader, supplyFooter, marketNeeds, needsPanel } from './need-view.js'
import { supplyCheck } from './freight.js'
import { depotPanel } from './depot-view.js'

const el = (id) => document.getElementById(id)
const key = 'crownless-world-v1'
const names = {
  plan: '指挥',
  market: '市场',
  team: '队伍',
  actors: '追踪',
  rule: '保供',
  warehouse: '货仓',
}
let depotGood = 'grain'
const goodIds = Object.keys(goods)
const load = (a) => Object.values(a.cargo).reduce((n, v) => n + v, 0)
let w,
  clock,
  selected = 'gray',
  focus = 'us',
  tab = 'plan',
  personal = false,
  following = true
const aid = { global: true, good: 'all', gap: 1, expanded: false }
let ruleTown = 'iron',
  ruleGood = 'grain',
  ruleLimit = 2,
  backhaul = false
let offline = '',
  readError = false,
  catchingUp = false
const p = () => w.actors[0]
function btn(label, act, id = '', css = '', disabled = false) {
  return `<button data-act="${act}" data-id="${id}" class="${css}" ${disabled ? 'disabled' : ''}>${label}</button>`
}
function time(t) {
  return `第 ${Math.floor(t / 4) + 1} 日 · ${['晨', '午', '暮', '夜'][t % 4]}`
}
function state(a) {
  if (a.tending)
    return a.goal && a.goal !== a.pos ? '返镇休养 · 前往' + points[a.goal].name : '休养中 · 保留原令'
  if (a.breakaway) return '避战脱离 · 余一刻'
  if (!stats(a).ready) return '全队养伤 · 原令保留'
  if (a.stall) return '整货 · 余 ' + a.stall + ' 刻'
  if (a.sorting) return '分货 · 余 ' + a.sorting + ' 刻'
  if (a.packing) return '下刻加固 ' + a.packing + ' 件'
  if (a.haul) return (a.kind === 'raider' ? '销赃' : '变卖缴获') + ' · 前往' + towns[a.haul.to].name
  if (a.errand)
    return { deliver: '保供途中', export: '查看余货', return: '运出余货', resell: '余货改卖' }[
      a.errand.phase
    ]
  if (a.pending) return a.pending.type === 'treat' ? '等候治疗' : '准备交易或招募'
  if (a.recovering) return '补充军饷'
  if (a.mode === 'watch') return '驻守路点'
  if (a.kind === 'guard' && a.shift) return '履行守路委托'
  if (a.kind === 'guard' && a.bid) return '前往接班'
  if (a.mode === 'move') return '前往' + points[a.goal].name
  if (a.mode === 'escort') return '护送' + w.actors.find((b) => b.id === a.job.id).name
  if (a.mode === 'hunt') return '追踪' + w.actors.find((b) => b.id === a.job.id).name
  if (a.mode === 'supply') return '运' + goods[a.job.good] + '至' + towns[a.job.to].name
  return modes[a.mode] ?? '伺机劫掠'
}
function shipment(a) {
  const f = a.freight
  if (!f) return ''
  const m = w.markets[f.to]
  if (f.depot) {
    const buyers = Object.keys(f.allocations ?? { us: 1 }).map((id) => {
      const d = id === 'us' ? w.depots?.[f.to] : w.rivals?.[id]
      const name = id === 'us' ? '本团' : w.actors.find((o) => o.id === id)?.name
      return (
        name +
        '仓 · ' +
        (d?.good === f.good && d.bid ? '现收 ' + d.bid + ' G，余款 ' + d.cash + ' G' : '委托已变')
      )
    })
    return `<p>${towns[f.from].name} → ${towns[f.to].name} · ${goods[f.good]} × ${a.cargo[f.good]}<br>${buyers.join('<br>')}。到站再比价。</p>`
  }
  return `<p>${towns[f.from].name} → ${towns[f.to].name} · ${goods[f.good]} × ${a.cargo[f.good]}<br>目的地尚缺 ${Math.max(0, m.target[f.good] - m.stock[f.good])} 份，尚未锁价。</p>`
}
function rulePanel(a, risks, rows) {
  const start = supplyHeader(w, a, btn, aid.global)
  const tail = supplyFooter(w, a, btn)
  if (aid.global) return start + needsPanel(w, a, btn, aid, rows) + tail
  const rule = a.reserve
  const m = w.markets[ruleTown],
    history = m.history ?? []
  const gap = history.reduce((n, d) => n + d.shortage[ruleGood], 0)
  const { deal, reason } = supplyCheck(w, a, { to: ruleTown, good: ruleGood, limit: ruleLimit })
  const options = (rows, chosen) =>
    rows
      .map(([id, name]) => `<option value="${id}" ${id == chosen ? 'selected' : ''}>${name}</option>`)
      .join('')
  return (
    start +
    `<h3>只盯一座聚落的一种现货</h3>
    <div class="grid">
      <label>送到<select id="ruleTown">${options(
        Object.entries(towns).map(([id, t]) => [id, t.name]),
        ruleTown,
      )}</select></label>
      <label>货物<select id="ruleGood">${options(Object.entries(goods), ruleGood)}</select></label>
    </div>
    <div class="card">
      <h3>${towns[ruleTown].name} · ${goods[ruleGood]}现存 ${m.stock[ruleGood]} / ${m.target[ruleGood]}</h3>
      ${history.length ? `<p>近 ${history.length} 日未满足 ${gap} 份${ruleTown === 'iron' ? `，开炉 ${history.filter((d) => d.forged).length} 日，成品满仓 ${history.filter((d) => !d.forged && !d.shortage.coal && !d.shortage.grain).length} 日` : ''}。</p>` : '<p>第一晚结算后可查看近七日短缺。</p>'}
      <label>库存不高于几份时出发<select id="ruleLimit">${options(
        Array.from({ length: m.target[ruleGood] }, (_, i) => [i, i + ' 份']),
        ruleLimit,
      )}</select></label>
      <label class="check"><input type="checkbox" id="backhaul" ${backhaul ? 'checked' : ''}> 交清后再运一趟当地余货</label>
      <p class="good">${deal ? `按现价可从${towns[deal.from].name}带 ${deal.count} 份，需 ${deal.cost} G，往交货地共 ${deal.length} 刻。` : reason + '。'}</p>
      ${btn(rule ? '更新命令' : '启用保供', 'reserve', '', 'wide gold')}
    </div>
    <p>空载到镇后检查库存，交清后恢复原命令，至少隔四刻再自动改派。更新不改变在途安排。</p>` +
    tail
  )
}
function offersPanel(a) {
  const list = rankPosts(w, a)
  if (!list.length) return ''
  return `<h3>守路委托 · 到岗时复核</h3>${list
    .slice(0, 3)
    .map(
      ({ pos, offer, steps, incoming }) =>
        `<div class="row"><span>${points[pos].name}<br>${steps} 步 · 预计能遇 ${incoming} 支商队${offer.holder ? ' · 待交班' : ''}</span>${btn(offer.terms.pay + ' G / 班', 'loc', pos)}</div>`,
    )
    .join('')}`
}
function seekPanel(a) {
  const shift = a.shift
  const best = rankPosts(w, a)[0]
  const pos = shift?.pos ?? best?.pos
  const next = shift
    ? shiftPanel(a, pos, true)
    : a.recovering
      ? '<p>补足军饷后再寻约。</p>'
      : best
        ? `<div class="sub"><h3>下个目标</h3>${btn('查看路点', 'loc', pos)}</div>
      <h2>${points[pos].name}</h2>
      <p>${best.steps} 步 · 每班 ${best.offer.terms.pay} G · 预计能遇 ${best.incoming} 支商队${best.offer.holder ? '。等对方交班，到岗再争取。' : '。到岗再查价格与人手。'}</p>`
        : '<h3>暂无合适委托，先回城理货</h3>'
  return `<div class="card">
    <div class="chips">${btn('按每刻报酬', 'coverGaps', 'rate', a.coverGaps ? '' : 'active')}${btn('优先补防', 'coverGaps', 'gaps', a.coverGaps ? 'active' : '')}</div>
    <p>${a.coverGaps ? '按商队当前买家估算，优先去能赶上更多载货商车的路点。' : '班费除以四刻值守和赶路总耗时，选平均报酬最高的一处。'}${shift ? '改方针从下一班生效。' : '接班押 3 G，一路一班，高档优先，同档轮换。'}</p>
    ${next}
    <p>全程争班 ${w.totals.contests ?? 0} 次 · 本团争得 ${w.totals.wonContests ?? 0} 次${shift ? '' : ' · 已领 ' + (w.totals.contractPay ?? 0) + ' G'}</p>
    </div>`
}
function shiftPanel(a, pos, assigned) {
  const { trips, source, terms, next, reason } = contractOffer(w, a, pos)
  const shift = a.shift?.pos === pos ? a.shift : null
  const automatic = assigned && (a.mode === 'contract' || a.job.contract)
  const quote =
    reason ||
    `${towns[source].name}出价 ${terms.pay} G / 班 · ${terms.ready} 人可战，战力 ${terms.power}`
  return `<div class="sub"><h3>守路委托</h3><strong>${automatic ? '自动接班' : '商运 ' + trips + ' 趟'}</strong></div>
   ${
     shift
       ? `<h2>${towns[shift.source].name} · ${shift.pay} G · 已守 ${shift.served}/4 刻</h2>
   <p>还剩 ${shift.through - w.tick} 刻，须有 ${shift.ready} 人可战、战力 ${shift.power}。押金 ${bond} G 已交。</p>`
       : `<p class="${reason ? 'muted' : 'good'}">${quote}。${next ? `可战 ${next.ready} 人且战力 ${next.power} 可争取 ${next.pay} G。` : ''}</p>`
   }
   <p>一路一班，高档优先，同档轮换。交 ${bond} G 押金，六刻内守足四刻领钱退押。败退、避战、离岗或超时没收押金。${a.mode === 'contract' && assigned ? '无单时回城理货。' : '无单时照常驻守。'}</p>
   <div class="grid">
     ${assigned ? btn(shift ? '弃押撤岗' : '结束驻守', 'mode', 'rest') : btn('自由驻守', 'watch', pos)}
     ${automatic ? btn(shift ? '本班后停接' : '停止接班', 'renew', pos) : btn('驻守并接班', 'contract', pos, 'gold')}
   </div>
   ${assigned ? `<p>累计驻守费 ${w.totals.contractPay ?? 0} G · 没收押金 ${w.totals.forfeits ?? 0} G</p>` : ''}`
}
function watchPanel(a, pos) {
  const { loads, guarded } = trafficAt(w, pos)
  const assigned =
    (a.mode === 'watch' && a.job.to === pos) || (a.mode === 'contract' && a.shift?.pos === pos)
  const threats = w.actors.filter(
    (b) =>
      b.kind === 'raider' &&
      !b.recovering &&
      !b.cooldown &&
      stats(b).ready &&
      route(pos, b.pos).length <= 1,
  )
  const status =
    a.errand && assigned
      ? '保供中'
      : !assigned
        ? ''
        : onDuty(a)
          ? '已到岗'
          : a.recovering
            ? '正在筹饷'
            : a.pos !== pos
              ? '赶路中'
              : '暂不能迎敌'
  return `<div class="card">
   <div class="sub"><h3>${assigned ? points[pos].name : '近七日货流'}</h3><strong>${status}</strong></div>
   <h2>近七日 ${loads} 趟载货 · ${guarded} 趟过点有护</h2>
   ${roadDefense(w, pos)}
   ${w.tick - w.raids?.[pos]?.tick < 28 && (w.raids[pos].name === a.name || !w.roadOutcomes?.some((e) => e.tick === w.raids[pos].tick && e.pos === pos && e.outcome === 'loss')) ? '<p class="bad">' + time(w.raids[pos].tick) + ' · ' + w.raids[pos].name + '载货途经此处战败。</p>' : ''}
   <h3>${ground(a, pos)}</h3>
   <p>蓝绿点至少半数过点时有护卫，橙点落单居多。商匪对穿时，同到一格也可能漏防。</p>
   ${threats.map((b) => `<p>${b.name}距此一步内 · ${forecast(a, b, pos)}</p>`).join('')}
   <p>优先接敌，每日薪饷 ${a.units.length} G。自由驻守只收战利品和悬赏。</p>
   ${shiftPanel(a, pos, assigned)}</div>`
}
function forces(a) {
  const shop = w.rivals?.[a.id]
  if (shop)
    return `<p>在${towns[shop.to].name}经营${goods[shop.good]}仓，已取回 ${shop.collected} G。</p>${btn('查看同行货仓', 'warehouse', shop.to, 'wide')}`
  if (!['raider', 'guard'].includes(a.kind)) return ''
  const reserve = a.reserves?.length ?? 0
  const retreat = lastRetreat(w, a)
  const limit = (a.withdrawUntil ?? 0) - w.tick
  const status =
    (retreat ||
      (a.shift
        ? `${points[a.shift.pos].name}，班费 ${a.shift.pay} G，已守 ${a.shift.served}/4 刻。`
        : a.bid
          ? `上刻选择${points[a.bid.pos].name}。${a.bid.reason}`
          : a.recovering
            ? '回城理货，召齐人手并备足五日薪饷再出发。'
            : a.intent
              ? `上刻盯上${w.actors.find((b) => b.id === a.intent.id)?.name}。${a.intent.reason}`
              : a.ambush
                ? `上刻选择在${points[a.ambush].name}设伏。`
                : '')) + (limit > 0 ? ` 还需 ${limit} 刻才能再次撤伏。` : '')
  return `<p>在册 ${a.units.length} · 后备 ${reserve} · 现钱 ${a.cash} G<br>${status}${a.kind === 'guard' ? `<br>已领驻守费 ${w.totals.guardPay ?? 0} G · 没收押金 ${w.totals.guardForfeits ?? 0} G` : ''}</p>`
}
function packingPanel(a) {
  const status = a.secured
    ? '已加固 ' + goods[a.secured.good] + ' × ' + a.secured.count
    : a.packing
      ? '等待加固 ' + a.packing + ' 件'
      : '下批生效'
  const choice = a.secure === true ? 'always' : a.secure || 'none'
  return `<div class="sub"><h3>装货方针</h3><strong>${status}</strong></div>
  <div class="chips">${Object.entries({ none: '直接出发', risk: '遇险加固', always: '每趟加固' })
    .map(([k, v]) => btn(v, 'secure', k, choice === k ? 'active' : ''))
    .join('')}</div>
  <p>跑商和运货时多花一刻，整批免劫。战败仍会损失现钱和时间。${a.secure === 'risk' ? '装货时，短路沿途有近七日载货战败记录，或发现可能拦路且打不过的敌队时加固。' : ''}</p>
  <p>本团已用 ${w.totals.packed ?? 0} 刻加固 · 被劫 ${w.totals.playerStolen ?? 0} 件 · 夺回 ${w.totals.playerRecovered ?? 0} 件</p>`
}
function activePlan(a) {
  if (a.tending)
    return `<div class="card"><h3>痊愈后继续${modes[a.mode]}</h3><p>本刻未出勤，仍需照常发薪。选择「照常行动」可提前结束休养。</p></div>`
  if (a.haul)
    return `<div class="card"><h3>缴获的${goods[a.haul.good]} × ${a.haul.count}</h3><p>前往${towns[a.haul.to].name}出售，清货后恢复${modes[a.mode]}。改派可自行留货。</p></div>`
  if (a.mode === 'contract' && !a.errand) return seekPanel(a)
  if (a.mode === 'watch' && !a.errand) return watchPanel(a, a.job.to)
  if (!a.errand && (a.mode === 'move' || a.mode === 'patrol' || a.mode === 'hunt')) {
    const t = w.totals
    const goal = a.mode === 'hunt' ? w.actors.find((b) => b.id === a.job.id).pos : a.goal
    const left = goal ? route(a.pos, goal).length : 0
    return `<div class="card">
    <h3>${goal ? points[goal].name : '巡路讨赏'}</h3>
    <p>${goal ? '相距 ' + left + ' 步。' : ''}绕行、战后整货与脱离追兵都要花时间。每晚发薪 ${stats(a).wage} G。</p>
    ${
      a.mode === 'patrol'
        ? w.actors
            .filter((b) => b.kind === 'raider' && !b.recovering)
            .map((b) => `<p>${b.name} · 全队接战 · ${forecast(a, b, b.pos)}</p>`)
            .join('')
        : ''
    }
    <h2>本团历次出行</h2>
    <p>${t.playerWins} 胜 · ${t.losses ?? 0} 败 · ${t.injuries ?? 0} 人次受伤<br>绕行 ${t.detours ?? 0} 次 · 等候 ${t.waits ?? 0} 刻 · 脱离 ${t.escapes ?? 0} 次</p></div>`
  }
  const base =
    a.mode === 'watch'
      ? '驻守' + points[a.job.to].name
      : a.mode === 'escort'
        ? '护送' + w.actors.find((b) => b.id === a.job.id).name
        : modes[a.mode]
  if (a.errand)
    return `<div class="card"><h3>保供后恢复${base}</h3>
    <h2>${towns[a.errand.to].name} · ${goods[a.errand.good]}</h2>
    ${shipment(a) || `<p>${a.errand.phase === 'export' ? '下一刻查看当地余货' : '前往' + towns[a.errand.from].name + '取货'}</p>`}
    ${btn('查看保供', 'tab', 'rule', 'wide')}</div>`
  if (a.mode === 'escort') {
    const m = w.actors.find((b) => b.id === a.job.id)
    const separate = a.pos !== m.pos
    return `<div class="card"><h3>${a.recovering ? '先留城补饷' : separate ? '追赶中 · 相距 ' + route(a.pos, m.pos).length + ' 步' : m.stall ? '商队整货中' : a.cooldown > 1 ? '战后休整 · 暂不能领费' : '已会合 · ' + points[m.pos].name}</h3>
    <h2>${m.name} · 战力 ${stats(m).power}</h2>
    ${shipment(m) || '<p>空载寻货，暂不支付护卫费。</p>'}
    <p>累计拦下 ${w.totals.blocks ?? 0} 次袭击，已领 ${w.totals.fees ?? 0} G。</p>
    ${btn('查看商队', 'entity', m.id, 'wide')}</div>`
  }
  return ''
}
function plan(a, risks) {
  const activity = activePlan(a)
  const deal = proposal(w, a, a.mode === 'supply' ? a.job : null)
  const stance = {
    guard: '同等战力可守胜，败方一人受伤。',
    attack: `战力加 ${attackBonus(a)}，取胜也有一人受伤。`,
    avoid: '斥候更多或战力高出 3 可脱离，耗一刻。否则减 1 迎战。',
    adaptive: '能守则守，否则优先脱离，必要时强攻取胜。脱离后由在场守军或商队接敌。',
  }
  return `<div class="sub"><h1>${state(a)}</h1>${btn('定位本团', 'entity', 'us')}</div>
    <p>点城镇看行情，点旗帜追踪或护送，点路上圆点查货流和驻守。${a.shift ? `现在改派会损失 ${bond} G 押金。` : ''}</p>
    <div class="grid">${['trade', 'patrol', 'work', 'rest'].map((m) => btn(modes[m], 'mode', m, a.mode === m ? 'active' : '')).join('')}</div>
    ${btn(modes.contract, 'mode', 'contract', a.mode === 'contract' ? 'wide active' : 'wide', a.mode === 'contract')}
    ${patrolBrief(w, a, btn, risks)}
    <h3>途中遭遇</h3><div class="chips">${Object.keys(stances)
      .map((s) => btn(stances[s], 'stance', s, a.stance === s ? 'active' : ''))
      .join('')}</div><p>${stance[a.stance]}</p>
    ${carePanel(w, a, btn)}
    ${tacticPanel(w, a, btn)}
    ${a.mode === 'patrol' || a.mode === 'hunt' ? flankPanel(w, a, btn) : ''}
    ${
      activity ||
      `<div class="card"><h3>${load(a) ? '寻找买家' : '当前可做的生意'}</h3>
    ${
      deal
        ? `<h2>${points[deal.from].name} → ${towns[deal.to].name}</h2>
    <p>${goods[deal.good]} × ${deal.count}　约 ${deal.length + (a.packing ? 1 : 0)} 刻${deal.packing || a.packing ? '（含加固一刻）' : ''}${deal.allowance ? '（含预留 ' + deal.allowance + ' 刻）' : ''}<br>${deal.loaded ? '预计收款 ' + deal.revenue : '进货 ' + deal.cost + '　预计毛利 ' + (deal.revenue - deal.cost)} G · 到站按现价成交</p>
    ${deal.depot ? `<p>预计卖给同行仓 ${deal.depotCount} 件，余下交给市场。</p>` : ''}
    ${btn('只跑这一趟', 'supply', deal.to + ':' + deal.good + (deal.depot ? ':private' : ''), 'wide gold')}`
        : '<p>暂时没有合算的去处。理货每天一班，市场付 5 G。</p>'
    }</div>`
    }
    ${packingPanel(a)}
    ${offersPanel(a)}
    <p>${a.units.length >= 5 ? (a.reserveDuty ? '自动调动开启，空载且军饷不足三日时回城减员。' : '理货每天最多 5 G。可在队伍页开启自动调动后备。') : a.recovering ? '钱够六天薪饷后恢复原命令。' : '暂停时选好命令，按继续或走一刻。小队不足四日薪饷时可回城理货。'}</p>`
}
function market(a) {
  const m = w.markets[selected],
    at = a.pos === selected
  const title = `<div class="sub"><h1>${points[selected].name}</h1>${at ? '<strong>本团在此</strong>' : btn('前往这里', 'go', selected, 'gold')}</div>`
  if (!m) return title + watchPanel(a, selected) + nearby(a)
  return (
    title +
    `<p>现钱 ${m.cash} G · ${at ? '每次手动交易花一刻，替换原命令。' : '需到场才能交易。可指定一种货物送来。'}</p>
  <table><thead><tr><th>货品</th><th>现 / 目标</th><th>携带</th><th>买入</th><th>卖出</th></tr></thead><tbody>
  ${goodIds
    .map((g) => {
      const { buy, sell } = quote(m, g)
      const wanted = m.stock[g] < m.target[g] && m.cash >= sell
      return `<tr><td>${goods[g]}</td><td class="${wanted ? 'good' : ''}">${m.stock[g]} / ${m.target[g]}</td><td>${a.cargo[g]}</td><td>${at ? btn(buy, 'buy', g, '', !m.stock[g] || buy > a.cash || load(a) >= a.capacity) : m.stock[g] ? buy : '—'}</td><td>${at ? btn(wanted ? sell : '—', 'sell', g, '', !wanted || !a.cargo[g]) : wanted ? sell : '—'}</td></tr>`
    })
    .join('')}</tbody></table>
  ${btn(w.depots?.[selected] ? '查看当地货仓 · ' + w.depots[selected].cash + ' G' : Object.values(w.rivals ?? {}).some((d) => d.to === selected) ? '同行报价与开仓' : '在这里开仓', 'warehouse', selected, 'wide')}
  ${marketNeeds(w, selected)}
  <div class="sub"><h3>补货请求 · 按交付时成交</h3>${btn('设为保供地', 'chooseTown', selected)}</div>
  ${
    requests(w)
      .filter((r) => r.to === selected)
      .map((r) => {
        const offer = proposal(w, a, r)
        return `<div class="row"><span>${goods[r.good]} 可收 ${r.gap}　${offer ? (offer.loaded ? '随身带货' : towns[offer.from].name + '取货') : '暂无货路'}</span>${btn('送货', 'supply', selected + ':' + r.good, '', !offer)}</div>`
      })
      .join('') || '<p>没有出得起钱的买家。</p>'
  }
  ${
    m.last
      ? `<p>昨日实耗 ${
          goodIds
            .map((g) => (m.last.consumed[g] ? goods[g] + ' × ' + m.last.consumed[g] : ''))
            .filter(Boolean)
            .join('、') || '无'
        }${selected === 'iron' ? ' · 锻造工具 ' + m.last.forged + ' 件' : ''}</p>`
      : ''
  }`
  )
}
function team(a) {
  const past = recentAccounts(w)
  const s = stats(a),
    line = fightingLine(a),
    reserves = a.reserves ?? [],
    at = !!towns[a.pos]
  const full = a.units.length + reserves.length >= maxUnits
  return `<div class="sub"><h1>无冠战团</h1><strong>士气 ${s.morale} / 3</strong></div>
  <p>在册 ${s.wage} · 后备 ${reserves.length} · 余钱可付 ${Math.floor(a.cash / s.wage)} 日薪饷。${a.shortfall ? `昨夜少付 ${a.shortfall} G。` : ''}士气归零时，前三席之外欠薪者停战。</p>
  ${carePanel(w, a, btn, true)}
  ${tacticPanel(w, a, btn, true)}
  ${
    past
      ? `<div class="sub"><h3>近 ${past.days} 日收支</h3><strong class="${past.cash < 0 ? 'bad' : 'good'}">${past.cash > 0 ? '+' : ''}${past.cash} G</strong></div>
   ${past.combat ? `<p>领赏 ${past.combat.rewards} · 缴获现钱 ${past.combat.captured} · 变卖缴获 ${past.combat.spoils}<br>战败损失现钱 ${past.combat.lost} · 用药 ${past.combat.medicine}</p>` : ''}
   <p>驻守费 ${past.watch} · 押金损失 ${past.lost} · 护卫费 ${past.fees}<br>发薪 ${past.paid} · 未付 ${past.unpaid}。计入未退押金和各仓现钱，货物未折价。只用随身资金发薪。</p>`
      : ''
  }
  <div class="card">
    <div class="sub"><h3>自动调动后备</h3>${btn(a.reserveDuty ? '已开启' : '已关闭', 'reserveDuty', '', a.reserveDuty ? 'active' : '')}</div>
    <p>五人起不足三日薪，空载回城逐人转后备。钱够付归队费和十日新薪时再召回。留城谋生不自动召回。</p>
    ${reserves.length ? `<p>后备不领薪，保留经验。${a.reserveDuty ? '下次自动召回需 ' + autoRecallCost(a) + ' G。' : ''}</p>` : ''}
    ${reserves.map((u, i) => `<div class="row"><span>${u.name} · 参战 ${u.xp} 次</span>${btn('6 G 归队', 'recall', i, '', !at || a.cash < 6)}</div>`).join('')}
  </div>
  <table><tr><th>成员</th><th>参战</th><th>状态</th><th>调动</th></tr>${a.units
    .map((u, i) => {
      const disabled =
        !at || !!u.wounded || u.role === 'leader' || load(a) > a.capacity - roles[u.role].capacity
      const condition = u.wounded ? '伤休 ' + u.wounded + ' 日' : line.includes(u) ? '就绪' : '停战'
      return `<tr><td>${u.name}</td><td>${u.xp}</td><td class="${line.includes(u) ? 'good' : 'bad'}">${condition}</td><td>${i ? btn('休役', 'standDown', i, '', disabled || s.wage <= 3 || s.wounded >= s.wage - 1) + ' ' + btn('遣散', 'dismiss', i, '', disabled) : ''}</td></tr>`
    })
    .join('')}</table>
  <p>城内可休役，至少保留三人。参战 3、10、25 次各加 1 战力，整日休整可多恢复一天伤势。</p>
  <h3>当地招募 · 在册和后备共 ${s.wage + reserves.length}/${maxUnits}</h3>
  ${Object.entries(roles)
    .map(
      ([k, r]) =>
        `<div class="row"><span>${r.name} · 战力 +${r.power} ${r.capacity ? '运力 +' + r.capacity : k === 'scout' ? '侦察 +1' : ''}</span>${btn(r.price + ' G　招募', 'recruit', k, '', !at || a.cash < r.price || full)}</div>`,
    )
    .join('')}
  <p>${at ? '招募花一刻并结束当前安排，新日薪 ' + (s.wage + 1) + ' G。理货每天最多 5 G。' : '需先到达聚落才能调动或招募。'}</p>`
}
function nearby(a) {
  return w.actors
    .filter((b) => b.pos === selected && b.id !== a.id)
    .map((b) => btn(b.name, 'entity', b.id))
    .join(' ')
}
function actors(a, risks) {
  const b = w.actors.find((v) => v.id === focus) ?? a
  return (
    (b.id !== a.id
      ? `<div class="card"><h2>${b.name}</h2><p>${state(b)} · 载货 ${load(b)}/${b.capacity} · 斥候 ${stats(b).scouts}</p>
    ${forces(b)}${shipment(b)}
    ${
      b.kind === 'raider' && load(b)
        ? `<p>携带 ${goodIds
            .filter((g) => b.cargo[g])
            .map((g) => goods[g] + ' × ' + b.cargo[g])
            .join('、')}。分货最后一刻可接战，城内安全。手动追缴的货物归本团。</p>`
        : ''
    }
    ${b.kind === 'raider' ? `<p>全队接战 · ${forecast(a, b, b.pos)}</p><p>${flankForecast(w, a, b)}</p>` : ''}
    ${btn(b.kind === 'raider' && load(b) ? '截回货物' : '追至接触', 'hunt', b.id, 'gold')} ${b.kind === 'merchant' ? btn('随队护商', 'escort', b.id) + '<p>追上后随车先迎战。载货同行每步 2 G。休整、避开、失守或商队付不起时不领。</p>' : ''}</div>`
      : '') +
    patrolPanel(w, a, btn, risks) +
    `<h1>路上的旗帜</h1><p>全境被劫 ${w.totals.stolen ?? 0} 件 · 夺回 ${w.totals.recovered ?? 0} · 销赃 ${w.totals.fenced ?? 0} · 在逃 ${w.actors.filter((o) => o.kind === 'raider').reduce((n, o) => n + load(o), 0)}</p>` +
    w.actors
      .map(
        (
          o,
        ) => `<div class="row"><span class="${o.kind === 'raider' ? 'bad' : ''}">${o.name}<br><span class="muted">${points[o.pos].name} · 战力 ${stats(o).power}</span></span>
    ${o.id === a.id ? btn('指挥本团', 'tab', 'plan') : btn(bountyLabel(w, a, o), 'entity', o.id, b.id === o.id ? 'active' : '')}</div>`,
      )
      .join('')
  )
}
function draw() {
  const a = p(),
    s = stats(a)
  if (tab === 'actors') selected = w.actors.find((b) => b.id === focus).pos
  else if (following) selected = a.pos
  el('date').innerHTML = `${time(w.tick)}　<span>${clock.running ? '行进中' : '已暂停'}</span>`
  el('run').textContent = clock.running ? 'Ⅱ 暂停' : '▶ 继续'
  el('speed').value = clock.ms
  el('status').innerHTML = [
    ['所在位置', points[a.pos].name.split(' ·')[0]],
    ['资金', a.cash + ' G'],
    ['每日薪饷', s.wage + ' G'],
    ['战力', s.power],
    ['可出战', s.ready + ' / ' + a.units.length],
    ['货舱', load(a) + ' / ' + a.capacity],
  ]
    .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`)
    .join('')
  const needRows = tab === 'rule' && aid.global ? rankNeeds(w, a, aid.good) : []
  const dispatch = needRows.find((r) => !r.reason)?.deal
  const preview = dispatch ? (dispatch.from === a.pos ? dispatch.to : dispatch.from) : null
  const view = travelView(w, a, preview ?? (tab === 'market' || tab === 'warehouse' ? selected : null))
  if (dispatch) view.dispatch = dispatch
  const risks = tab === 'actors' || tab === 'plan' ? rankRelief(w, a) : []
  if (tab === 'actors' || (a.mode === 'patrol' && a.reliefFirst)) view.intercept = risks[0]?.pos
  el('chart').innerHTML = render(w, selected, tab === 'actors' ? focus : 'us', view)
  el('road').innerHTML = roadPanel(a, view, btn)
  el('tabs').innerHTML = Object.entries(names)
    .map(([k, v]) => btn(v, 'tab', k, k === tab ? 'on' : ''))
    .join('')
  if (
    !['rule', 'warehouse'].includes(tab) ||
    !el('panel').contains(document.activeElement) ||
    document.activeElement.tagName !== 'SELECT'
  )
    el('panel').innerHTML =
      tab === 'warehouse'
        ? depotPanel(w, a, selected, depotGood, btn)
        : { plan, team, actors, market, rule: rulePanel }[tab](a, risks, needRows)
  el('filter').textContent = personal ? '查看全境' : '只看本团'
  el('journal').innerHTML =
    w.log
      .filter((l) => !personal || l.personal)
      .map(
        (l) =>
          `<div class="${l.personal ? 'good' : ''}"><time>${time(Math.max(0, l.tick - 1))}</time>${l.text}</div>`,
      )
      .join('') || '<p>选择持续命令或地图上的目的地。世界会记录每一笔交易和交锋。</p>'
  el('supply').innerHTML = goodIds
    .map((g) => {
      const m = Object.values(w.markets)
      const stock = m.reduce((n, v) => n + Math.min(v.stock[g], v.target[g]), 0)
      const need = m.reduce((n, v) => n + v.target[g], 0)
      return `<div class="sub muted">${goods[g]}<span>${stock} / ${need}</span></div><div class="meter"><i style="width:${(100 * stock) / need}%"></i></div>`
    })
    .join('')
}
function save() {
  if (readError || catchingUp) return
  try {
    localStorage.setItem(key, JSON.stringify({ world: w, clock }))
    el('saved').textContent = offline + '本机已保存 · 关闭后依原速度推进，单次最多 72 小时'
  } catch {
    el('saved').textContent = '本机存档不可用，关闭页面会丢失进度。'
  }
}
function runTick() {
  tick(w)
}
const warehouseCash = () => Object.values(w.depots ?? {}).reduce((n, d) => n + d.cash, 0)
async function update() {
  if (catchingUp) return
  let count = 0
  sync(clock, Date.now(), () => count++)
  if (!count) return
  // Keep the prior snapshot intact until the entire elapsed interval is settled.
  catchingUp = true
  const cash = p().cash,
    stored = warehouseCash(),
    units = w.totals.playerSales,
    wins = w.totals.playerWins
  document.body.inert = true
  for (let i = 0; i < count; i++) {
    if (count > 500 && i % 500 === 0) {
      el('date').textContent = '补算中 ' + i + ' / ' + count
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    runTick()
  }
  if (count > 1)
    offline = `离开期间经过 ${count} 刻，随身资金变化 ${p().cash - cash} G${w.depots ? '，仓款变化 ' + (warehouseCash() - stored) + ' G' : ''}，交货 ${w.totals.playerSales - units} 份，获胜 ${w.totals.playerWins - wins} 次 · `
  document.body.inert = false
  catchingUp = false
  draw()
  save()
}
function start() {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const data = JSON.parse(raw)
      if (data.world.version !== 1 || !data.clock || !data.world.actors?.length) throw Error()
      w = data.world
      clock = data.clock
    }
  } catch {
    readError = true
    el('saved').textContent = '存档无法读取，已保留原数据。确认重开后才会覆盖。'
  }
  if (!w) {
    w = createWorld()
    clock = createClock(Date.now())
  }
  draw()
  update()
  save()
  el('chart').scrollLeft = (el('chart').scrollWidth - el('chart').clientWidth) / 2
  setInterval(update, 250)
  window.addEventListener('pagehide', () => {
    update()
    save()
  })
  document.addEventListener('visibilitychange', () => {
    update()
    save()
  })
  el('speed').onchange = (e) => {
    configure(clock, Date.now(), runTick, { ms: Number(e.target.value) })
    draw()
    save()
  }
  document.addEventListener('change', (e) => {
    const input = e.target
    if (input.id.startsWith('depot') && tab === 'warehouse') {
      sync(clock, Date.now(), runTick)
      if (input.id === 'depotTown') selected = input.value
      else if (input.id === 'depotGood' && !w.depots?.[selected]) depotGood = input.value
      else {
        const key = { depotGood: 'good', depotBid: 'bid', depotFloor: 'floor', depotKeep: 'keep' }[
          input.id
        ]
        command(w, {
          type: 'depot',
          action: 'policy',
          to: selected,
          [key]: key === 'good' ? input.value : Number(input.value),
        })
      }
      input.blur()
      draw()
      save()
      return
    }
    if (input.id === 'ruleTown') ruleTown = input.value
    else if (input.id === 'ruleGood') ruleGood = input.value
    else if (input.id === 'ruleLimit') ruleLimit = Number(input.value)
    else if (input.id === 'backhaul') backhaul = input.checked
    else return
    ruleLimit = Math.min(ruleLimit, w.markets[ruleTown].target[ruleGood] - 1)
    input.blur()
    draw()
    el(input.id)?.focus()
  })
  document.addEventListener('keydown', (e) => {
    const node = e.target.closest('[role=button]')
    if (node && ['Enter', ' '].includes(e.key)) {
      e.preventDefault()
      node.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  })
  document.addEventListener('click', (e) => {
    const node = e.target.closest('[data-act]')
    if (!node || catchingUp) return
    const { act, id } = node.dataset
    sync(clock, Date.now(), runTick)
    if (el('panel').contains(node)) node.blur()
    switch (act) {
      case 'run':
        configure(clock, Date.now(), runTick, { running: !clock.running })
        break
      case 'day':
      case 'step':
        configure(clock, Date.now(), runTick, { running: false })
        for (let n = 0; n < (act === 'day' ? 4 : 1); n++) runTick()
        break
      case 'reset':
        if (confirm('重开会覆盖这份本机存档。确认重新开始？')) {
          w = createWorld()
          depotGood = 'grain'
          Object.assign(aid, { global: true, good: 'all', gap: 1, expanded: false })
          clock = createClock(Date.now())
          tab = 'plan'
          focus = 'us'
          following = true
          offline = ''
          readError = false
        }
        break
      case 'ruleMode':
        aid.global = id === 'needs'
        break
      case 'aidGood':
        aid.good = id
        aid.expanded = false
        break
      case 'aidGap':
        aid.gap = Number(id)
        break
      case 'moreAid':
        aid.expanded = !aid.expanded
        break
      case 'needs':
        command(w, { type: 'reserve', policy: 'needs', good: aid.good, gap: aid.gap })
        break
      case 'aid': {
        const [to, good, from] = id.split(':')
        if (command(w, { type: 'aid', to, good, from })) {
          tab = 'plan'
          following = true
        }
        break
      }
      case 'reserve':
        command(w, { type: 'reserve', to: ruleTown, good: ruleGood, limit: ruleLimit, backhaul })
        tab = 'plan'
        following = true
        break
      case 'unreserve':
        command(w, { type: 'reserve', limit: null })
        break
      case 'chooseTown':
        tab = 'rule'
        aid.global = false
        ruleTown = id.split(':')[0]
        ruleGood = id.split(':')[1] ?? ruleGood
        ruleLimit = Math.min(ruleLimit, w.markets[ruleTown].target[ruleGood] - 1)
        break
      case 'filter':
        personal = !personal
        break
      case 'tab':
        tab = id
        if (tab === 'actors') focus = 'us'
        if (tab === 'warehouse') {
          if (!towns[selected]) selected = Object.keys(w.depots ?? {})[0] ?? 'gray'
          following = false
          break
        }
        if (tab === 'rule' && p().reserve) {
          const r = p().reserve
          aid.global = r.policy === 'needs'
          if (aid.global) {
            aid.good = r.good
            aid.gap = r.gap ?? 1
            following = true
            break
          }
          ruleTown = r.to
          ruleGood = r.good
          ruleLimit = r.limit
          backhaul = r.backhaul
        }
        if (tab !== 'market') following = true
        break
      case 'warehouse':
        tab = 'warehouse'
        selected = id
        following = false
        break
      case 'sellRival': {
        const [owner, to, good, count, bid] = id.split(':')
        if (command(w, { type: act, id: owner, to, good, count: Number(count), bid: Number(bid) }))
          runTick()
        break
      }
      case 'depot': {
        const [action, to, good] = id.split(':')
        if (command(w, { type: 'depot', action, to, good })) runTick()
        break
      }
      case 'entity':
        focus = id
        tab = id === 'us' && tab !== 'actors' ? 'plan' : 'actors'
        following = id === 'us'
        break
      case 'loc':
        selected = id
        following = false
        tab = 'market'
        break
      case 'coverGaps':
        command(w, { type: act, value: id === 'gaps' })
        break
      case 'contract':
        if (command(w, { type: 'watch', to: id, contract: true })) {
          tab = 'plan'
          following = true
        }
        break
      case 'renew':
        command(w, { type: 'renew', value: false })
        break
      case 'standDown':
      case 'recall':
        command(w, { type: act, id: Number(id) })
        break
      case 'patrolNormal':
        command(w, { type: 'bountyFirst', value: false })
        command(w, { type: 'reliefFirst', value: false })
        break
      case 'reliefFirst':
      case 'bountyFirst':
        command(w, { type: act, value: true })
        break
      case 'reserveDuty':
        command(w, { type: act, value: !p().reserveDuty })
        break
      case 'lossOnly':
        command(w, { type: act, value: !p().lossOnly })
        break
      case 'secure':
        command(w, { type: act, value: id === 'risk' ? 'risk' : id === 'always' })
        break
      case 'careMax':
      case 'kitMax':
        command(w, { type: act, value: Number(id) })
        break
      case 'treat':
      case 'equip':
        if (command(w, { type: act, to: id })) runTick()
        break
      case 'care':
      case 'tactic':
      case 'flank':
      case 'routing':
      case 'stance':
        command(w, { type: act, value: id })
        break
      case 'dismiss':
        if (confirm('确认遣散这名成员？不会退还招募费。'))
          command(w, { type: 'dismiss', id: Number(id) })
        break
      case 'recruit':
      case 'buy':
      case 'sell':
        if (act === 'recruit' || selected === p().pos) {
          if (command(w, { type: act, good: id, role: id })) runTick()
        }
        break
      default: {
        const [to, good, privateSale] = id.split(':')
        const type = act === 'mode' ? id : act === 'go' ? 'move' : act
        if (command(w, { type, id, to, good, privateSale: privateSale === 'private' })) {
          tab = 'plan'
          following = true
        }
      }
    }
    draw()
    save()
  })
}
if (navigator.locks) {
  navigator.locks.request(key, async () => {
    start()
    await new Promise((resolve) => window.addEventListener('pagehide', resolve, { once: true }))
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  el('saved').textContent = '若已在其他标签打开，请先关闭另一页。'
} else start()
