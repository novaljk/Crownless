import { previewBattle } from './company.js'
import { jointPlan } from './joint.js'

// The caller supplies the actual formation, including any flank already sent.
// Changing stance may change which detachment, if any, can hold off support.
export function convoyPlan(a, enemy, pos, risk, ally = null, counter = true) {
  function forecast(front) {
    const joint = ally && jointPlan(front, enemy, ally, pos, counter)
    return joint?.plan ?? previewBattle(front, enemy, front.stance, pos)
  }
  const regular = forecast(a)
  const rescue = a.stance === 'press' ? regular : forecast({ ...a, stance: 'press' })
  const keep = (reason) => ({ commit: false, regular, rescue, reason })
  if (!risk?.once && a.convoy !== 'all' && a.convoy !== 'valuable') return keep('未启用护货改令')
  const count = Array.isArray(risk?.items) ? risk.items.length : risk?.items
  if (!(count > 0)) return keep('没有可能被劫的货物')
  if (!risk?.once && a.convoy === 'valuable' && !(risk.value >= 24)) return keep('受威胁货值不足 24 G')
  if (regular.outcome === 'win') return keep('原令已能取胜')
  if (rescue.outcome !== 'win') {
    if (rescue.outcome === 'unavailable') return keep('当前无法接战')
    return keep(rescue.outcome === 'escape' ? '求胜仍会脱离' : '求胜仍会落败')
  }

  const costs = []
  if (rescue.opening?.injury) costs.push(`先锋伤休 ${rescue.opening.injury} 日`)
  if (rescue.injury) costs.push(`主阵一人伤休 ${rescue.injury} 日`)
  if (rescue.tactic) costs.push('消耗 1 次器械')
  const change = regular.outcome === 'escape' ? '脱离' : '落败'
  const reason = `原令会${change}，本次改用求胜可拦下敌队${costs.length ? '，' + costs.join('，') : ''}`
  return { commit: true, regular, rescue, reason }
}
