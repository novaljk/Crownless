import { terrainNames, terrainAt } from './terrain.js'
const ratio = (p) => p.strength + '∶' + p.enemy
const member = (units, i) => `第 ${i + 1} 位${units[i].name}`
function assigned(a, j) {
  const team = { ...a, ...j.step?.change?.change }
  if (j.coordination) team.formation = j.coordination.formation
  return team
}
function coordinationOptions(a) {
  if (a.response !== 'coordinate')
    return '<small>协同迎战 · 在已获首胜的地形，预计合击会败才临时换阵或分兵，限无伤胜。</small>'
  const fields = Object.entries(terrainNames)
    .filter(([k]) => a.fieldWins?.[k])
    .map(([, s]) => s)
  return `<div class="pair-note"><b>自动协同 · ${fields.join('、') || '待地形首胜'}</b><br>全队预计败才生效。优先不用器械，再尽量让全员参战。不能无伤胜就保留原阵，不改姿态。</div>`
}
function allocation(c, units) {
  const detail = []
  if (c.interceptor != null) detail.push(member(units, c.interceptor) + '拦 ' + c.blocked + ' 人')
  if (c.lead != null) detail.push(member(units, c.lead) + '任先锋')
  return detail.join('，')
}
function compare(c, p) {
  const outcome = (p) => ratio(p) + (p.outcome === 'escape' ? ' 脱离' : ' 败')
  return c.both
    ? `只换阵 ${outcome(c.onlyFormation)} · 只截援 ${outcome(c.onlyCut)} → 合用 ${ratio(p)} 无伤胜`
    : `原令 ${ratio(c.prior)} 败 → ${c.label} ${ratio(p)} 无伤胜`
}
function growthHint(g, units, done = false) {
  if (!g) return ''
  const counts = g.members
    .map((m) => {
      const u = units[m.index]
      return (
        member(units, m.index) +
        ' ' +
        m.from +
        ' → ' +
        m.to +
        (done ? (u.gain ? ' 已达' : ' 未达') + (u.hurt ? '，伤休 ' + u.hurt + ' 日' : '') : '')
      )
    })
    .join('，')
  return `<div class="pair-note"><b>${done ? '本战成长' : '再参战一次'} · ${counts}</b><br>假设升档后重打此战，敌我出勤、士气不变，${member(units, g.cut)}截援（拦 ${g.before.blocked} → ${g.after.blocked} 人），${member(units, g.lead)}任先锋，${ratio(g.before)} → ${ratio(g.after)} 无伤胜。截援者不获实战，换敌或带伤需重算。</div>`
}
function coordinationStatus(a, j, btn, brief = false) {
  if (!brief && j.step) return ''
  const offer = j.step?.alternatives.find((o) => o.coordination)
  const c = j.coordination ?? j.step?.change?.coordination ?? offer?.coordination
  if (!c) return growthHint(j.pairGrowth, a.units)
  const p = j.coordination || j.step?.change?.coordination ? j.plan : offer.plan
  const field = terrainAt(j.step?.field ?? j.to)
  const auto = a.response === 'coordinate'
  const enabled = a.fieldWins?.[field]
  const opt = !auto && enabled ? btn('今后协同迎战', 'response', 'coordinate') : ''
  const title = j.step?.to
    ? '若留在原路'
    : c.auto
      ? '自动协同'
      : j.step?.change?.coordination
        ? '本战分工'
        : '可选分工'
  return `<div class="pair-note"><b>${title} · ${allocation(c, a.units) || c.label}</b><br>${c.both && (j.coordination || j.step?.change?.coordination) ? '两项缺一不可' : compare(c, p)}${c.cut ? '。截援者不获实战。' : ''}${opt}</div>`
}
function coordinationReview(r) {
  const c = r.coordination
  if (!c) return growthHint(r.pairGrowth, r.us.ranks, true)
  return `<div class="pair-note"><b>${c.auto ? '自动协同' : '仅此战'} · ${c.label}</b><br>${compare(c, r.plan)}<br>${allocation(c, r.us.ranks)}${c.cut ? '。截援者未进主阵，不获实战。' : ''}</div>`
}
export { coordinationOptions, coordinationReview, coordinationStatus, assigned, growthHint }
