import { careOutlook } from './care.js'
import { formations } from './formations.js'
import { stances } from './road-view.js'
import { towns, route } from './map.js'
import { roles, fightingLine } from './company.js'
import { duties, priceFor, rebuildIssue } from './rebuild.js'
const outcome = { win: '胜', escape: '脱离', loss: '败', unavailable: '无人接战' }
const labels = {
  now: '战后立即',
  rested: '伤员归队',
  press: '改求胜',
  shield: '卫士顶盾',
  skirmish: '斥候游击',
  guard: '补卫士',
  scout: '补斥候',
}
const methods = { guard: '防守', attack: '强攻', avoid: '避战' }
function readiness(w, a) {
  const real = fightingLine(a)
  const role = a.formation === 'shield' ? 'guard' : a.formation === 'skirmish' ? 'scout' : null
  const blocked = role && (real.length < 2 || !real.some((u) => u.role === role))
  const care = careOutlook(w, a)
  const note = blocked
    ? ' · ' + (real.length < 2 ? '不足两人' : '没有可战' + roles[role].name) + '，暂用齐进'
    : ''
  const state = care
    ? `${care.goal ? '下刻往' + towns[care.goal].name : '原地休养'}，预计第 ${care.night} 日夜末归队（未计新伤和治疗）`
    : !a.rebuild &&
        a.units.some((u) => u.wounded) &&
        duties.includes(a.mode) &&
        (!a.care || a.care === 'continue')
      ? '仍会带伤出勤'
      : ''
  return `<div class="actual-order"><b>现令 · ${stances[a.stance]} · ${a.formation === 'orders' ? '按地形' : formations[a.formation ?? 'line']}</b>${note}${state ? '<br>' + state : ''}</div>`
}
function distinctive(r) {
  const d = r.decisive
  if (!d) return ''
  const { strength, enemy, outcome: o } = d.without
  return `<div class="rebuild-info"><strong>第 ${d.joined} 刻入队的${roles[d.role].name}首次扭转战局</strong><br>同敌同令，缺席推演 ${strength}∶${enemy} ${outcome[o]} · 实战 ${r.plan.strength}∶${r.plan.enemy} 胜${!r.us.ranks[d.index].cut ? '<br><small>金圈标出这名' + roles[d.role].name + '</small>' : ''}</div>`
}
function verdict(row) {
  const p = row.plan
  if (p.outcome === 'unavailable') return '无人接战'
  const cost = [p.opening?.injury, p.injury].filter(Boolean)
  const style = p.tactic === 'screen' ? '掩护' : p.tactic === 'line' ? '列阵' : (methods[p.stance] ?? '')
  return `${style} ${p.strength}∶${p.enemy} ${outcome[p.outcome]} · ${cost.length ? '伤 ' + cost.join('、') + ' 日' : '无伤'}${p.tactic ? ' · 器械 −1' : ''}`
}
function restartOptions(a, btn) {
  const active = !a.afterLoss && a.stance === 'adaptive' && a.care === 'town' && !a.careMax
  return `<div class="sub"><b>不增员</b>${btn(active ? '已采用 · 应变返镇' : '改为应变＋返镇休养', 'recoverOrders', '', active ? 'active' : '', active)}</div>
 <p>${a.afterLoss ? '会取消待办补员。' : ''}持续改用应变，先保全队伍。空载负伤时返镇休养，关闭自动买药。会错过拦截和护费。</p>`
}
function rebuildStatus(w, a, btn) {
  if (!a.rebuild && !a.afterLoss) return ''
  const role = a.rebuild?.role ?? a.afterLoss
  const { goal, price } = priceFor(a, role)
  const stop = btn('取消补员', 'rebuild')
  if (!a.rebuild) return `<div class="sub">下次战败后补一名${roles[role].name} · 仅一次${stop}</div>`
  const { started } = a.rebuild
  const target =
    a.jobTown ??
    (towns[a.pos]
      ? a.pos
      : Object.keys(towns).sort((x, y) => route(a.pos, x).length - route(a.pos, y).length)[0])
  const steps = route(a.pos, target).length
  const missing = Math.max(0, goal - a.cash)
  const remaining = missing
    ? `还差 ${missing} G · 完整理货日通常净攒 ${5 - a.units.length} G`
    : `已够招募费 ${price} G 和六日军饷`
  return `<div class="rebuild-info"><div class="sub"><strong>补${roles[role].name} · 已用 ${w.tick - started} 刻</strong>${stop}</div>
 <div>${towns[target].name}${steps ? ' · 距镇 ' + steps + ' 步' : ' · 已在镇中'}　${a.cash} / ${goal} G</div>
 <div class="meter"><i style="width:${Math.min(100, Math.floor((a.cash * 100) / goal))}%"></i></div>
 ${remaining}。${a.mode === 'escort' ? '商车独行，暂停随车费。' : '暂停出勤。'}招到后自动恢复。</div>`
}
function rebuildPanel(w, a, btn, adjust = true) {
  if (!duties.includes(a.mode)) return ''
  const reason = rebuildIssue(a, 'guard')
  const n = a.units.length
  const rows = ['guard', 'scout']
    .map((role) => {
      const { goal, price } = priceFor(a, role)
      return `<div class="hire-row"><b>${roles[role].name} ${price} G<br><small>门槛 ${goal} G</small></b>
 ${btn('现在筹备', 'rebuild', role)}${btn('下次败后', 'rebuildLater', role, a.afterLoss === role ? 'active' : '')}</div>`
    })
    .join('')
  return `<div class="card rebuild-panel"><h3>一次补员 · 保留原任务</h3>
 ${rebuildStatus(w, a, btn)}
 ${
   a.rebuild
     ? '<p>返程会遇敌，七日未攒下更多钱则取消。提前取消保留已赚的理货钱。</p>'
     : reason
       ? `<p>${reason}。</p>`
       : `<p>现有 ${a.cash} G。资金门槛含招募费和六日新军饷。返镇后招人占一刻，缺钱时每天理货领 5 G。日薪 ${n} → ${n + 1} G。</p>
 ${rows}
 <p>下次战败后只补一人。届时有货或另有事务会取消。改派会撤销补员。${n === 4 ? '五人理货只够付薪，注意后备。' : '扩到四人可能引来匪队合击。'}</p>`
 }
 ${adjust && !a.rebuild ? restartOptions(a, btn) : ''}</div>`
}
function lossBrief(w, a, btn) {
  const f = w.battles?.[0]
  if (a.rebuild || a.afterLoss) return rebuildStatus(w, a, btn)
  if (!f?.rematch || w.tick - f.tick > 6) return ''
  const r = f.rematch
  const choices = ['rested', 'shield', 'skirmish', 'press', 'guard', 'scout']
  const win =
    choices.find(
      (k) => r[k]?.plan.outcome === 'win' && !r[k].plan.injury && !r[k].plan.opening?.injury,
    ) ?? choices.find((k) => r[k]?.plan.outcome === 'win')
  const hint = win ? `${labels[win]} · ${verdict(r[win])}` : '单改一项仍难取胜，查看差距'
  return `<div class="loss-brief"><div><b>第 ${f.tick} 刻败后推演</b> · 同敌同地，假设全员归队</div><div class="sub"><span>${hint}</span>${btn('对比打法', 'detail', f.tick, 'gold')}</div>${readiness(w, a)}</div>`
}
function rematchView(w, a, f, btn) {
  const r = f.rematch
  if (!r) return ''
  const max = Math.max(1, ...Object.values(r).flatMap((x) => (x ? [x.plan.strength, x.plan.enemy] : [])))
  const rows = Object.keys(labels)
    .filter((k) => r[k])
    .map((k) => {
      const row = r[k],
        p = row.plan
      const cut = row.cut ? `${roles[row.cut].name}截援 ${row.blocked} 人 · ` : ''
      const color = p.outcome === 'win' ? 'good' : p.outcome === 'loss' ? 'bad' : 'muted'
      return `<div class="compare-row"><div>${labels[k]}<small>${row.ready}人 / 力${row.power}</small></div><div><span class="${color}">${cut}${verdict(row)}</span>
  <div class="match-bar" aria-hidden="true"><i style="width:${(p.strength * 100) / max}%"></i><em style="left:${Math.min(99, (p.enemy * 100) / max)}%"></em></div>${p.opening && ['shield', 'skirmish'].includes(k) ? '<small>' + (p.opening.disabled ?? '先锋 ' + p.opening.left + '∶' + p.opening.right + ' · ' + (p.opening.injury ? '伤退' : p.opening.bonus ? '主阵 ' + (p.opening.bonus > 0 ? '+1' : '−1') : '相持')) + '</small>' : ''}</div></div>`
    })
    .join('')
  const control = `<div class="chips">${['shield', 'skirmish', 'press'].map((k) => btn((k === 'press' ? '' : '改用') + labels[k], k === 'press' ? 'stance' : 'formation', k, (k === 'press' ? a.stance : a.formation) === k ? 'active' : '')).join('')}</div>`
  const current = reportIsLatest(w, f)
  return `<div class="card rematch"><h3>第 ${f.tick} 刻 · 败后推演</h3>
 <p>固定当时的敌军与地形。我方计入本战历练，保留战后士气和物资。青条是我方出招后的战力，金线是对手。</p>
 ${rows}
 <p>首行仅算带伤战力，忽略休战。其余各行假设伤员归队，分别只改一项。补员行按当时的新兵操练估算。敌方也会成长。</p>
 ${current ? '<h3>调整今后指令</h3><p>每个按钮只改对应的姿态或阵形，持续生效。上方推演保留战后原样。</p>' + control + readiness(w, a) + rebuildPanel(w, a, btn) : '<p>历史推演，当前队伍和敌人可能已变。</p>'}</div>`
}
function reportIsLatest(w, f) {
  return w.battles?.[0]?.tick === f.tick
}
export { distinctive, rebuildStatus, rebuildPanel, lossBrief, rematchView }
