import { nextRankPair } from './coordination-growth.js'
import { coordinationStatus, assigned, coordinationOptions } from './coordination-view.js'
import { patrolPreview } from './world.js'
import { stepPanel } from './sidestep-view.js'
import { mastery } from './mastery.js'
import { responses, jointPlan } from './joint.js'
import { openingLabel, formationPanel } from './formation-view.js'
import { plunderPlan } from './plunder.js'
import { cargoList } from './spoils.js'
import { roles, stats, previewBattle } from './company.js'
import { points, isWild, route } from './map.js'
import { forecastPoint } from './routing.js'
import { terrainAt, terrainNames } from './terrain.js'
import { policies, waitLimit, lookout, planLeg, hasRouteChoice } from './march.js'
import { closePass } from './wild.js'
import { combatSkills } from './combat-skill.js'
const stances = { guard: '防守', attack: '强攻', avoid: '避战', adaptive: '应变', press: '求胜' }
const advice = {
  fast: '照最短路走。敌人也会移动，红圈是下一刻可能被拦的路点。',
  detour: '多走不超过两步就绕开红圈，否则直行。选定绕路后不折返。',
  cautious: '先试绕路。前两格有险时在镇内等，最多两刻，仍有险就直行。',
}

function forecast(a, b, pos = null) {
  const terrain = terrainAt(pos)
  const prefix = terrain ? terrainNames[terrain] + ' · ' : a.kit ? '未定地形，按原姿态 · ' : ''
  return prefix + prediction(a, b, pos)
}
function prediction(a, b, pos) {
  const { outcome, strength, enemy, stance, injury, loot, tactic, skill, opening } = previewBattle(
    a,
    b,
    a.stance,
    pos,
  )
  const intro = openingLabel(opening)
  if (tactic === 'screen') return intro + '掩护撤离 · 用 1 次 · 多用一刻'
  if (tactic === 'line')
    return (
      intro +
      `列阵 ${strength} 对 ${enemy} · ${opening?.injury ? '主阵守胜' : '无伤胜'} · 用 1 次 · 不追缴`
    )
  if (outcome === 'unavailable') return '暂时无法迎战'
  if (outcome === 'escape') return intro + '避战可脱离 · 多用一刻'
  const coin = loot ? ` · ${loot > 0 ? '+' : ''}${loot} G` : ''
  const hurt = injury
    ? ` · ${opening?.injury ? '另有' : ''}一人伤休 ${injury} 日`
    : opening?.injury
      ? ' · 主阵无伤'
      : ' · 无伤'
  const win = outcome === 'win'
  const items = win ? plunderPlan(b, a, a.capacity) : plunderPlan(a, b)
  const haul = items.length ? (win ? ' · 可夺回' : ' · 被劫') + cargoList(items) : ''
  return (
    intro +
    `${skill ? combatSkills[skill] : stances[stance]} ${strength} 对 ${enemy} · ${outcome === 'win' ? '胜' : '败'}${hurt}${coin}${haul}`
  )
}

function drillOffer(w, a, j) {
  const option = mastery(w, a).options.find((o) => o.id === 'drill')
  if (option.rank === option.max) return
  const upgraded = {
    ...a,
    cash: a.cash - option.price,
    mastery: { ...a.mastery, drill: option.rank + 1 },
  }
  const next = jointPlan(upgraded, j.lead, j.ally, j.step?.field ?? j.to, w.counter)
  const improving = ({ outcome, injury, opening }) => outcome === 'win' && !injury && !opening?.injury
  if (!improving(next.plan) || improving(j.plan)) return
  const response = next.chosen ? roles[next.chosen.role].name + '截援' : '全队'
  return { ...option, response, plan: next.plan }
}
function drillInfo(j, btn) {
  const d = j.drill
  if (!d) return ''
  const name = { win: '有伤胜', loss: '败', escape: '脱离' }[j.plan.outcome]
  return `<div class="drill-offer"><strong>合练升一级 · ${d.response}</strong><br>
 ${stances[j.plan.stance]} ${name} ${j.plan.strength}∶${j.plan.enemy} → ${stances[d.plan.stance]} 无伤胜 ${d.plan.strength}∶${d.plan.enemy}
 ${btn(`合练 · ${d.need} 点与 ${d.price} G${d.reason ? ' · ' + d.reason : ''}`, 'mastery', 'drill', 'wide gold', !!d.reason)}
 <small>按当前方案试算，购买后保留命令。</small></div>`
}
function travelView(w, a, preview) {
  const sight = lookout(w, a)
  if (sight.joint) {
    const j = sight.joint
    if (a.mode === 'patrol') {
      j.step = patrolPreview(w)
      if (j.step) {
        const orders = { ...a, ...j.step.change?.change }
        // A crossing can move the encounter onto a different terrain.
        delete j.coordination
        Object.assign(j, jointPlan(orders, j.lead, j.ally, j.step.field, w.counter))
      }
    }
    if (j.plan.outcome === 'loss')
      j.pairGrowth = nextRankPair(a, j.lead, j.ally, j.step?.field ?? j.to, w.counter)
    if (j.step) j.step.coordination = j.coordination ?? j.step.change?.coordination
    j.drill = drillOffer(w, { ...a, ...j.step?.change?.change }, j)
  }
  const to = preview ?? sight.joint?.step?.to ?? sight.joint?.step?.direct ?? a.goal ?? a.freight?.to
  const manual = !!preview
  const active = manual || hasRouteChoice(a)
  if (!to || a.pos === to) return { ...sight }
  const leg = planLeg(a, to, sight.hazards, active ? (a.routing ?? 'fast') : 'fast')
  return { ...sight, to, leg, manual, active }
}

// Only project a visible pursuer, using our previous position at each step.
function warning(a, b, path, btn, manual) {
  const offroad = isWild(a.pos) || isWild(b.pos) || path.some(isWild)
  let pos = forecastPoint(a, b, path),
    step = path.indexOf(pos) + 1
  if (offroad && path.length) {
    pos = null
    let us = a.pos,
      enemy = b.pos
    for (const [i, to] of path.slice(0, 3).entries()) {
      const next = route(enemy, us)[0] ?? enemy
      if (to === next || closePass(points[us], points[to], points[enemy], points[next])) {
        pos = isWild(to) ? to : us
        step = i + 1
        break
      }
      us = to
      enemy = next
    }
  }
  if (path.length && !pos) return ''
  return `<div class="warning"><span>${path.length ? (offroad ? '若被追击 · ' : '沿线 · ') + '第 ' + Math.max(1, step) + ' 步可能遇敌' : '附近敌情'} · ${b.name}</span>${btn('查看敌旗', 'entity', b.id)}<span>接战预估 · ${forecast(a, b, pos)}</span></div>${manual && pos ? formationPanel(a, btn, b, pos) : ''}`
}
export function formationComparison(j) {
  const comparison = compareOrders(j)
  return j.step?.to ? '若留在原路 · ' + comparison.replace('▶ ', '') : comparison
}
function compareOrders(j) {
  const result = (plan) =>
    `${plan.strength}∶${plan.enemy} ${{ win: '胜', loss: '败', escape: '脱离' }[plan.outcome]}${plan.injury || plan.opening?.injury ? ' · 有伤' : ''}`
  if (!j.options)
    return `${j.cut ? '' : '▶ '}全队 ${result(j.hold)}　${j.cut ? '▶ ' : ''}截援 ${j.split ? result(j.split) : '无可派斥候'}`
  const c = j.coordination ?? j.step?.change?.coordination
  if (c?.both) {
    return [
      '原阵 ' + result(c.prior),
      '只换阵 ' + result(c.onlyFormation),
      '只截援 ' + result(c.onlyCut),
      '▶ 合用 ' + result(j.plan),
    ]
      .map((x) => '<span class="joint-pick">' + x + '</span>')
      .join('　')
  }
  const role = j.chosen?.role ?? j.role
  return [
    `${!role ? '▶ ' : ''}全队 ${result(j.hold)}`,
    ...j.options.map(
      (o) =>
        `${role === o.role ? '▶ ' : ''}${roles[o.role].name}拦${o.test.blocked}人 ${result(o.plan)}`,
    ),
  ]
    .map((x) => `<span class="joint-pick">${x}</span>`)
    .join('　')
}
function responsePanel(a, btn, joint) {
  const order = a.response ?? 'hold'
  const switches = Object.entries(responses)
    .map(([k, v]) => btn(v, 'response', k, k === order ? 'active' : ''))
    .join('')
  const instructions =
    '四人可战时留意敌军合击。窄道卫士封路，平野林泽斥候牵制。派出者离开主阵，无实战经验。择机只为无伤胜分兵。同伤转胜还允许在全队会败、伤员人数与各自伤期不增加时分兵取胜。指定兵种即使拦不住也会出动。'
  let text = ''
  if (joint) {
    const { lead, ally, to, combined, chosen, options } = joint
    const field = joint.step?.field ?? to
    const column = combined.units
      .slice(combined.supportStart)
      .map((u) => u.name)
      .join('、')
    const selected = chosen
      ? `派第 ${chosen.index + 1} 位${roles[chosen.role].name}`
      : order === 'safe'
        ? safeReason(joint)
        : order === 'coordinate'
          ? (joint.coordination?.label ?? '未触发协同，保留全队')
          : order === 'turn'
            ? '没有更合算的胜法，保留全队'
            : order === 'hold'
              ? '保留全队'
              : '无人可派，保留全队'
    text = `<div class="cut-orders"><strong>敌军集结点 · ${points[to].name}</strong>
    <p>${lead.name}主攻。${ally.name}派${column}增援。${combined.guided ? '敌军记得曾在这种地形受阻，改由老斥候带路。' : ''}须两队都接触才合击。迎面交错优先记本团所在的野外路点，战场地形变化会影响拦截。预估不含赏金。</p>
    <div class="${chosen ? '' : 'picked'}"><b>${(joint.coordination ?? joint.step?.change?.coordination)?.changed ? '只换阵，不截援' : '全队'}</b> · ${forecast(assigned(a, joint), combined, field)}</div>
    ${options.map((o) => `<div class="${o === chosen ? 'picked' : ''}"><b>第 ${o.index + 1} 位${roles[o.role].name} · 拦下 ${o.test.blocked}/${combined.supportIndices.length}</b><br>${forecast(o.front, o.enemy, field)}<br><small>分兵后斥候数 · 我 ${stats(o.front).scouts} / 敌 ${stats(o.enemy).scouts}</small><details><summary>截援 ${o.test.score} · 全拦需 ${o.test.opposition}</summary>${o.test.reason}</details></div>`).join('')}
    ${coordinationStatus(a, joint, btn)}
    <strong>当前 · ${selected}</strong>${drillInfo(joint, btn)}</div>`
  }
  return `<h3>应对合击 · ${responses[order]}</h3>${stepPanel(a, joint, btn)}${text}<div class="chips cut-switches">${switches}</div>${coordinationOptions(a)}<p>${instructions}</p>`
}
function safeReason(j) {
  if (j.hold.outcome === 'win' && !j.hold.injury && !j.hold.opening?.injury) return '全队已能无伤胜'
  return '分兵也不能无伤胜，保留全队'
}
function roadPanel(a, view, btn) {
  const { to, leg, enemies, active, manual } = view
  const policy = a.routing ?? 'fast'
  const range = Math.min(3, 1 + stats(a).scouts)
  let title = '行军方针',
    info = advice[policy]
  if (leg) {
    const eta = leg.direct.length + leg.extra
    title = (manual ? '预览 · ' : '') + points[to].name
    let action = leg.forced
      ? '等候已满，沿短路出发'
      : leg.action === 'wait'
        ? `先等一刻，已等 ${leg.held}/${waitLimit} 刻`
        : leg.action === 'detour'
          ? `${leg.locked ? '继续绕行' : '绕行'}，另需 ${leg.extra} 步`
          : leg.threats.length
            ? '直行，沿途有险'
            : '直行'
    if (!active) action = '随目标行进'
    info = `${action} · ${leg.action === 'wait' ? '至少 ' : ''}${eta} 刻到达。${active ? advice[policy] : '护商、追踪和巡路不主动绕开目标。'}`
  }
  const path = leg?.path.length ? leg.path : (leg?.direct ?? [])
  if (isWild(a.pos) || path.some(isWild))
    info = '野路直行约 ' + path.length + ' 刻。敌人也会移动，按可见敌人追来估算前三步，改道需另选空地。'
  const terrain = [...new Set(path.map(terrainAt).filter(Boolean))].map((k) => terrainNames[k])
  return `<div class="sub"><h2>${title}</h2><span class="muted">预警 ${range} 格</span></div>
      <div class="road-actions"><div class="chips">${Object.entries(policies)
        .map(([k, v]) => btn(v, 'routing', k, policy === k ? 'active' : ''))
        .join('')}</div>
      ${btn((a.lossOnly && policy !== 'fast' ? '☑' : '☐') + ' 只避受伤风险', 'lossOnly', '', a.lossOnly && policy !== 'fast' ? 'active' : '', policy === 'fast')}</div>
      <p>${terrain.length ? terrain.join('、') + ' · ' : ''}${info}</p>
      ${view.joint ? responsePanel(a, btn, view.joint) + '<h3>若分开接战</h3>' : ''}
      ${enemies.map((b) => warning(a, b, path, btn, manual)).join('')}
      ${a.lossOnly && policy !== 'fast' ? '<p>预计能无伤取胜或成功避战的敌队不触发绕路和等待。</p>' : ''}`
}
export { responsePanel, forecast, travelView, roadPanel, stances }
