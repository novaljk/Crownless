import { stepHistory } from './sidestep-view.js'
import { careOutlook } from './care.js'
import { rebuildStatus } from './rebuild-view.js'
import { roles } from './company.js'
import { priceFor } from './rebuild.js'
import { regroupAtGate } from './cover.js'
import { lastPair, jointReports, lastConvoy, lastDecisive } from './combat-log.js'
import { terrainAt, terrainNames } from './terrain.js'
import { points, towns } from './map.js'
import { goods } from './market.js'

const labels = {
  work: ['当地谋生', '领薪班次'],
  trade: ['自主跑商', '整批售完'],
  patrol: ['巡路', '巡回圈数'],
  escort: ['随队护商', '付费路段'],
  contract: ['自动寻约', '结清班次'],
  watch: ['定点驻守', '结清班次'],
}
const place = (id) => points[id]?.name ?? '目的地'
const actor = (w, id) => w.actors.find((a) => a.id === id)
const signed = (n) => (n > 0 ? '+' : '') + n
const net = (r) => signed(r.income - r.expense)

// Describe the current orders without running the planner a second time.
function status(w, a) {
  const here = place(a.pos)
  const moving = a.goal && a.goal !== a.pos
  const road = moving ? here + ' → ' + place(a.goal) : here
  if (a.breakaway) return ['脱离追兵', '脱离后恢复原令']
  if (a.stall) return ['战后整货，余 ' + a.stall + ' 刻', '清点余货并重新选路']
  if (!a.units.some((u) => !u.wounded)) return ['全员负伤', '夜结检查是否有人能出勤']
  if (a.packing) return [here + ' · 等待加固', '加固 ' + a.packing + ' 件后出发']
  const care = careOutlook(w, a)
  if (care) {
    const dest = care.goal ? here + ' → ' + place(care.goal) : here
    return [
      dest + ' · ' + (care.steps ? '返镇休养' : '就地养伤'),
      '预计第 ' + care.night + ' 日夜末全员归队，随后复命（未计新伤和治疗）',
    ]
  }
  if (a.shift) return [here + ' · 值守 ' + a.shift.served + '/4 刻', '守满结算，失守扣押金']
  if (a.errand) {
    const e = a.errand
    if (e.phase !== 'deliver') return [road + ' · 处理余货', '清仓后恢复原令']
    return a.cargo[e.good]
      ? ['保供 · 运' + goods[e.good] + '去' + place(e.to), '到站核对收货量']
      : ['保供 · 去' + place(e.from) + '取' + goods[e.good], '采购前复核' + place(e.to) + '需求']
  }
  if (a.haul) return [road + ' · 处理缴获', '到站复核出价']
  if (a.rebuild) {
    const role = a.rebuild.role,
      { goal, price } = priceFor(a, role)
    return [
      road + ' · 补' + roles[role].name + ' ' + a.cash + '/' + goal + ' G',
      !towns[a.pos]
        ? '返镇，途中仍可能遇袭'
        : a.cash < goal
          ? '理货攒钱，每日一班 5 G，照付军饷'
          : '招一人用一刻，支付 ' + price + ' G 后恢复原令',
    ]
  }
  if (a.recovering) return [road + ' · 筹饷', '资金充足后恢复原令']
  if (a.mode === 'work') {
    if (!towns[a.pos]) return [road, '到镇找理货活']
    if (w.worked?.[a.pos]) return [here + ' · 今日理货已满', '明晨再查空缺']
    return [here + ' · 等候开工', '核对岗位和市场余钱']
  }
  if (a.mode === 'trade') {
    const f = a.freight
    if (f) return [goods[f.good] + ' × ' + a.cargo[f.good] + ' → ' + place(f.to), '到站复核报价与余量']
    if (Object.values(a.cargo).some(Boolean)) return [road + ' · 带货', '寻找可成交的买家']
    return [moving ? road + ' · 取货' : here + ' · 空载', '比较买卖差价与路费']
  }
  if (a.mode === 'escort') {
    const m = actor(w, a.job?.id)
    const hold = regroupAtGate(w, a, m)
    if (hold)
      return [
        here + ' · ' + m.name + '预计在城门等候',
        hold.steps
          ? '距会合 ' + hold.steps + ' 步，等候不付费'
          : '休战还剩 ' + hold.cooldown + ' 刻，等候不付费',
      ]
    if (m?.pos === a.pos && a.cooldown > 1) return [here + ' · 已会合，休战中', '随行但无法拦敌或领费']
    return m?.pos === a.pos
      ? [here + ' · 已会合' + m.name, '随车移动，载货且付得起才收护费']
      : ['赶往' + place(m?.pos) + '会合' + (m?.name ?? '商队'), '复查商队位置']
  }
  if (a.mode === 'watch') return [road, a.job?.contract ? '到岗复核能否签约' : '警戒过路敌人']
  if (a.mode === 'contract')
    return [a.bid ? road + ' · 赴约' : here + ' · 寻找委托', '核对空岗、兵力与报酬']
  if (a.mode === 'patrol' && a.lastStep === w.tick)
    return [here + ' · 已侧撤一步', '恢复巡路，重新观察敌旗']
  if (a.relief) return [road + ' · 增援商队', '复核拦截时机']
  if (a.quarry) return [road + ' · 追赏', '确认赏单与敌情']
  return [road, a.reliefFirst ? '先查受威胁商车' : a.bountyFirst ? '先查可领赏单' : '搜索附近敌人']
}

function result(r) {
  const parts = [labels[r.mode][1] + ' ' + r.cycles]
  if (r.rebuildTicks)
    parts.push('补员 ' + r.rebuildTicks + ' 刻' + (r.rebuildPay ? '，理货 +' + r.rebuildPay + ' G' : ''))
  if (r.lastRebuild)
    parts.push(
      '招募 ' +
        r.rebuildHires +
        ' 人 −' +
        r.rebuildSpent +
        ' G，最近第 ' +
        r.lastRebuild.tick +
        ' 刻增' +
        roles[r.lastRebuild.role].name +
        '，当时战力 ' +
        r.lastRebuild.before +
        ' → ' +
        r.lastRebuild.power,
    )
  if (r.rebuildStopped && r.rebuildStopped.tick > (r.lastRebuild?.tick ?? 0))
    parts.push('补员已取消 · ' + r.rebuildStopped.reason)
  if (r.fees) parts.push('随车费 +' + r.fees + ' G')
  if (r.regroupTicks) parts.push('商车等候 ' + r.regroupTicks + ' 刻')
  if (r.convoyCommits)
    parts.push(
      '临时求胜 ' +
        r.convoyCommits +
        ' 次，救车 ' +
        r.convoySaves +
        ' 次（免劫基价 ' +
        r.convoyValue +
        ' G，不计收入）',
    )
  if (r.escortLosses)
    parts.push(
      '护送目标失守 ' +
        r.escortLosses +
        ' 次，丢货 ' +
        r.escortLost +
        ' 件。最近第 ' +
        r.lastLoss.tick +
        ' 刻 · ' +
        r.lastLoss.reason,
    )
  if (r.sold) parts.push('卖出 ' + r.sold + ' 件')
  if (r.supplied) parts.push('保供交付 ' + r.supplied + ' 件')
  if (r.wins || r.losses) parts.push(r.wins + ' 胜 ' + r.losses + ' 负')
  if (r.escapes) parts.push('脱离 ' + r.escapes + ' 次')
  if (r.sidesteps) parts.push('侧撤 ' + r.sidesteps + ' 次')
  if (r.coordinated)
    parts.push(
      '协同迎战 ' +
        r.coordinated +
        ' 次，其中自动 ' +
        (r.autoCoordinated ?? 0) +
        ' 次，换阵与截援缺一不可 ' +
        (r.pairedWins ?? 0) +
        ' 次',
    )
  if (r.joint)
    parts.push('遭合击 ' + r.joint + ' 次，截援 ' + r.cuts + ' 次，合计胜 ' + r.jointWins + ' 场')
  if (r.attempted)
    parts.push(
      '斥候出动 ' +
        (r.scoutCuts ?? 0) +
        ' 次，卫士 ' +
        (r.guardCuts ?? 0) +
        ' 次，拦下 ' +
        r.blocked +
        '/' +
        r.attempted +
        ' 名援兵',
    )
  if (r.guided) parts.push('敌方斥候带路 ' + r.guided + ' 次')
  if (r.duels)
    parts.push(
      '前哨 ' +
        r.duels +
        ' 场，抢先 ' +
        r.vanguardWins +
        '，伤退 ' +
        r.vanguardWounds +
        (r.autoLeads ? ' · 按地形派出 ' + r.autoLeads + ' 次' : ''),
    )
  return parts.join(' · ')
}

function summary(r) {
  return `收入 ${r.income} · 支出 ${r.expense} · <b class="${r.income < r.expense ? 'bad' : 'good'}">净额 ${net(r)} G</b>`
}

function campaignHistory(r) {
  if (r.mode !== 'escort' && r.mode !== 'patrol') return ''
  const { fees = 0, captured = 0, rewards = 0, spoils = 0, lostGold = 0 } = r
  const income = r.income - fees - captured - rewards - spoils - (r.rebuildPay ?? 0) - (r.workPay ?? 0)
  const expense = r.expense - r.wages - lostGold - (r.rebuildSpent ?? 0)
  return (
    `<div>本轮收入${r.mode === 'escort' ? ' · 随车费 ' + fees : ''} · 夺金 ${captured} · 赏金 ${rewards} · 卖缴获 ${spoils}${r.rebuildPay ? ' · 补员理货 ' + r.rebuildPay : ''}${r.workPay ? ' · 常规理货 ' + r.workPay : ''} · 其他 ${income} G<br>
 本轮支出 · 军饷 ${r.wages} · 战败失金 ${lostGold}${r.rebuildSpent ? ' · 补员 ' + r.rebuildSpent : ''} · 其他 ${expense} G</div>` +
    (r.lossesOnRoad ?? [])
      .map(
        (e) =>
          `<div class="bad">第 ${e.tick} 刻 · ${place(e.pos)} · ${e.reason} · ${e.thief}击败${e.name}，丢货 ${e.stolen} 件</div>`,
      )
      .join('')
  )
}
function history(r) {
  const rows = r.days
    .slice()
    .reverse()
    .map(
      (d) =>
        `<tr><td>${d.day}</td><td>${d.cycles}</td><td>${d.supplied}</td><td>${d.income}</td><td>${d.expense}</td><td>${net(d)}</td></tr>`,
    )
  return `<div class="muted">第 ${Math.floor(r.start / 4) + 1} 日起 · ${r.end - r.start} 刻 · 已付薪 ${r.wages} G${r.collected ? ' · 仓款转入 ' + r.collected + ' G' : ''}</div>
    ${r.maxDefeats >= 2 ? '<div>本轮最多连续失利 ' + r.maxDefeats + ' 败（脱离不重置）。</div>' : ''}
    ${campaignHistory(r)}
    ${
      rows.length
        ? `<table><thead><tr><th>日</th><th>${labels[r.mode][1]}</th><th>保供</th><th>收入</th><th>支出</th><th>净额</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`
        : '尚未推进'
    }`
}

function highlights(w, current, btn) {
  if (!btn || !current?.joint) return ''
  return jointReports(w)
    .filter((r) => r.tick > current.start)
    .map((r) => {
      const h = r.support
      const response = h.cut
        ? (h.role === 'guard' ? '卫士' : '斥候') + '拦' + (h.blocked ?? h.count) + '/' + h.count
        : '全队'
      const drill = r.us.drill ? ' · 合练 +' + r.us.drill : ''
      const before = h.untrained
      const lesson =
        before && r.plan.outcome === 'win'
          ? before.outcome !== 'win'
            ? '助胜'
            : before.injury && !r.plan.injury
              ? '免伤'
              : ''
          : ''
      const result = { win: '胜', loss: '败', escape: '脱离' }[r.plan.outcome]
      const terrain = terrainNames[terrainAt(r.pos)]
      return btn(
        `第 ${r.tick} 刻 · ${terrain} ${response}${drill}${lesson} · ${result} ›`,
        'detail',
        r.tick,
        'wide joint-history',
      )
    })
    .join('')
}
export function automationView(w, btn, pick) {
  const a = actor(w, 'us')
  if (!a) return ''
  const { current, previous } = w.automation ?? {}
  const decisive = lastDecisive(w)
  const pair = lastPair(w)
  const cover = current?.convoyCommits && lastConvoy(w)
  const active = current ?? (Object.hasOwn(labels, a.mode) ? { mode: a.mode } : null)
  const [now, regular] = active ? status(w, a) : []
  const next =
    pick?.coordination?.auto && !pick?.to
      ? '自动协同 · ' + pick.coordination.label
      : pick?.change
        ? '仅此战改用' + pick.change.label
        : pick?.to
          ? (pick.manual ? '奉令' : '自动') + '侧撤至' + place(pick.to) + '，随后续巡'
          : pick
            ? '按原令迎战 → ' + place(pick.direct)
            : regular
  const head = active
    ? `<div><strong>${labels[active.mode][0]}</strong> · ${now}</div>
       <div class="muted">下一步 · ${next}</div>
       ${current ? `<div>本轮 ${current.end - current.start} 刻 · ${result(current)}</div><div>${summary(current)}</div>` : '下一刻开始记录'}`
    : '<div class="muted">未执行持续任务 · 在指挥中选择谋生、跑商、护商或巡路</div>'
  if (!current && !previous) return head
  return (
    head +
    stepHistory(w, btn) +
    (btn && current && pair?.tick > current.start
      ? btn(
          '第 ' +
            pair.tick +
            ' 刻 · ' +
            (pair.coordination.auto ? '自动' : '单次') +
            '协同 · 两人配合转胜 ›',
          'detail',
          pair.tick,
          'wide pair-history',
        )
      : '') +
    (btn && current && decisive?.tick > current.start
      ? btn(
          '第 ' + decisive.tick + ' 刻 · ' + roles[decisive.decisive.role].name + '首次扭转战局 ›',
          'detail',
          decisive.tick,
          'wide decisive-history',
        )
      : '') +
    (btn ? rebuildStatus(w, a, btn) : '') +
    (current?.defeats >= 2 && !a.rebuild
      ? '<div class="bad">自上次获胜或开工以来已败 ' +
        current.defeats +
        ' 场。可在指挥里调整休养或补员。</div>'
      : '') +
    (btn && cover && cover.tick > current.start
      ? btn(
          '第 ' +
            cover.tick +
            ' 刻 · ' +
            cover.convoy.name +
            '改令 · ' +
            (cover.convoy.saved ? '免战' : cover.convoy.lost ? '失货' : '未计救车') +
            ' ›',
          'detail',
          cover.tick,
          'wide convoy-history',
        )
      : '') +
    highlights(w, current, btn) +
    (current?.streak >= 3 && current.mode === 'patrol'
      ? `<div class="bad">已连续脱离 ${current.streak} 次，主阵没有实战。可在战阵比较强攻的伤势，或合练提升战力。</div>`
      : '') +
    `<details data-automation><summary style="cursor:pointer" class="muted">本轮总账与近七日明细${current?.mode === 'escort' ? ' · 护商收支与最近三次失守' : current?.mode === 'patrol' ? ' · 巡路收支' : ''}${previous ? ' · 上轮' + labels[previous.mode][0] + '已结束' : ''}</summary>
    ${current ? history(current) : ''}
    ${previous ? `<h3>上一轮 · ${labels[previous.mode][0]} · ${result(previous)}</h3>${summary(previous)}${stepHistory(w, btn, previous)}${history(previous)}` : ''}
    <div class="muted">按任务期间实际收支记账，含夜薪，仓款转入和退押金不计收入。未满一日只列已过时段。</div>
    </details>`
  )
}
