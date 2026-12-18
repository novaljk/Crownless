import { points, towns, isWild } from './map.js'
import { stats, formationBonus } from './company.js'
import { mastery } from './mastery.js'
function landing(a) {
  const from = points[a.pos]
  if (!isWild(a.pos)) return from.name
  const town = Object.values(towns).sort(
    (u, v) => Math.hypot(u.x - from.x, u.y - from.y) - Math.hypot(v.x - from.x, v.y - from.y),
  )[0]
  const dx = from.x - town.x,
    dy = from.y - town.y
  return (
    town.name +
    (Math.abs(dy) * 2 > Math.abs(dx) ? (dy > 0 ? '南' : '北') : '') +
    (Math.abs(dx) * 2 > Math.abs(dy) ? (dx > 0 ? '东' : '西') : '') +
    '郊'
  )
}
function measure(w) {
  const [a] = w.actors
  const m = mastery(w, a)
  return {
    pos: a.pos,
    cash: a.cash,
    power: stats(a).power,
    cap: a.capacity,
    rank: a.mastery?.drill ?? 0,
    drill: formationBonus(a),
    ready: stats(a).ready,
    xp: m.xp,
    level: m.level,
    tick: w.tick,
    mode: a.mode,
    wins: w.totals.playerWins,
    losses: w.totals.losses ?? 0,
    contact: a.mode === 'hunt' ? a.job.id : null,
    log: w.log[0],
  }
}
function after(w, before) {
  const now = measure(w)
  const lines = []
  for (const line of w.log) {
    if (line === before.log || line.tick < before.tick) break
    if (line.personal) lines.unshift(line.text)
  }
  const diff = (x) => now[x] - before[x]
  const delta = []
  if (diff('cash')) delta.push((diff('cash') > 0 ? '+' : '') + diff('cash') + ' G')
  if (diff('power')) delta.push('战力 ' + before.power + ' → ' + now.power)
  if (diff('rank') > 0 && !diff('drill'))
    delta.push('合练新一级未生效 · 可战 ' + now.ready + '/' + (now.rank + 2) + ' 人')
  if (diff('drill')) delta.push('合练基础加成 +' + before.drill + ' → +' + now.drill)
  if (diff('cap')) delta.push('货舱 ' + before.cap + ' → ' + now.cap)
  if (diff('xp')) delta.push('熟练 +' + diff('xp'))
  if (diff('level')) delta.push('升至 ' + now.level + ' 级 · 获 ' + diff('level') + ' 点')
  if (before.contact && now.mode === 'rest' && w.battles?.[0]?.tick !== w.tick) {
    const other = w.actors.find((a) => a.id === before.contact)
    const why =
      other.kind !== 'raider'
        ? '已会合'
        : other.cooldown
          ? '对方处于战后休整'
          : towns[now.pos] && towns[other.pos]
            ? '城内不交战'
            : '双方未交锋'
    lines.push(why + '，追踪结束。可点旗帜再次跟随。')
  }
  if (!lines.length) {
    if (before.pos !== now.pos) lines.push('行军至' + points[now.pos].name)
    else if (diff('tick'))
      lines.push(landing(w.actors[0]) + ' · ' + (now.mode === 'rest' ? '留在原地' : '本刻停留'))
  }
  return { summary: lines.join(' '), delta: delta.join(' · '), tick: w.tick }
}
function direction(w, view, selected, tab, btn) {
  const a = w.actors[0]
  if (tab !== 'market' || a.pos === selected) return ''
  const { leg } = view
  if (!leg) return ''
  const where = points[selected]
  const reach = leg.action === 'wait' ? '先等 1 刻' : leg.path.length + ' 刻'
  const warn = leg.threats.length ? ' · 沿途可能遇袭' : ''
  return `<div class="sub"><div><strong>${where.name}</strong>　${reach}${warn}${a.shift ? ' · 离岗损失押金' : ''}</div>${btn('前往这里', 'go', selected, 'gold')}</div>`
}
export { landing, measure, after, direction }
