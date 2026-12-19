import { coordinationReview } from './coordination-view.js'
import { rematchView, distinctive } from './rebuild-view.js'
import { convoyReview, wagon } from './convoy-view.js'
import { reportAt } from './combat-log.js'
import { roles } from './company.js'
import { responses } from './joint.js'
import { formationPanel, openingDetail, openingLabel } from './formation-view.js'
import { vanguardScene } from './vanguard-scene.js'
import { formationComparison, stances, forecast, responsePanel, travelView } from './road-view.js'
import { combatSkills, skillPanel } from './combat-skill.js'
import { points } from './map.js'
import { terrainAt, terrainNames } from './terrain.js'
import { goods } from './market.js'
const outcome = (r) => ({ win: '取胜', loss: '失利', escape: '脱离' })[r.plan.outcome]
const action = (r) =>
  r.plan.skill
    ? combatSkills[r.plan.skill]
    : r.plan.tactic
      ? r.plan.tactic === 'line'
        ? '列阵'
        : '掩护'
      : stances[r.plan.stance]
const signed = (n) => (n > 0 ? '+' + n : String(n))
function head(r) {
  const t = r.plan.outcome === 'escape' ? '' : `　${r.plan.strength} : ${r.plan.enemy}`
  return `<b class="${r.plan.outcome === 'loss' ? 'bad' : 'good'}">${action(r)}${outcome(r)}${t}</b> · ${r.them.name}${r.support ? (r.support.cut ? (r.support.role ? ' · ' + roles[r.support.role].name + '拦' + r.support.blocked + '/' + r.support.count : ' · 截援') : ' · 合击') : ''}`
}
function figure(u) {
  const helm =
    u.role === 'scout'
      ? '<path fill="#41534a" d="M-10 -28Q-12 -40 -3 -43Q9 -41 9 -30L2 -35Z"/>'
      : '<path fill="#a1b2ae" d="M-10 -31Q-11 -43 0 -42Q10 -42 10 -31L3 -30V-25H0V-31Z"/>'
  const tool = {
    guard:
      '<path d="M14 -1V-45L17 -38H11L14 -45" fill="#f6e5b0" stroke="#3e2d1d" stroke-width="2"/><path fill="currentColor" stroke="#ffe1a2" stroke-width="2" d="M-7 -23H10V-12L2 -5L-7 -11Z"/><path d="M1 -22V-8M-5 -16H8" stroke="#fff0c9" stroke-width="2"/>',
    scout:
      '<path stroke="#ebc681" stroke-width="2.6" fill="none" d="M8 -34Q26 -20 8 -5"/><path d="M8 -34V-5M2 -20H22" stroke="#fbeed3"/>',
    leader:
      '<path fill="currentColor" d="M-4 -22L-22 -8L-10 -4L3 -14Z"/><path fill="#ffdc85" d="M-9 -37L-10 -47L-4 -42L0 -49L4 -42L10 -47L9 -37Z"/><path fill="#ecf4ee" d="M6 -17L20 -39V-32L9 -15Z"/><path d="M3 -21L13 -15" stroke="#edba64" stroke-width="3"/>',
    porter:
      '<rect x="-17" y="-27" width="12" height="19" fill="#a6773c" rx="3"/><path d="M-16 -19H-6" stroke="#eed89e" stroke-width="3"/>',
  }[u.role]
  return `<g class="fighter ${u.hurt ? 'hurt' : ''}"><path d="M-4 -13L-8 0M4 -14L8 0" stroke="#242629" stroke-width="7"/><path d="M-8 -24H8L10 -9H-10Z" fill="currentColor" stroke="#342c28" stroke-width="2"/><circle cy="-31" r="9" fill="#e8b879"/><circle cx="5" cy="-30" r="1.5"/>${helm}${tool}</g>`
}
function injuryLabel(u, red) {
  if (!u.hurt) return ''
  return `<g class="hurt-label" transform="translate(-15 -54) scale(${red ? -1 : 1} 1)"><path fill="#802c20" d="M-25 -11H25V9H4L0 16L-4 9H-25Z"/><text fill="#fff4d5" text-anchor="middle" y="4" font-size="11.5" font-weight="bold">${red ? '敌' : '我'}${u.name}伤</text></g>`
}
function line(side, red, retreat) {
  const units = side.ranks.filter((u) => u.field).sort((a, b) => Number(!!b.hurt) - Number(!!a.hurt))
  const step = Math.min(42, 125 / Math.max(1, units.length - 1))
  return `<g transform="translate(${red ? 347 : 13} 0) scale(${red ? -1 : 1} 1)" color="${red ? '#ad4631' : '#347571'}"><g class="charge ${red ? 'right' : 'left'} ${retreat ? 'fall' : ''}">${units
    .map(
      (u, i) =>
        `<g ${u.support ? 'color="#ce7828"' : ''} transform="translate(${145 - i * step} ${73 + (i % 2) * 6}) scale(${units.length > 5 ? 0.69 : 0.9})">${u.decisive ? '<ellipse rx="18" ry="5" fill="#ffc559" stroke="#6a4e23"/>' : ''}${figure(u)}${injuryLabel(u, red)}</g>`,
    )
    .reverse()
    .join('')}</g></g>`
}
function supportReview(r) {
  const h = r.support
  if (!h) return ''
  if (h.options) {
    const chosen = h.options.find((o) => o.role === h.role)
    return `<div class="cut-orders"><strong>交锋时预估 · ${responses[h.order]}</strong><p>${formationComparison({ ...h, coordination: r.coordination, plan: r.plan })}</p>
  ${h.assembly && h.assembly !== r.pos ? `<p>敌军集结在${points[h.assembly].name}，交错后本团抵达${points[r.pos].name}。</p>` : ''}
  ${h.untrained ? `<p>保持出阵人选，若无合练 · ${action({ plan: h.untrained }) ?? ''} ${h.untrained.strength}∶${h.untrained.enemy} ${{ win: '胜', loss: '败', escape: '脱离' }[h.untrained.outcome]}${h.untrained.injury || h.untrained.opening.injury ? ' · 有伤' : ''}<br>实战 · ${action(r)} ${r.plan.strength}∶${r.plan.enemy} ${outcome(r)}${r.plan.injury || r.opening?.injury ? ' · 有伤' : ' · 无伤'}</p>` : ''}
  ${chosen ? `<p>${chosen.test.reason}</p>` : ''}
  ${h.options
    .filter((o) => o !== chosen)
    .map(
      (o) =>
        `<details><summary>若派第 ${o.index + 1} 位${roles[o.role].name} · 拦下 ${o.test.blocked}/${h.count}</summary>${o.test.reason}</details>`,
    )
    .join('')}</div>`
  }
  if (h.alternative === undefined) return ''
  return `<p>交锋时预估 · ${responses[h.order]}<br>${formationComparison({ hold: h.cut ? h.alternative : r.plan, split: h.cut ? r.plan : h.alternative, cut: h.cut })}</p>`
}
// Separate approach lanes show the intercepted rear and the actual fighters
// joining the main body. A replay only needs the saved column and result.
function approach(h) {
  const through = h.count - h.blocked
  const label = h.cut
    ? `我${h.index + 1}${roles[h.role].name} · 拦下 ${h.blocked}/${h.count}`
    : '全队迎战 · 未分兵'
  const lanes = h.column
    .map((role, i) => {
      const passed = i < through
      const y = h.count === 1 ? 32 : 17 + 30 * i
      const color = passed ? '#ffcf75' : '#86ead7'
      const end = passed ? 152 : 198
      const path = passed ? 'M229 0H137l6 -5M137 0l6 5' : 'M229 0H184m0 -10v20'
      return `<g transform="translate(0 ${y})" data-reinforcement="${i + 1}">
      <path d="${path}" stroke="${color}" fill="none" stroke-width="2"/>
      <g transform="translate(${end} 12)"><g class="vg-${passed ? 'through' : 'stop'}">
        <g transform="scale(-.53 .53)" color="#ce7828">${figure({ role })}</g>
      </g></g>
      <text x="250" y="5" font-size="14" fill="${color}">援${i + 1}${roles[role]?.name ?? '援兵'} · ${passed ? '通过' : '受阻'}</text></g>`
    })
    .join('')
  // Keep the detached soldier outside the lane of a passing reinforcement.
  const intercept = h.cut
    ? `<g transform="translate(${h.blocked ? 166 : 226} ${h.blocked ? (through ? 60 : 45) : 60})">
      <g class="vg-interceptor${h.blocked ? '' : ' vg-miss'}">
      <g transform="scale(.56)" color="#167d79">${figure({ role: h.role })}</g></g></g>`
    : ''
  return `<svg class="support-scene" role="img" aria-label="${h.name} · ${label} · ${through} 人通过" viewBox="0 0 360 64">
    <rect width="360" height="64" fill="#263634"/>
    <text x="8" y="24" font-size="13" fill="#ffce84">${h.name} · ${h.guided ? '老兵带路' : '援兵接近'}</text>
    <text x="8" y="47" font-size="14" fill="#fff7db" font-weight="bold">${label}</text>
    ${lanes}${intercept}</svg>`
}
function supportScene(r) {
  const h = r.support
  if (!h) return ''
  const label = h.cut
    ? `斥候截援 · ${h.name} ${h.count} 人未入阵`
    : `${h.name} ${h.count} 人增援 · ${h.alone} → ${r.plan.enemy}`
  const tip = h.cut
    ? '<path d="M26 15H60M54 9L60 15 54 21" stroke="#a2fff3" stroke-width="3" fill="none"/><path stroke="#fcf2cb" d="M62 4V26" stroke-width="3"/>'
    : '<path d="M60 15H25M33 8L25 15 33 22" fill="none" stroke="#ffe098" stroke-width="3"/>'
  const soldiers = Array.from(
    { length: h.count },
    (_, i) =>
      `<path transform="translate(${74 + 15 * i},8)" d="M-6 0H6V9L0 15 -6 9Z" fill="#efa248" stroke="#ffdf96"/>`,
  ).join('')
  return `<svg class="support-scene" aria-label="${label}" viewBox="0 0 360 30"><rect width="360" height="30" fill="#37382e"/>${tip}<g class="reserves">${soldiers}</g><text fill="#fff5ce" x="110" y="20" font-size="14" font-weight="bold">${label}</text></svg>`
}
function scene(r, animate = false) {
  if (r.support?.column)
    return `<div class="vg-joint${animate ? ' vg-run' : ''}">${approach(r.support)}${vanguardScene(r, animate)}</div>`
  return supportScene(r) + clash(r, animate)
}
function clash(r, animate = false) {
  if (r.opening?.result) return vanguardScene(r, animate)
  const escaped = r.plan.outcome === 'escape'
  const ground = terrainAt(r.pos)
  const backdrop =
    ground === 'woods'
      ? Array.from(
          { length: 13 },
          (_, i) => `<path d="M${i * 31 - 19} 61l22 -53 22 53Z" fill="#4a6755"/>`,
        ).join('')
      : ground === 'pass'
        ? '<path fill="#7f7966" d="M0 15L35 37L80 4L145 56L271 9L320 42L360 10V67H0Z"/>'
        : '<path fill="#768168" d="M0 24Q83 20 181 50Q294 15 360 37V60H0Z"/>'
  return `<svg class="battle-scene ${escaped ? 'escape' : r.plan.stance} ${r.plan.skill ?? r.plan.tactic ?? ''}" aria-label="${r.us.name}与${r.them.name}，${action(r)}${outcome(r)}" viewBox="0 0 360 90"><rect width="360" height="90" fill="#cbb98b"/><circle cx="184" cy="24" fill="#fce4a8" r="14"/>${backdrop}<path d="M0 49Q82 60 176 52T360 53V90H0Z" fill="#8f8859"/><ellipse cx="180" cy="76" rx="166" ry="7" opacity=".22"/>${line(r.us, false, r.plan.outcome !== 'win')}${line(r.them, true, r.plan.outcome === 'win')}${r.plan.tactic === 'line' ? '<path class="wall" d="M146 43v27l9 5 9-5V43Zm18 0v27l9 5 9-5V43Z" fill="#356957" stroke="#fde8ab" stroke-width="2"/>' : ''}${escaped ? '' : '<path class="spark" d="M180 20l5 22 19 -9 -14 16 12 12 -20 -6 -7 19 -3 -21 -20 7 14 -14 -8 -15 14 7Z" fill="#fff5ae"/>'}</svg>`
}
function changes(r) {
  const hurt = r.us.ranks.flatMap((u, i) =>
    u.hurt ? ['第' + (i + 1) + '位' + u.name + '伤休 ' + u.hurt + ' 日'] : [],
  )
  const goodsDelta = Object.entries(r.cargo).map(([k, n]) => goods[k] + ' ' + signed(n))
  const xp = r.us.ranks.filter((u) => u.gain).length
  return (
    [
      r.gold ? signed(r.gold) + ' G' + (r.bounty ? '（含赏 ' + r.bounty + '）' : '') : '',
      ...goodsDelta,
      ...hurt,
      r.us.power !== r.us.after ? '战力 ' + r.us.power + ' → ' + r.us.after : '',
      xp ? xp + ' 人实战 +1' : '',
    ]
      .filter(Boolean)
      .join(' · ') || '未交锋，下一刻脱离追兵'
  )
}
function banner(r, btn, animate) {
  return `<div class="sub"><div>${head(r)}</div>${btn(animate ? '跳过' : '收起', 'hideFight')}</div>${animate || r.support?.column ? scene(r, animate) : openingLabel(r.opening)}${wagon(r.convoy)}${distinctive(r)}<div>${changes(r)}</div><div class="sub">${btn('战后详情', 'detail', r.tick)}${btn('回放', 'replay', r.tick)}</div>`
}
function listArmy(side, lead) {
  let relief = 0
  return side.ranks
    .map(
      (u, i) =>
        `<div class="row"><span>${u.support ? u.support + ' · 援' + ++relief : '第' + (i + 1) + '位'}${u.name}${u.decisive ? ' · 首次扭转战局' : ''}${i === lead ? (u.main ? ' · 先锋兼主阵' : ' · 先锋') : ''}${u.field ? '' : u.cut ? ' · 截援，未进主阵' : u.wound ? ' · 伤休中' : ' · 未参战'}${u.hurt ? '<b class="bad"> · 伤休 ' + u.hurt + ' 日</b>' : ''}</span>${u.gain ? `实战 ${u.xp} → ${u.xp + u.gain}${u.promoted ? '<strong>战力 +' + u.promoted + '</strong>' : ''}` : '—'}</div>`,
    )
    .join('')
}
function regroup(w, a, r, btn) {
  const b = w.actors.find((u) => u.id === r.enemy)
  if (!b) return ''
  const ongoing = ['patrol', 'escort', 'trade', 'watch', 'contract'].includes(a.mode)
  return `<h3>再遇${b.name}预估</h3>
 ${formationPanel(a, btn, b)}
 <p>若在${points[b.pos]?.name}单独与该队接战，${forecast(a, b, b.pos)}。双方恢复或换地形会改变结果。</p>
 <div class="chips">${Object.entries(stances)
   .map(([k, v]) => btn(v, 'stance', k, k === a.stance ? 'active' : ''))
   .join('')}</div>
 ${
   ongoing
     ? `<p>${a.mode === 'patrol' ? '巡路会继续寻找敌人。' : ''}受伤时可让空载战团休养，痊愈后继续原令。</p><div class="chips">${[
         ['continue', '照常行动'],
         ['camp', '就地休整'],
         ['town', '返镇休养'],
       ]
         .map(([k, v]) => btn(v, 'care', k, (a.care ?? 'continue') === k ? 'active' : ''))
         .join('')}</div>`
     : btn('查看敌旗', 'entity', b.id, 'wide')
 }`
}
function combatPanel(w, a, btn, chosen, reduce) {
  const recent = w.battles ?? []
  const r = reportAt(w, chosen) ?? recent[0]
  const title = `<div class="sub"><h1>战阵</h1>${btn(reduce ? '开启动效' : '减少动效', 'motion')}</div>`
  const joint = travelView(w, a).joint
  const counter = responsePanel(a, btn, joint)
  const tactics = `${formationPanel(a, btn)}<h3>遇敌姿态</h3><div class="chips">${Object.entries(stances)
    .map(([k, v]) => btn(v, 'stance', k, k === a.stance ? 'active' : ''))
    .join('')}</div>${skillPanel(a, btn)}`
  if (!r)
    return (
      title +
      '<p>暂无交锋。点敌旗比较姿态和胜算，选择追击，也可以巡路自动迎敌。每位实际接战的成员积累实战经验。</p>' +
      counter +
      tactics +
      btn('选择目标', 'tab', 'actors', 'wide gold')
    )
  const extra = w.pastJoint ?? []
  const s = r.us
  const bonus = r.opening?.bonus ?? 0
  const swing = r.plan.strength - s.deployed - bonus
  const morale = s.deployed - s.base - s.experience - s.drill
  const power =
    s.base == null
      ? s.deployed + ' 前线战力'
      : '兵力 ' +
        s.base +
        (s.experience ? ' + 历练 ' + s.experience : '') +
        (s.drill ? ' + 合练 ' + s.drill : '') +
        (morale ? ' 士气 ' + signed(morale) : '')
  const unused = r.fallback ? '预选' + combatSkills[r.selected] + '未发动，' + r.fallback + '。' : ''
  const field = terrainNames[terrainAt(r.pos)] ?? '野外'
  const effect =
    r.plan.skill === 'raid'
      ? '强攻 ' + signed(swing - 1) + ' 突袭 +1'
      : r.plan.skill === 'rotate'
        ? '强攻 ' + signed(swing) + ' · 轮护减伤'
        : action(r) + ' ' + signed(swing)
  const status =
    r.plan.outcome === 'escape'
      ? '脱离，不计胜负'
      : `${power}${bonus ? ' 前哨 ' + signed(bonus) : ''}${swing ? ' ' + effect : ''} 对 ${r.plan.enemy}，${r.plan.outcome === 'win' ? '达到制胜线' : '尚差 ' + (r.plan.enemy - r.plan.strength) + ' 点'}`
  return `${title}${joint ? counter : ''}<h3>第 ${Math.floor((r.tick - 1) / 4) + 1} 日 · ${r.contact} · ${field}</h3><p>${points[r.pos]?.name ?? ''}</p>
 <div class="sub"><div>${head(r)}</div>${btn('回放', 'replay', r.tick)}</div>
 <div class="still">${scene(r)}</div>${openingDetail(r)}
 <p>${r.flank ? '一名卫士分兵封路。' : ''}${status}。${unused}</p>
 <p>${r.summary}${r.defense ?? ''}</p><strong>${changes(r)}</strong>
 ${coordinationReview(r)}
 ${distinctive(r)}${rematchView(w, a, r, btn)}
 ${convoyReview(r.convoy)}
 ${supportReview(r)}
 ${joint ? '' : counter}
 ${regroup(w, a, r, btn)}
 <h3>出阵名单 · 实战与伤势</h3>${listArmy(s, r.opening?.lead)}
 <details><summary>敌方 · ${r.them.name}</summary>${listArmy(r.them, r.opening?.rival)}</details>
 <p>累计实战与操练达到 3、10、25 时各加 1 战力。战技只认实战次数。</p>
 ${skillPanel(a, btn)}
 ${extra.length ? '<h3>保留的合击</h3>' + extra.map((f) => btn('第 ' + f.tick + ' 刻　' + head(f), 'battle', f.tick, 'wide ' + (f === r ? 'active' : ''))).join('') : ''}
 ${w.pastConvoy ? '<h3>上次护货改令</h3>' + btn('第 ' + w.pastConvoy.tick + ' 刻 · ' + w.pastConvoy.convoy.name, 'battle', w.pastConvoy.tick, 'wide ' + (r === w.pastConvoy ? 'active' : '')) : ''}
 ${w.pastDecisive ? '<h3>新成员的关键一战</h3>' + btn('第 ' + w.pastDecisive.tick + ' 刻 · ' + head(w.pastDecisive), 'battle', w.pastDecisive.tick, 'wide') : ''}
 ${w.pastPair ? btn('上次双人配合 · 第 ' + w.pastPair.tick + ' 刻', 'battle', w.pastPair.tick, 'wide') : ''}
 <h3>最近交锋 · 最多保留 12 场</h3>${recent.map((f) => btn('第 ' + f.tick + ' 刻　' + head(f), 'battle', f.tick, 'wide ' + (f === r ? 'active' : ''))).join('')}`
}
export { banner, combatPanel, head, changes }
