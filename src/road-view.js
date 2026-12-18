import { openingLabel, formationPanel } from './formation-view.js'
import { plunderPlan } from './plunder.js'
import { cargoList } from './spoils.js'
import { stats, previewBattle } from './company.js'
import { points, isWild, route } from './map.js'
import { forecastPoint } from './routing.js'
import { terrainAt, terrainNames } from './terrain.js'
import { policies, waitLimit, lookout, planLeg, hasRouteChoice } from './march.js'
import { closePass } from './wild.js'
import { combatSkills } from './combat-skill.js'
const stances = { guard: '防守', attack: '强攻', avoid: '避战', adaptive: '应变' }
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

function travelView(w, a, preview) {
  const sight = lookout(w, a)
  const to = preview ?? a.goal ?? a.freight?.to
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
  return `<div class="warning"><span>${path.length ? (offroad ? '若被追击 · ' : '沿线 · ') + '第 ' + Math.max(1, step) + ' 步可能遇敌' : '附近敌情'} · ${b.name}</span>${btn('查看敌旗','entity',b.id)}<span>接战预估 · ${forecast(a, b, pos)}</span></div>${manual && pos ? formationPanel(a, btn, b, pos) : ''}`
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
      ${enemies.map((b) => warning(a, b, path, btn, manual)).join('')}
      ${a.lossOnly && policy !== 'fast' ? '<p>预计能无伤取胜或成功避战的敌队不触发绕路和等待。</p>' : ''}`
}
export { forecast, travelView, roadPanel, stances }
