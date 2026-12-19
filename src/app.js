import { growthHint } from './coordination-view.js'
import { stepPanel } from './sidestep-view.js'
import { careOutlook } from './care.js'
import { rebuildPanel, lossBrief } from './rebuild-view.js'
import { convoyPanel, warningCover, saleWarning } from './convoy-view.js'
import { reportAt } from './combat-log.js'
import { formations } from './formations.js'
import { terrainNames } from './terrain.js'
import { formationPanel } from './formation-view.js'
import { contactPoints } from './routing.js'
import { openAbsence, recordAbsence, absenceView } from './absence.js'
import { combatPanel, banner, head } from './combat-view.js'
import { skillPanel } from './combat-skill.js'
import { wildPoint, isWild } from './map.js'
import { masteryBrief, masteryPanel } from './mastery-view.js'
import { automationView } from './automation-view.js'
import { landing, measure, after, direction } from './helm.js'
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
import {
  formationComparison,
  responsePanel,
  forecast,
  travelView,
  roadPanel,
  stances,
} from './road-view.js'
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
  mastery: '成长',
  combat: '战阵',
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
  personal = true,
  following = true
let report = null,
  zoom = 1,
  single = false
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
  if (a.rebuild) return '返镇补' + roles[a.rebuild.role].name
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
   ${threats.map((b) => `<p>${b.name}距此一步内 · 单队 · ${forecast(a, b, pos)}</p>`).join('')}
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
  if (a.rebuild) return '<div class="card">原令 · ' + modes[a.mode] + '。补员完成后自动继续。</div>'
  if (careOutlook(w, a) || a.tending)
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
            .map((b) => `<p>${b.name} · 若单独接战 · ${forecast(a, b, b.pos)}</p>`)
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
    ${btn('查看商队', 'entity', m.id, 'wide')}</div>${convoyPanel(a, btn, true)}`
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
    press: '能守则守，否则强攻能赢就打，接受伤休。仍不敌才尝试脱离。',
    adaptive: '能守则守，否则优先脱离，必要时强攻取胜。脱离后由在场守军或商队接敌。',
  }
  return `<div class="sub"><h1>${state(a)}</h1>${btn('定位本团', 'entity', 'us')}</div>
    <p>点地图空地自由行军，点城镇看行情，点旗帜追踪或护送。${a.shift ? `现在改派会损失 ${bond} G 押金。` : ''}</p>
    ${
      activity ||
      (a.mode === 'trade'
        ? '<div class="card"><h3>自动比价中</h3>' +
          (shipment(a) || '<p>空载到镇会重选货源。先买货、赶路、卖出，再选下一单。</p>') +
          '</div>'
        : `<div class="card"><h3>${load(a) ? '寻找买家' : '按现价估算 · 到镇会重新比价'}</h3>
    ${
      deal
        ? `<h2>${points[deal.from].name} → ${towns[deal.to].name}</h2>
    <p>${goods[deal.good]} × ${deal.count}　约 ${deal.length + (a.packing ? 1 : 0)} 刻${deal.packing || a.packing ? '（含加固一刻）' : ''}${deal.allowance ? '（含预留 ' + deal.allowance + ' 刻）' : ''}<br>${deal.loaded ? '预计收款 ' + deal.revenue : '进货 ' + deal.cost + '　预计毛利 ' + (deal.revenue - deal.cost)} G · 到站按现价成交</p>
    ${deal.depot ? `<p>预计卖给同行仓 ${deal.depotCount} 件，余下交给市场。</p>` : ''}
    ${btn('只跑这一趟', 'supply', deal.to + ':' + deal.good + (deal.depot ? ':private' : ''), 'wide gold')}`
        : '<p>暂时没有合算的去处。理货每天一班，市场付 5 G。</p>'
    }</div>`)
    }

    <h3>持续命令 · 点选后立即执行</h3>
    <div class="grid">${['trade', 'patrol', 'work', 'rest'].map((m) => btn(m === 'rest' ? '停止并休整' : modes[m], 'mode', m, a.mode === m ? 'active' : '')).join('')}</div>
    ${btn(modes.contract, 'mode', 'contract', a.mode === 'contract' ? 'wide active' : 'wide', a.mode === 'contract')}
    ${rebuildPanel(w, a, btn)}
    ${patrolBrief(w, a, btn, risks)}
    ${['patrol', 'watch', 'contract'].includes(a.mode) ? convoyPanel(a, btn) : ''}
    <h3>途中遭遇</h3><div class="chips">${Object.keys(stances)
      .map((s) => btn(stances[s], 'stance', s, a.stance === s ? 'active' : ''))
      .join('')}</div><p>${stance[a.stance]}</p>
    ${responsePanel(a, btn)}
    ${formationPanel(a, btn)}
    ${skillPanel(a, btn)}
    ${carePanel(w, a, btn)}
    ${tacticPanel(w, a, btn)}
    ${a.mode === 'patrol' || a.mode === 'hunt' ? flankPanel(w, a, btn) : ''}
    ${packingPanel(a)}
    ${offersPanel(a)}
    <p>${a.units.length >= 5 ? (a.reserveDuty ? '自动调动开启，空载且军饷不足三日时回城减员。' : '理货每天最多 5 G。可在队伍页开启自动调动后备。') : a.rebuild ? '取消补员可提前恢复原令。' : a.recovering ? '钱够六天薪饷后恢复原命令。' : '暂停会保留命令，休整会停止任务。小队不足四日薪饷时可回城理货。'}</p>`
}
function market(a) {
  const m = w.markets[selected],
    at = a.pos === selected
  const title =
    '<h1>' +
    points[selected].name +
    '</h1>' +
    (at
      ? '<strong>本团在此</strong>'
      : '<div class="arrival">' +
        roadPanel(a, travelView(w, a, selected), btn) +
        btn('前往这里', 'go', selected, 'gold wide') +
        '</div>')
  if (isWild(selected))
    return (
      title +
      '<p>离开商路，按直线距离行军。两队同时靠近就会相遇。点空地可以中途改向，点城镇可返回市场。</p>' +
      nearby(a)
    )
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
    ${reserves.map((u, i) => `<div class="row"><span>${u.name} · 参战 ${u.xp} 次${u.blocked ? ' · 拦下 ' + u.blocked + ' 人' : ''}</span>${btn('6 G 归队', 'recall', i, '', !at || a.cash < 6)}</div>`).join('')}
  </div>
  <table><tr><th>成员</th><th>参战</th><th>状态</th><th>调动</th></tr>${a.units
    .map((u, i) => {
      const disabled =
        !at || !!u.wounded || u.role === 'leader' || load(a) > a.capacity - roles[u.role].capacity
      const condition = u.wounded ? '伤休 ' + u.wounded + ' 日' : line.includes(u) ? '就绪' : '停战'
      return `<tr><td>${i + 1} · ${u.name}${u.decisiveAt ? '<br>' + btn('首功 ' + u.decisiveAt + ' 刻', 'detail', u.decisiveAt, '', !reportAt(w, u.decisiveAt)) : ''}${u.blocked ? '<br><small>拦下 ' + u.blocked + ' 人</small>' : ''}</td><td>${u.xp}${u.training ? ' · 操练+' + u.training : ''}</td><td class="${line.includes(u) ? 'good' : 'bad'}">${condition}</td><td>${i ? btn('休役', 'standDown', i, '', disabled || s.wage <= 3 || s.wounded >= s.wage - 1) + ' ' + btn('遣散', 'dismiss', i, '', disabled) : ''}</td></tr>`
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
function pursuitWarning(a, b) {
  const path = route(a.pos, b.pos)
  const turns = Math.ceil(path.length / 2)
  const time =
    path.some(isWild) || isWild(a.pos)
      ? '野外接近时可能交手'
      : turns <= 1
        ? '可能当刻接战'
        : '沿商路相向，最快约 ' + turns + ' 刻接触'
  const others = w.actors.filter(
    (e) =>
      e !== b &&
      e.kind === 'raider' &&
      !e.recovering &&
      e.cooldown <= 1 &&
      path.some((id) => contactPoints(e).includes(id)),
  )
  return (
    time +
    '。' +
    (others.length
      ? others
          .map((e) => {
            const pos = path.find((id) => contactPoints(e).includes(id))
            return (
              '<h3 class="bad">' +
              e.name +
              '也在沿线，可能先来拦截</h3>' +
              formationPanel(a, btn, e, pos) +
              '<span>' +
              forecast(a, e, pos) +
              '</span>'
            )
          })
          .join('')
      : '其他敌队也可能拦截。')
  )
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
    ${
      b.kind === 'raider'
        ? `${responsePanel(a, btn, travelView(w, a).joint)}<h3>单队接战预估 · 相距 ${route(a.pos, b.pos).length} 步</h3>
 <div class="chips">${Object.entries(stances)
   .map(([k, v]) => btn(v, 'stance', k, a.stance === k ? 'active' : ''))
   .join('')}</div>
 ${formationPanel(a, btn, b)}
 <p>${forecast(a, b, b.pos)}</p><div class="muted">${pursuitWarning(a, b)}</div><p>${flankForecast(w, a, b)}</p>`
        : ''
    }
    ${btn(b.kind === 'raider' && load(b) ? '截回货物' : '追至接触', 'hunt', b.id, b.kind === 'raider' ? 'wide gold' : 'gold')} ${b.kind === 'raider' ? skillPanel(a, btn) : ''} ${b.kind === 'merchant' ? btn('随队护商', 'escort', b.id, 'wide gold') + '<p>追上后随车先迎战。载货同行每步 2 G。休整、避开、失守或商队付不起时不领。</p>' + convoyPanel(a, btn, true) : ''}</div>`
      : '') +
    patrolPanel(w, a, btn, risks, b.kind !== 'merchant') +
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

let chosen = null,
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let shown = null,
  hideTimer
function showBattle(r, replay = false) {
  const box = el('fight')
  clearTimeout(hideTimer)
  if (!r) {
    box.hidden = true
    box.innerHTML = ''
    return
  }
  box.dataset.replay = String(replay)
  box.dataset.start = w.tick
  box.hidden = false
  box.innerHTML = banner(r, btn, !reduced)
  if (replay) box.scrollIntoView({ block: 'center' })
  hideTimer = setTimeout(
    () => showBattle(null),
    replay ? 8000 : r.support || r.opening?.result ? 5500 : 3900,
  )
}
function lastBattle(threat) {
  const box = el('fight')
  if (
    !box.hidden &&
    w.tick > Number(box.dataset.start) &&
    (threat || (!clock.running && box.dataset.replay !== 'true'))
  )
    showBattle(null)
  const replaying = !box.hidden && box.dataset.replay === 'true'
  const r = w.battles?.[0]
  if (r !== shown) {
    shown = r
    if (!replaying) {
      if (!r || catchingUp || (threat && r.tick !== w.tick) || r.tick < w.tick - 3) showBattle(null)
      else showBattle(r)
    }
  }
  if (r)
    el('report').innerHTML +=
      `<div class="sub last-fight"><span>上次交锋 · ${head(r)}${p().mode === 'hunt' && p().job.id !== r.enemy ? ' · 仍在' + state(p()) : ''}</span><div>${btn('回放', 'replay', r.tick)} ${btn('详情', 'detail', r.tick)}</div></div>`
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
    ['冬哨边境 · 你的位置', landing(a)],
    ['资金', a.cash + ' G'],
    ['每日薪饷', s.wage + ' G'],
    ['战力', s.power],
    ['可出战', s.ready + ' / ' + a.units.length],
    ['货舱', load(a) + ' / ' + a.capacity],
  ]
    .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`)
    .join('')
  el('growth').innerHTML = masteryBrief(w, a, btn)
  el('returning').hidden = !offline
  el('returning').innerHTML = offline ? offline + btn('知道了', 'dismissReturn') : ''
  const needRows = tab === 'rule' && aid.global ? rankNeeds(w, a, aid.good) : []
  const dispatch = needRows.find((r) => !r.reason)?.deal
  const preview = dispatch ? (dispatch.from === a.pos ? dispatch.to : dispatch.from) : null
  const view = travelView(w, a, preview ?? (tab === 'market' || tab === 'warehouse' ? selected : null))
  if (dispatch) view.dispatch = dispatch
  const risks =
    tab === 'actors' || tab === 'plan' || ['patrol', 'watch', 'escort', 'contract'].includes(a.mode)
      ? rankRelief(w, a)
      : []
  if (tab === 'actors' || (a.mode === 'patrol' && a.reliefFirst)) view.intercept = risks[0]?.pos
  el('chart').innerHTML = render(w, selected, tab === 'actors' ? focus : 'us', view)
  const svg = el('chart').firstElementChild
  svg.style.width = zoom * 100 + '%'
  el('destination').innerHTML = direction(w, view, selected, tab, btn)
  const body = roadPanel(a, view, btn)
  const previewing = tab === 'market' && selected !== a.pos
  el('road').innerHTML = previewing ? '' : body
  if (previewing) el('destination').innerHTML += '<div class="journey">' + body + '</div>'
  const on = w.automation?.current
  const opened = [...el('automation').querySelectorAll('details[open]')].map((d) => d.dataset.stepAt)
  el('automation').innerHTML =
    on || w.automation?.previous
      ? (on
          ? '<div class="sub"><strong>' +
            (clock.running ? '● 自动执行中' : 'Ⅱ 已暂停 · 保留命令') +
            '</strong><div>' +
            btn(clock.running ? '暂停' : '恢复', 'run') +
            ' ' +
            btn('停止任务', 'mode', 'rest') +
            '</div></div>'
          : '') + automationView(w, btn, view.joint?.step)
      : ''
  if (on?.mode === 'patrol' && on.streak >= 3)
    el('automation').innerHTML += btn('查看战阵合练', 'tab', 'mastery')
  for (const d of el('automation').querySelectorAll('details'))
    d.open = opened.includes(d.dataset.stepAt)
  el('quick').innerHTML =
    !on && a.mode === 'rest' && !a.errand
      ? btn('▶ 自主跑商', 'mode', 'trade', 'gold') +
        btn('巡路讨赏', 'mode', 'patrol') +
        btn('当地谋生', 'mode', 'work')
      : btn(state(a) + ' · 指挥', 'openPlan')
  el('report').innerHTML = report
    ? '<strong>本团实况 · ' +
      time(Math.max(0, report.tick - 1)) +
      '</strong>　' +
      report.summary +
      (report.delta ? '<div class="good">' + report.delta + '</div>' : '')
    : '<strong>你是无冠战团的队长。</strong> 卫士和斥候与你一同驻扎在灰石城。点空地选目的地，或接一单生意。'
  if (!report && w.tick) el('report').textContent = '无冠战团 · ' + state(a) + ' · ' + landing(a)

  el('report').innerHTML += lossBrief(w, a, btn)
  const pendingSale = saleWarning(w, a, btn)
  el('report').innerHTML += pendingSale + warningCover(w, a, risks, btn, !!pendingSale)
  if (w.missedCover === w.tick)
    el('report').innerHTML += '<div>未在指定交锋中改令，单次护货已到期。</div>'
  if (w.lastRegroup?.tick === w.tick)
    el('report').innerHTML += '<div class="good">' + w.lastRegroup.name + '在城门等候 · 本刻未领费</div>'
  if (w.lastEscortLoss?.tick === w.tick)
    el('report').innerHTML +=
      '<div class="bad">' +
      w.lastEscortLoss.name +
      '失守 · ' +
      w.lastEscortLoss.reason +
      ' · 丢货 ' +
      w.lastEscortLoss.stolen +
      ' 件</div>'
  if (w.missedStep === w.tick) el('report').innerHTML += '<div>接敌条件已变，单次机动令已失效。</div>'
  if (view.joint)
    el('report').innerHTML +=
      '<div class="sub"><strong class="bad">' +
      (a.mode === 'patrol' && !view.joint.step
        ? '敌军集结 · 暂无巡路夹击预案 '
        : '可能合击 · 敌军集结点 ') +
      points[view.joint.to].name +
      '<br>' +
      formationComparison(view.joint) +
      (view.joint.drill && !view.joint.drill.reason
        ? '<br>合练可无伤胜 · ' + view.joint.drill.response
        : '') +
      '</strong>' +
      btn('调整截援', 'tab', 'combat') +
      '</div>' +
      (view.joint.step ? stepPanel(a, view.joint, btn) : '')
  if (on?.mode === 'patrol' && on.streak >= 3)
    el('report').innerHTML +=
      '<div class="sub"><span>连续脱离 ' +
      on.streak +
      ' 次 · 主阵未获实战<br>保留巡路 · 当前' +
      stances[a.stance] +
      '</span>' +
      (a.stance === 'adaptive'
        ? btn('改用求胜 · 强攻能赢就打，可能受伤', 'stance', 'press')
        : btn('查看战阵合练', 'tab', 'mastery')) +
      '</div>'
  lastBattle(view.joint)
  const recent = w.battles?.[0]
  if (recent?.pairGrowth && recent.tick === w.tick)
    el('report').innerHTML += growthHint(recent.pairGrowth, recent.us.ranks, true)
  if (recent?.unlocked && w.tick - recent.tick <= 3)
    el('report').innerHTML +=
      '<div class="sub win-order"><span>' +
      terrainNames[recent.unlocked] +
      '首胜 · 现用' +
      (a.formation === 'orders' ? '按地形自动布阵' : formations[a.formation ?? 'line']) +
      '</span>' +
      (a.formation === 'orders'
        ? btn('调整预案', 'tab', 'combat')
        : btn('启用按地形', 'formation', 'orders')) +
      '</div>'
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
        : {
            plan,
            team,
            combat: () => combatPanel(w, a, btn, chosen, reduced),
            mastery: () => masteryPanel(w, a, btn),
            actors,
            market,
            rule: rulePanel,
          }[tab](a, risks, needRows)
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
    localStorage.setItem(key, JSON.stringify({ world: w, clock, report, single, reduced }))
    el('saved').textContent =
      '本机已保存 · ' + (clock.running ? '关闭后依原速度推进，单次最多 72 小时' : '暂停时关闭不会推进')
  } catch {
    el('saved').textContent = '本机存档不可用，关闭页面会丢失进度。'
  }
}
function runTick() {
  const start = measure(w)
  tick(w)
  report = after(w, start)
  if (single && p().mode === 'rest' && !p().errand) {
    clock.running = false
    single = false
    clock.remainder = 0
  }
}
function autoTick() {
  if (clock.running) runTick()
}
function issue(cmd) {
  const wasRebuilding = p().rebuild || p().afterLoss
  if (!command(w, cmd)) return
  showBattle(null)
  tab = 'plan'
  following = true
  single = ['move', 'hunt', 'supply'].includes(cmd.type) || (cmd.type === 'aid' && p().mode === 'rest')
  clock.remainder = 0
  clock.running = cmd.type !== 'rest'
  if (clock.running) runTick()
  else
    report = {
      tick: w.tick,
      summary:
        '已停止任务，原地休整。保留货物 ' +
        load(p()) +
        ' 件。' +
        (towns[p().pos] ? '' : '野外仍有遇袭风险。'),
    }
  if (wasRebuilding && !p().rebuild && !p().afterLoss) report.summary += ' 已撤销补员，未扣招募费。'
}
function locate(id) {
  const chart = el('chart'),
    svg = chart.firstElementChild
  const loc = points[id]
  chart.scrollLeft = (svg.clientWidth * loc.x) / 900 - chart.clientWidth / 2
  chart.scrollTop = (svg.clientHeight * loc.y) / 570 - chart.clientHeight / 2
}
function wildClick(e) {
  const svg = e.target.closest('#chart svg')
  if (!svg || e.target.closest('[data-act]') || catchingUp) return
  showBattle(null)
  const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
  const id = wildPoint(point.x, point.y)
  if (!id) return
  following = false
  selected = id
  tab = 'market'
  draw()
}
async function update() {
  if (catchingUp) return
  let count = 0
  sync(clock, Date.now(), () => count++)
  if (!count) return
  // Keep the prior snapshot intact until the entire elapsed interval is settled.
  catchingUp = true
  const start = measure(w)
  const ledger = count > 1 ? openAbsence(w) : null
  document.body.inert = true
  for (let i = 0; i < count && clock.running; i++) {
    if (count > 500 && i % 500 === 0) {
      el('date').textContent = '补算中 ' + i + ' / ' + count
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    runTick()
    if (ledger) recordAbsence(ledger, w)
  }
  count = w.tick - start.tick
  if (count > 1) {
    offline = absenceView(ledger, w)
    shown = w.battles?.[0]
    showBattle(null)
  }
  document.body.inert = false
  catchingUp = false
  draw()
  if (following && start.pos !== p().pos) locate(p().pos)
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
      report = data.report ?? null
      single = !!data.single
      reduced = data.reduced ?? reduced
      shown = w.battles?.[0]
    }
  } catch {
    readError = true
    el('saved').textContent = '存档无法读取，已保留原数据。确认重开后才会覆盖。'
  }
  if (!w) {
    w = createWorld()
    clock = { ...createClock(Date.now()), ms: 2000 }
  }
  draw()
  update()
  save()
  locate(p().pos)
  el('chart').addEventListener('click', wildClick)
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
    configure(clock, Date.now(), autoTick, { ms: Number(e.target.value) })
    draw()
    save()
  }
  document.addEventListener('change', (e) => {
    const input = e.target
    if (input.id.startsWith('depot') && tab === 'warehouse') {
      sync(clock, Date.now(), autoTick)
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
    const fromGrowth = el('growth').contains(node)
    const fromPanel = el('panel').contains(node)
    sync(clock, Date.now(), autoTick)
    if (el('panel').contains(node)) node.blur()
    if (['loc', 'entity', 'center'].includes(act)) showBattle(null)
    switch (act) {
      case 'battle':
        chosen = Number(id)
        break
      case 'motion':
        reduced = !reduced
        showBattle(null)
        break
      case 'hideFight':
        showBattle(null)
        break
      case 'detail':
        tab = 'combat'
        chosen = Number(id)
        showBattle(null)
        break
      case 'replay':
        showBattle(reportAt(w, Number(id)), true)
        break
      case 'openPlan':
        tab = 'plan'
        following = true
        el('tabs').scrollIntoView()
        break
      case 'center':
        tab = 'plan'
        following = true
        focus = 'us'
        break
      case 'zoom':
        zoom = Math.min(2.5, Math.max(1, zoom + Number(id) * 0.5))
        break
      case 'mastery': {
        const before = measure(w)
        if (command(w, { type: act, id })) report = after(w, before)
        break
      }
      case 'dismissReturn':
        offline = ''
        break
      case 'run':
        configure(clock, Date.now(), autoTick, { running: !clock.running })
        break
      case 'day':
      case 'step': {
        configure(clock, Date.now(), autoTick, { running: false })
        const balance = act === 'day' && (p().rebuild || p().afterLoss) ? openAbsence(w) : null
        for (let n = 0; n < (act === 'day' ? 4 : 1); n++) {
          runTick()
          if (balance) recordAbsence(balance, w)
        }
        if (balance && balance.end.totals.rebuildTicks > (balance.start.totals.rebuildTicks ?? 0)) {
          const items = Object.entries(balance.flows)
            .filter(([, x]) => x)
            .map(([key, x]) => key + ' ' + (x > 0 ? '+' : '') + x)
          report.summary +=
            ' 本次四刻 ' +
            balance.start.cash +
            ' → ' +
            balance.end.cash +
            ' G' +
            (items.length ? '（' + items.join('、') + '）' : '') +
            '。'
        }
        break
      }
      case 'reset':
        if (confirm('重开会覆盖这份本机存档。确认重新开始？')) {
          w = createWorld()
          depotGood = 'grain'
          Object.assign(aid, { global: true, good: 'all', gap: 1, expanded: false })
          clock = { ...createClock(Date.now()), ms: 2000 }
          tab = 'plan'
          focus = 'us'
          following = true
          report = null
          chosen = null
          shown = null
          showBattle(null)
          single = false
          zoom = 1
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
        issue({ type: 'aid', to, good, from })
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
        if (tab === 'combat') {
          chosen = null
          showBattle(null)
        }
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
        issue({ type: 'watch', to: id, contract: true })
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
      case 'recoverOrders':
        if (p().afterLoss) command(w, { type: 'rebuild', role: null })
        command(w, { type: 'stance', value: 'adaptive' })
        command(w, { type: 'care', value: 'town' })
        command(w, { type: 'careMax', value: 0 })
        break
      case 'rebuildLater':
      case 'rebuild':
        if (command(w, { type: 'rebuild', role: id || null, afterLoss: act === 'rebuildLater' }))
          showBattle(null)
        break
      case 'coverOnce': {
        const [cart, enemy, tick] = id.split(':')
        command(w, { type: act, id: cart || null, enemy, tick: Number(tick) })
        break
      }
      case 'stayLoaded':
        command(w, { type: act, value: !p().stayLoaded })
        break
      case 'showStep':
        showBattle(null)
        break
      case 'stepOnce': {
        const [t, to] = id.split(':')
        if (Number(t) === w.tick + 1) command(w, { type: act, tick: Number(t), to: to || null })
        break
      }
      case 'sidestep':
        command(w, { type: act, value: !p().sidestep })
        break
      case 'regroup':
        command(w, { type: act, value: !p().regroup })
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
      case 'setGround': {
        const [terrain, value] = id.split(':')
        command(w, { type: 'formation', terrain, value })
        break
      }
      case 'formation':
      case 'skill':
      case 'care':
      case 'tactic':
      case 'convoy':
      case 'response':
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
        issue({ type, id, to, good, privateSale: privateSale === 'private' })
      }
    }
    draw()
    if (
      ['center', 'zoom', 'reset'].includes(act) ||
      (following && ['mode', 'go', 'step', 'day', 'hunt', 'supply'].includes(act))
    )
      locate(selected)
    if (
      window.innerWidth <= 1020 &&
      ((act === 'tab' && (fromGrowth || id === 'combat')) ||
        act === 'detail' ||
        act === 'battle' ||
        (act === 'entity' && id !== 'us'))
    )
      el('tabs').scrollIntoView()
    if (
      window.innerWidth <= 1020 &&
      fromPanel &&
      ['mode', 'contract', 'hunt', 'escort', 'go', 'watch', 'aid', 'supply'].includes(act) &&
      tab === 'plan'
    )
      window.scrollTo(0, 0)
    if (act === 'showStep') {
      locate(p().pos)
      el('chart').scrollIntoView({ block: 'center' })
    }
    if (window.innerWidth <= 1020 && act === 'mastery') window.scrollTo(0, 0)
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
