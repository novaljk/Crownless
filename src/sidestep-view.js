import { coordinationStatus } from './coordination-view.js'
import { reportAt } from './combat-log.js'
import { points } from './map.js'
import { terrainAt, terrainNames } from './terrain.js'
const result = { win: '胜', loss: '败', escape: '脱离' }
const place = (id) => points[id].name
function stepControl(a, btn) {
  return btn(
    (a.sidestep ? '☑' : '☐') + ' 巡路遇合击 · 预计败才自动侧撤',
    'sidestep',
    '',
    a.sidestep ? 'active' : '',
  )
}
function stepPanel(a, j, btn) {
  if (a.mode !== 'patrol') return ''
  const pick = j?.step
  if (!pick)
    return (
      stepControl(a, btn) +
      '<p>只在巡路时改走一步，优先退向聚落。之后两刻不自动再退。救车优先，敌人仍能追来。</p>'
    )
  const { to, direct, manual, field, plan, reason, options, cover, wagons, tick } = pick
  const estimate = ({ plan: p, hurt }) =>
    p.strength +
    '∶' +
    p.enemy +
    (hurt
      ? ' 胜 · 伤休 ' + [p.opening?.injury, p.injury].filter(Boolean).join('、') + ' 日'
      : ' 无伤胜') +
    (p.tactic ? ' · 用械1次' : '')
  const swaps = pick.alternatives
    .filter((o) => o !== pick.change)
    .map((o) => {
      return btn(
        '仅此战 · ' +
          o.label +
          ' ' +
          estimate(o) +
          (o.role ? (o.role === 'guard' ? ' · 卫士截援' : ' · 斥候截援') : ''),
        'stepOnce',
        tick + ':' + o.id,
        o.hurt ? '' : 'gold',
      )
    })
    .join('')
  const action =
    pick.coordination?.auto && !pick.to
      ? '自动协同 · ' + pick.coordination.label + ' ' + estimate(pick)
      : pick.change
        ? '仅此战 · ' + pick.change.label + ' ' + estimate(pick.change)
        : manual
          ? '本次指定'
          : to
            ? '自动侧撤'
            : a.sidestep
              ? '不自动退 · ' + reason
              : '原令'
  const orders = options
    .filter((id) => id !== to)
    .map((id) => btn('只退这一步 → ' + place(id), 'stepOnce', tick + ':' + id))
    .join('')
  const stay = to && a.sidestep && !reason ? btn('这次迎战', 'stepOnce', tick + ':stand') : ''
  const undo = manual ? btn('撤销单次令', 'stepOnce', tick + ':') : ''
  const warning = wagons.length
    ? '同路遇险 · ' + wagons.join('、') + (cover ? '，原定为' + cover + '求胜' : '') + '。'
    : ''
  const prior = pick.coordination?.auto ? pick.coordination.prior : plan
  const locate = btn('看路线', 'showStep', '', 'step-locate')
  return `<div class="step-panel">${locate}<b>第 ${tick} 刻 · ${action} → ${place(to ?? direct)}</b><div>${terrainNames[terrainAt(field)]}按原阵 · ${prior.strength}∶${prior.enemy} 预计${result[prior.outcome]}。${warning}${options.length ? '红箭迎战，青箭侧撤。实线为本刻选择。退后续巡，仍可能被追。' : '本刻无安全退路。'}</div>
 ${coordinationStatus(a, j, btn, true)}
 <div class="chips">${swaps}${orders}${stay}${undo}${stepControl(a, btn)}</div></div>`
}
function stepHistory(w, btn, run = w.automation?.current) {
  if (!run?.lastStep) return ''
  const events = [run.lastStep, ...(run.earlierSteps ?? []).slice().reverse()]
  return (
    `<div class="step-history"><b>侧撤行迹 · ${run.sidesteps > events.length ? '首次与最近四次' : '共 ' + run.sidesteps + ' 次'}</b>` +
    events
      .map((s) => {
        const f = s.follow
        const next = f
          ? `第 ${f.tick} 刻 · ${f.joint ? '再遇合击' : '单遇'}${f.name} · ${result[f.outcome]}`
          : s === run.lastStep && run === w.automation.current
            ? '尚未再战'
            : '至下次侧撤或改派未再战'
        const last = f && btn && reportAt(w, f.tick) ? btn(next + ' ›', 'detail', f.tick) : next
        const cash = f ? `<div>撤前至交锋刻末 · 随身 ${s.cash} → ${f.cash} G（含期间收支）</div>` : ''
        const moved = s.bands.map((b) => b.name + '从' + place(b.from)).join('、')
        return `<details data-step-at="${s.tick}"><summary>第 ${s.tick} 刻 · ${s.manual ? '奉令' : '自动'}侧撤 → ${place(s.to)} · ${f ? '再战' + result[f.outcome] : '行迹'}</summary>
    <div>原路 ${place(s.from)} → ${place(s.direct)} · 在${place(s.field)}预计 ${s.strength}∶${s.enemy} ${result[s.outcome]}</div>
    <div class="step-trail">我军　${place(s.from)} → ${place(s.to)}</div>
    <div class="bad">${moved} → ${place(s.rally)}</div>
    <div>未与这两队交锋，侧撤不获实战。${s.lost ? '同刻两匪劫货 ' + s.lost + ' 件。' : ''}${s.resumed ? '第 ' + s.resumed + ' 刻恢复巡路。' : ''}</div>${last}${cash}</details>`
      })
      .join('') +
    '</div>'
  )
}
export { stepControl, stepPanel, stepHistory }
