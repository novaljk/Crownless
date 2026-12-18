import { previewBattle } from './company.js'
import { formations, fieldOrder, preferred } from './formations.js'
import { terrainAt, terrainNames } from './terrain.js'
function projected(a, b, pos, id) {
  const p = previewBattle({ ...a, formation: id }, b, a.stance, pos)
  const o = p.opening
  const change = o?.disabled
    ? '齐进'
    : o?.injury
      ? '先锋伤退'
      : o?.prepared
        ? '敌已识阵'
        : o?.bonus
          ? '先手 ' + (o.bonus > 0 ? '+1' : '−1')
          : o
            ? '相持'
            : '不派先锋'
  const danger = Number(p.injury > 0) + Number(o?.injury > 0)
  const outcome =
    p.outcome === 'escape'
      ? '脱离'
      : p.outcome === 'unavailable'
        ? '未接战'
        : `${p.strength}∶${p.enemy} ${p.outcome === 'win' ? '胜' : '败'}`
  return `<small>${change}</small><b class="${p.outcome === 'loss' ? 'bad' : 'good'}">${outcome}</b><small>${danger ? danger + ' 人伤' : '无伤'}</small>`
}
function orderEditor(a, btn) {
  return Object.entries(terrainNames)
    .map(([k, name]) => {
      const earned = a.fieldWins?.[k] ?? 0
      return `<div class="ground-order"><span>${name}<small>${earned ? '已启用' : '首胜后启用'}</small></span><div class="chips">${Object.entries(
        formations,
      )
        .map(([id, label]) =>
          btn(label, 'setGround', k + ':' + id, id === preferred(a, k) ? 'active' : ''),
        )
        .join('')}</div></div>`
    })
    .join('')
}
function formationPanel(a, btn, b = null, pos = b?.pos) {
  const active = a.formation ?? 'line'
  const ground = terrainAt(pos)
  const auto = active === 'orders'
  const resolved = fieldOrder(a, pos)
  const choices = Object.entries(formations)
    .map(([id, label]) =>
      btn(label + (b ? projected(a, b, pos, id) : ''), 'formation', id, id === active ? 'active' : ''),
    )
    .join('')
  const read = b ? previewBattle(a, b, a.stance, pos).opening?.recognition : null
  const note = auto
    ? `首胜前齐进，首胜后按下方设置。${b && ground ? terrainNames[ground] + (a.fieldWins?.[ground] ? '已解锁 · ' : '未首胜 · ') + formations[resolved] + '。' : ''}`
    : resolved === 'shield'
      ? '窄道卫士有利，林泽可能伤退。'
      : resolved === 'skirmish'
        ? '林泽、平野利于斥候。窄道失手可能连伤两人。'
        : '全队直接接战。也可派先锋，先手会影响主阵。'
  return `<div class="formation">
 <div class="sub"><h3>接敌阵形${ground ? ' · ' + terrainNames[ground] : ''}</h3>${btn(auto ? '按地形 ✓' : '按地形', 'formation', 'orders', auto ? 'active' : '')}</div>
 <div class="chips">${choices}</div>
 <p class="muted">${note}${!auto && b ? ' 换阵适用于后续交锋。' : ''}</p>
 ${read ? '<p class="bad">' + read + '换阵可避开这次加成。齐进不会清除敌方记忆。</p>' : ''}
 ${auto ? orderEditor(a, btn) : ''}
 </div>`
}
function openingLabel(o) {
  if (!o) return ''
  if (o.disabled) return '未派先锋 · ' + o.disabled + '，改为齐进。'
  return `${formations[o.formation]}${o.prepared ? '（敌已识阵 +1）' : ''} ${o.left} 对 ${o.right} · ${o.injury ? '先锋伤退 ' + o.injury + ' 日' : o.bonus > 0 ? '主阵 +1' : o.bonus < 0 ? '主阵 −1' : '相持'}。`
}
function openingDetail(r) {
  const o = r.opening
  const unlocked = r.unlocked
    ? `<p class="good">${terrainNames[r.unlocked]}首胜 · 已解锁该地形的自动布阵</p>`
    : ''
  const prefix = r.automatic
    ? '本场按地形 · ' + formations[r.formation] + '。'
    : r.formation
      ? '本场选用' + formations[r.formation] + '。'
      : ''
  const setup = o?.result ? (o.recognition ?? '') + o.reason + '。' : openingLabel(o)
  return unlocked + (prefix || setup ? `<p>${prefix}${setup}</p>` : '')
}
export { formationPanel, openingLabel, openingDetail }
