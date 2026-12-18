import { skillStatus } from './company.js'

export const combatSkills = { none: '常规', rotate: '轮护', raid: '突袭' }

export function setSkill(a, value) {
  if (typeof value !== 'string' || !Object.hasOwn(combatSkills, value)) return false
  a.skill = value
  return true
}

export function skillPanel(a, btn) {
  const selected = a.skill ?? 'none'
  const buttons = Object.entries(combatSkills)
    .map(([id, label]) => btn(label, 'skill', id, id === selected ? 'active' : ''))
    .join('')
  const readiness = (id) => {
    const { reason } = skillStatus(a, id)
    return reason || '就绪'
  }
  const hint =
    selected === 'none'
      ? '可提前选定一项，靠实战解锁。'
      : a.stance === 'adaptive' || a.stance === 'press' || a.stance === 'attack'
        ? '两人参战且符合条件时自动使用，器械优先。'
        : '当前姿态不会发动。请选应变、求胜或强攻。'
  return `<h3>战技 · ${combatSkills[selected]}</h3>
    <div class="chips">${buttons}</div>
    <p><strong>卫士 · ${readiness('rotate')}</strong>　强攻胜少夺 4 G，卫士只伤休 1 日。可夺不足 4 G 不用。<br>
    <strong>斥候 · ${readiness('raid')}</strong>　强攻差 1 点时突袭取胜，斥候伤休 3 日。</p>
    <span class="muted">${hint}</span>`
}
