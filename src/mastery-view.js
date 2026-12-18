import { terrainNames } from './terrain.js'
import { stats } from './company.js'
import { mastery, trainingCredit } from './mastery.js'

function meter(state) {
  const percent = Math.floor(state.progress * 100)
  return `<span class="meter" role="progressbar" aria-label="战团熟练" aria-valuenow="${percent}"><i style="width:${percent}%"></i></span>`
}

function target(a, state) {
  if (state.next === null) return '已满级'
  const left = state.next - state.xp
  if (a.errand || a.mode === 'trade' || a.mode === 'supply') return `再交 ${Math.ceil(left / 2)} 份`
  if (a.mode === 'patrol' || a.mode === 'hunt') return `再胜 ${Math.ceil(left / 4)} 场`
  if (a.mode === 'work') return `再理货 ${left} 日`
  if (a.mode === 'escort') return `再收 ${left} G 护费`
  if (a.mode === 'contract' || (a.mode === 'watch' && a.job?.contract)) return `再收 ${left} G 守路费`
  return `交 ${Math.ceil(left / 2)} 份或胜 ${Math.ceil(left / 4)} 场`
}

export function masteryBrief(w, a, btn) {
  const state = mastery(w, a)
  const action = state.options.some((o) => !o.reason)
  const label = state.points ? `${state.points} 点${action ? '可升级' : '待用'}` : '查看成长'
  const text = `<span class="sub" style="flex-wrap:wrap;gap:4px 12px">
    <strong>战团 ${state.level} 级</strong>
    <span style="flex:1;min-width:60px">${meter(state)}</span>
    <span class="muted">${state.next ? state.xp - state.base + ' / ' + (state.next - state.base) + ' · ' : ''}${target(a, state)}</span>
    <span class="good">${label} ›</span>
  </span>`
  return btn(text, 'tab', 'mastery', 'wide')
}

function improvement(a, o) {
  if (o.id === 'cargo') return `货舱 ${a.capacity} → ${a.capacity + 1} 份，不增加日薪。`
  if (o.id === 'training')
    return `此后新兵入队时操练经验 ${trainingCredit(a)} → ${o.credit}。现役和后备不变。`
  const ready = o.rank + 3
  const now = stats(a)
  const after = stats({ ...a, mastery: { ...a.mastery, drill: o.rank + 1 } })
  return `至少 ${ready} 人参战时再加 1 基础战力。当前 ${now.ready} 人可战，计士气后 ${now.power} → ${after.power}。`
}

export function masteryPanel(w, a, btn) {
  const state = mastery(w, a)
  const { xp, sources, level, maxLevel, points, next, reserve, options } = state
  const cards = options.map((o) => {
    const title = `<div class="sub"><h2>${o.name}</h2><strong>${o.rank} / ${o.max}</strong></div>`
    if (o.rank === o.max) return `<div class="card">${title}<p>已满级</p></div>`
    const cost = `${o.need} 点 · ${o.price} G`
    const label = o.reason ? `${cost} · ${o.reason}` : `升级 · ${cost}`
    return `<div class="card">${title}
      <p>${improvement(a, o)}</p>
      ${btn(label, 'mastery', o.id, o.reason ? 'wide' : 'wide gold', !!o.reason)}
    </div>`
  })
  return `<div class="sub"><h1>战团成长</h1><strong>可用 ${points} 点</strong></div>
    <div class="sub"><b>${level} / ${maxLevel} 级</b><span class="muted">累计熟练 ${xp}${next ? ' / ' + next : ''}</span></div>
    ${meter(state)}
    <p class="good">${next ? `再得 ${next - xp} 熟练升 1 级，获得 1 点。可${target(a, state)}。` : '已达最高等级。'}</p>
    <p>升级立即生效，保留原命令。花费后须留四日薪饷 ${reserve} G。挂机只攒点，不自动花钱。</p>
    ${cards.join('')}
    <div class="card"><h3>地形首胜 · 解锁自动布阵</h3><div class="sub">${Object.entries(terrainNames)
      .map(
        ([k, label]) =>
          `<span class="${a.fieldWins?.[k] ? 'good' : 'muted'}">${label} ${a.fieldWins?.[k] ? a.fieldWins[k] + ' 胜' : '未胜'}</span>`,
      )
      .join(
        '',
      )}</div><p>各地形首次取胜后，可按预设自动派先锋。齐进取胜也计入。</p>${btn('去战阵设置', 'tab', 'combat', 'wide')}</div>
    <h3>熟练从哪里来</h3>
    <div class="row">交货每份 +2<strong>${sources.trade}</strong></div>
    <div class="row">胜一场 +4，败一场 +1<strong>${sources.battle}</strong></div>
    <div class="row">护费与守路费每 1 G +1<strong>${sources.duty}</strong></div>
    <div class="row">理货领薪每日 +1<strong>${sources.work}</strong></div>
    <p>合练按前线实到人数生效。操练经验只计入个人战力的 3、10、25 档，战术老兵仍须实战 10 次。</p>`
}
