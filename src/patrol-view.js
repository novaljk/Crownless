import { stepControl } from './sidestep-view.js'
import { convoyPanel, riskText } from './convoy-view.js'
import { roadResults } from './defense.js'
import { bountyPanel } from './bounty-view.js'
import { rankBounties } from './quarry.js'
import { points, towns } from './map.js'
import { goods } from './market.js'
const policy = (a) => (a.reliefFirst ? '优先增援' : a.bountyFirst ? '优先追赏' : '常规巡路')
const label = (w, id) => w.actors.find((b) => b.id === id)?.name ?? '未知队伍'
function lastStop(w) {
  const d = w.lastDefense
  return d
    ? `<p class="good">${w.tick === d.tick ? '刚刚' : w.tick - d.tick + ' 刻前'} · ${d.text}${d.cross ? '（迎面对穿）' : ''}</p>`
    : ''
}
function patrolBrief(w, a, btn, risks) {
  const rows = rankBounties(w, a)
  const target = risks[0]
  const running = a.mode === 'patrol'
  if (!running && !target && !rows.length && w.lastDefense?.tick !== w.tick) return ''
  const heading = running ? policy(a) : '商路与赏单'
  const status = target
    ? `${label(w, target.merchant)} · ${target.eta} 刻后可能遇袭`
    : `可追赏单 ${rows.filter((r) => !r.reason).length} / ${rows.length}`
  return (
    `<div class="row"><span>${heading}<br>${status}</span>${btn('巡路方针', 'tab', 'actors')}</div>` +
    (w.lastDefense?.tick === w.tick
      ? lastStop(w)
      : running && a.reliefFirst && target
        ? `<p>${target.reason || '预计拦截于' + points[target.pos].name}</p>`
        : '')
  )
}
function recentRoads(w, btn) {
  const rows = roadResults(w)
  return rows.length
    ? `<h3>近七日商路</h3>${rows
        .map(
          (row) => `<div class="row">
 <span>${points[row.pos].name}<br><span class="${row.loss ? 'bad' : 'good'}">失守 ${row.loss} · 丢货 ${row.stolen} 件 · 护住 ${row.guard + row.player}</span></span>${btn('查看', 'loc', row.pos)}</div>`,
        )
        .join('')}`
    : ''
}
function roadDefense(w, pos) {
  const row = roadResults(w).find((r) => r.pos === pos)
  if (!row) return ''
  const { last } = row
  const detail =
    last.outcome === 'loss'
      ? `被${label(w, last.enemy)}击败，丢货 ${last.stolen} 件`
      : `遇袭，${last.outcome === 'player' ? '本团' : '巡卫'}拦下了${label(w, last.enemy)}`
  return `<p>七日内商车失守 ${row.loss} 次，丢货 ${row.stolen} 件。本团护住 ${row.player} 次，巡卫护住 ${row.guard} 次。上述事件中有 ${row.cross} 次迎面对穿。</p>
 <p>${w.tick === last.tick ? '刚刚' : w.tick - last.tick + ' 刻前'} · ${label(w, last.merchant)}${detail}。</p>`
}
function incident(w, a, r, btn) {
  const m = w.actors.find((b) => b.id === r.merchant)
  const f = m.freight
  const area = points[r.pos].name
  const motion =
    r.from === r.to
      ? '商车停在路上'
      : r.crossing
        ? towns[r.from]
          ? '需同步出城迎敌'
          : towns[r.to]
            ? '商车入镇，拦在城外'
            : '迎面对穿，守商车出发点'
        : '双方可能同到此处'
  return `<div class="card">
<div class="sub"><h2>${m.name} · ${r.eta} 刻后</h2>${btn('看路点', 'loc', r.pos)}</div>
<p>${goods[f.good]} × ${m.cargo[f.good]} → ${towns[f.to].name} · 可能遇到${label(w, r.enemy)}</p>
${riskText(w, a, r)}<h2>${area}</h2><p>${motion} · 本团${r.steps ? '距此 ' + r.steps + ' 步' : '已在此地'}<br><span class="${r.reason ? 'bad' : 'good'}">${r.reason || '预计能拦下'}</span></p>
</div>`
}
function patrolPanel(w, a, btn, risks, showPolicy = true) {
  const t = w.totals
  const normal = !a.bountyFirst && !a.reliefFirst
  const select = (label, key, active) => btn(label, key, '', active ? 'active' : '')
  const advice = a.reliefFirst
    ? '先拦可能击败载货商车的匪队。没有合适目标时照常巡路，途中不收随车费。'
    : a.bountyFirst
      ? '先截住分货中的悬赏目标，再比每刻净赏。无合适赏单就追缴、就近巡路。'
      : '先追携货匪队，再找近敌或可领赏的远敌。'
  const first = risks[0]
  const aid =
    (showPolicy ? convoyPanel(a, btn) : '') +
    `<h3>商车预警 · 未来三刻</h3>` +
    (first
      ? risks.map((r) => incident(w, a, r, btn)).join('') +
        `<p>青色菱形标出首个预警的拦截点。按运单和全队战力推测。改道、包抄分兵或本团休养都可能改变结果。</p>`
      : '<p>暂未发现可能落败的载货商车。新运单和改道会改变预警。</p>') +
    lastStop(w) +
    `<p>本团累计护车 ${t.playerStops ?? 0} 次，其中定向增援 ${t.reliefStops ?? 0} 次。巡卫护车 ${t.guardStops ?? 0} 次。<br>商队载货战败 ${t.merchantLoadedLosses ?? 0} 次 · 被劫 ${t.merchantStolen ?? 0} 件</p>` +
    recentRoads(w, btn)
  const bounties = bountyPanel(w, a, btn)
  return (
    `<h1>巡路方针</h1><div class="chips patrol">${select('常规巡路', 'patrolNormal', normal)}${select('优先追赏', 'bountyFirst', a.bountyFirst)}${select('优先增援', 'reliefFirst', a.reliefFirst)}</div>
<p>${a.mode === 'patrol' ? '巡路中' : '切换至巡路后生效'}。${advice}</p>${stepControl(a, btn)}
${a.mode === 'patrol' ? '' : btn(a.shift ? '放弃押金并巡路' : '开始巡路', 'mode', 'patrol', 'wide')}` +
    (a.reliefFirst || (first && !a.bountyFirst) ? aid + bounties : bounties + aid)
  )
}
export { patrolPanel, patrolBrief, roadDefense }
