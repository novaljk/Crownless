import { tacticBonus } from './company.js'
import { kitQuote, caps, uses, tactics } from './kit.js'
import { terrainNames, terrainAt } from './terrain.js'
function current(a) {
  const k = a.tactic ?? 'none'
  if (k === 'none') return '不消耗器械'
  if (a.stance === 'attack' || (k === 'line' && a.stance === 'avoid')) return '当前姿态不使用此战术'
  if (tacticBonus(a, k, 'pass') === null)
    return '需两人就绪，包括一名' + (k === 'line' ? '卫士' : '斥候')
  const effect =
    k === 'line'
      ? '能免伤取胜时列阵，保留悬赏，放弃夺金和追缴'
      : '能免伤时撤离，多用一刻，会丢下雇主并失守'
  if (a.kit) return effect
  return effect + (a.kitMax ? '。待自动整备，暂按原姿态接敌' : '。尚无器械，需先整备')
}
function tacticPanel(w, a, btn, detail = false) {
  const title = `<div class="sub"><h3>器械 · 余 ${a.kit ?? 0} 次</h3>${detail ? '' : btn('整备与限价', 'tab', 'team')}</div>`
  const chips = `<div class="chips">${Object.entries(tactics)
    .map(([k, v]) => btn(v, 'tactic', k, (a.tactic ?? 'none') === k ? 'active' : ''))
    .join('')}</div><p>${current(a)}。</p>`
  if (!detail) return title + chips
  const { price, reason } = kitQuote(w, a)
  const auto = kitQuote(w, a, true)
  const t = w.totals
  return `<div class="card">${title}${chips}
  <table><tr><th>地形</th><th>卫士列阵</th><th>斥候掩护</th></tr>${Object.keys(terrainNames)
    .map(
      (k) =>
        `<tr><td>${terrainNames[k]}</td><td>${bonusText(a, 'line', k)}</td><td>${bonusText(a, 'screen', k)}</td></tr>`,
    )
    .join('')}</table>
  <p>列阵限防守、应变或求胜，掩护限非强攻。两人就绪且对应兵种在场，参战满 10 次的卫士或斥候让对应效果再加 1，已计入上表。仅在能免去受伤时用 1 次。</p>
  ${btn(reason || `花 ${price} G 购工具整备 · ${uses} 次`, 'equip', a.pos, 'wide gold', !!reason)}
  <p>手动整备花一刻，结束当前安排。只用新买的工具，保留随身货物。</p>
  <h3>自动补给 · 工具限价</h3>
  <div class="chips">${caps.map((n) => btn(n ? `≤${n} G` : '关闭', 'kitMax', n, (a.kitMax ?? 0) === n ? 'active' : '')).join('')}</div>
  <p>${a.kitMax ? '此刻' + (auto.reason ? '跳过 · ' + auto.reason : `可补给 · ${price} G`) + '。' : ''}跑商、巡路、守路和护送途中，空载进城且器械用尽才补，留足六日薪，花一刻后继续原任务。护送时商队不会等候。</p>
  <p>已制 ${t.kits ?? 0} 套 · 花费 ${t.kitSpent ?? 0} G<br>列阵 ${t.lines ?? 0} 次 · 掩护 ${t.screens ?? 0} 次</p></div>`
}
function bonusText(a, tactic, k) {
  const n = tacticBonus(a, tactic, k)
  if (n === null) return '人手不足'
  return tactic === 'line' ? `战力 +${n}` : n ? `可差 ${n} 点` : '需战力不低于敌'
}
function ground(a, pos) {
  const k = terrainAt(pos)
  if (!k) return ''
  return `${terrainNames[k]} · 列阵${bonusText(a, 'line', k)} · 掩护${bonusText(a, 'screen', k)}`
}
export { tacticPanel, ground }
