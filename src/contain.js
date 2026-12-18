import { veteranBonus } from './company.js'
import { terrainAt, terrainNames } from './terrain.js'

// The interceptor picks the ground. Reinforcements can exploit the same
// terrain, but must stay on their approach to reach the main fight.
export function containment(unit, reinforcements, pos) {
  const terrain = terrainAt(pos)
  const count = reinforcements.length
  if (
    !terrain ||
    !unit ||
    unit.wounded ||
    !['guard', 'scout'].includes(unit.role) ||
    !count ||
    count > 2
  )
    return {
      terrain,
      score: 0,
      opposition: 0,
      thresholds: [],
      blocked: 0,
      reason: '没有可执行的截援行动',
    }

  const specialist = terrain === 'pass' ? 'guard' : 'scout'
  function strength(u, index) {
    const intercept = index === undefined
    const veteran = veteranBonus(u)
    const ground = u.role === specialist ? (intercept ? 3 : 1) : 0
    const guide = index === 1 && specialist === 'scout' && u.role === 'scout' && u.xp >= 3
    const extra = index === 1 ? 2 : 0
    const total = 2 + veteran + ground + extra + Number(guide)
    const detail =
      '2' +
      (veteran ? '＋老练' + veteran : '') +
      (ground ? '＋地形' + ground : '') +
      (extra ? '＋连拦2' : '') +
      (guide ? '＋带路1' : '')
    return { total, detail: total === 2 ? '2' : total + '（' + detail + '）' }
  }
  const own = strength(unit)
  const score = own.total
  const thresholds = []
  const details = []
  let blocked = 0
  // Keep the input roster intact. The caller removes exactly the blocked
  // suffix, leaving the leading fighters in their original order.
  for (let i = 0; i < count; i++) {
    const opponent = reinforcements[count - i - 1]
    const enemy = strength(opponent, i)
    thresholds.push(enemy.total)
    const role = opponent.role === 'guard' ? '卫士' : opponent.role === 'scout' ? '斥候' : '援兵'
    details.push(role + ' ' + enemy.detail)
    if (blocked === i && score >= enemy.total) blocked++
  }
  const opposition = Math.max(...thresholds)
  const ground = terrainNames[terrain] + '利' + (specialist === 'guard' ? '卫士' : '斥候')
  const effect = blocked === count ? '全部拦下' : blocked ? '拦下后排，前排 1 人抵达' : '援兵全部抵达'
  const reason = `${ground}，截援 ${own.detail}。拦截门槛${count === 2 ? '从后往前' : ''}为${details.join('、')}。${effect}。`
  return { terrain, score, opposition, thresholds, blocked, reason }
}
