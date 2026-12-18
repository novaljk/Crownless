import { rewardFor } from './bounty.js'
import { rankBounties } from './quarry.js'
import { towns, points } from './map.js'
function bountyLabel(w, a, b) {
  const order = w.bounties[b.id]
  if (!order) return '查看'
  if (order.through <= w.tick) return '已截止'
  return rewardFor(order, a) ? `赏 ${order.amount} G` : '仅追缴'
}
function bountyPanel(w, a, btn, compact = false) {
  const rows = rankBounties(w, a)
  const name = (id) => w.actors.find((b) => b.id === id)?.name ?? '未知队伍'
  const valid = rows.filter((r) => !r.reason)
  if (compact) {
    if (!rows.length && a.mode !== 'patrol') return ''
    const policy = a.mode === 'patrol' ? (a.bountyFirst ? '优先追赏' : '常规巡路') : '查看悬赏'
    return `<div class="row"><span>${policy} · 可追 ${valid.length} / ${rows.length}</span>${btn('赏单与策略', 'tab', 'actors')}</div>`
  }
  const toggle = btn(
    a.bountyFirst ? '优先追赏 · 开' : '优先追赏 · 关',
    'bountyFirst',
    '',
    a.bountyFirst ? 'active' : '',
  )
  const hint = a.mode === 'patrol' ? '巡路中' : '切换至巡路后生效'
  return (
    `<div class="sub"><h1>路上悬赏</h1>${toggle}</div>
 <p>${hint}。${a.bountyFirst ? '优先截住分货中的目标，再比每刻净赏。没有合适的赏单就照常追缴、就近巡路。' : '先追携货匪队，再找近敌或可领赏的远敌。'}本团已领 ${w.totals.playerRewards} G。</p>` +
    (rows.length
      ? rows
          .map((r) => {
            const o = w.bounties[r.id]
            const victims = o.victim
              ? name(o.victim) +
                '在' +
                points[o.pos].name +
                '受袭' +
                (o.second ? '，随后' + name(o.second) + '也受袭，所有队伍可领' : '')
              : '旧赏单 · 所有队伍可领'
            const active = a.quarry?.id === r.id ? '上刻追击 · ' : ''
            const action = r.reason
              ? `跳过 · ${r.reason}`
              : `最快 ${r.eta - w.tick} 刻接战 · 扣路薪约余 ${r.net} G`
            return `<div class="card"><div class="sub"><h2>${active}${name(r.id)}</h2>${btn('定位', 'entity', r.id)}</div>
 <p>${towns[o.source].name}出资 ${o.amount} G · 余 ${Math.max(0, r.through - w.tick)} 刻<br>${victims}</p>
 <p>现处${points[r.pos]?.name ?? '未知位置'} · ${r.steps} 步<br>${action}</p>
 ${r.amount === 0 ? '<p>反击获胜仍按战术缴获钱货，赏金退回出资地。再有其他队伍受害才可领赏。</p>' : ''}
 ${r.pos ? btn('手动追至接触', 'hunt', r.id, 'wide') : ''}</div>`
          })
          .join('') +
        `<p>按现位和当前战力估算，每四刻预留一天薪，零头算一天。手动追踪会改派本团，接触即停，赶上分货会等到可战。目标可能移动，别队也能先领。</p>`
      : '<p>暂无悬赏。路上有队伍战败且沿线市场出得起赏金时，这里会出现目标。</p>')
  )
}
export { bountyPanel, bountyLabel }
