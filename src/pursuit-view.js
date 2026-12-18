import { points, towns } from './map.js'
import { flankPlan, flankPolicies } from './pursuit.js'
import { flankForce } from './flank.js'
import { withdrawal } from './withdraw.js'
import { stats } from './company.js'
import { forecast } from './road-view.js'
function lastRetreat(w, r) {
  const move = r.retreat
  if (!move || move.tick !== w.tick) return ''
  const names = move.threats
    .map((id) => w.actors.find((a) => a.id === id)?.name)
    .filter(Boolean)
    .join('、')
  const dest = points[move.to].name
  return `刚避开${names}，${move.from === move.to ? '留在' : '撤往'}${dest}。`
}
// Only show the risk of a withdrawal. Do not read the raider's chosen
// destination, predict arrival, or make a purchase on the player's behalf.
function flankForecast(w, a, r) {
  if (towns[r.pos] || r.mode !== 'raid') return ''
  const next = (o) => ({ ...o, cooldown: Math.max(0, (o.cooldown ?? 0) - 1) })
  const view = { tick: w.tick + 1, actors: w.actors.map(next) }
  const retreat = withdrawal(view, next(r), r.pos)
  if (!retreat?.threats.includes(a.id)) return ''
  const plan = flankPlan(a, r)
  if (!plan) return '邻近强敌时可能撤伏。本团包抄人手不足。'
  const outcome = forecast(plan.force, r, r.pos)
  const order = plan.commit ? '会包抄' : '放其撤走'
  return `若追击时对方撤伏，${order}。分兵后${outcome}。`
}
function flankPanel(w, a, btn) {
  const force = flankForce(a)
  const t = w.totals
  const detail = force
    ? `本团战力 ${stats(a).power}，分兵后 ${stats(force).power}`
    : '需三人就绪，含一名卫士'
  const warnings = w.actors
    .filter((o) => o.kind === 'raider')
    .map((r) => {
      const line = flankForecast(w, a, r)
      return line ? `<p class="bad">${r.name} · ${line}</p>` : ''
    })
    .join('')
  return `<div class="card"><div class="sub"><h3>巡路与追击 · 包抄</h3><span>截住 ${t.flanks ?? 0} 次</span></div>
 <div class="chips">${Object.entries(flankPolicies)
   .map(([k, v]) => btn(v, 'flank', k, (a.flank ?? 'off') === k ? 'active' : ''))
   .join('')}</div>
 <p>${detail}。空手敌队可能避开相邻强队。追向它所在的路点时，可派一名卫士封住退路，余部按原姿态迎战。${a.flank === 'always' ? '即使可能战败也会包抄。' : a.flank === 'safe' ? '只在预计分兵后能无伤取胜时包抄。' : ''}</p>
 ${warnings}
 <p>本团迫退 ${t.driven ?? 0} 次 · 包抄胜 ${t.flankWins ?? 0} 次 · 本团领赏 ${t.playerRewards ?? 0} G</p></div>`
}
export { lastRetreat, flankPanel, flankForecast }
