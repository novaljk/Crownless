import { goods } from './market.js'
import { towns } from './map.js'
import { forecastNeeds } from './demand.js'
import { returnDays, supplyBlock } from './freight.js'
function label(rule) {
  if (!rule) return '未开启自动保供'
  if (rule.policy === 'needs')
    return `全境救急 · ${goods[rule.good] ?? '全部货物'} · 至少间隔 ${rule.gap ?? 1} 日`
  return `${towns[rule.to].name} · ${goods[rule.good]} ≤ ${rule.limit} 份${rule.backhaul ? ' · 顺带余货' : ''}`
}
function summary(w) {
  let resident = 0,
    forge = 0,
    full = 0,
    open = 0,
    idle = 0
  const days = w.markets.iron.history?.length ?? 0
  if (!days) return ''
  for (const [id, market] of Object.entries(w.markets))
    for (const d of market.history ?? []) {
      const fuel = id === 'iron' ? d.shortage.grain + d.shortage.coal : 0
      resident += Object.values(d.shortage).reduce((n, k) => n + k, 0) - fuel
      forge += fuel
      if (id === 'iron') {
        if (d.forged) open++
        else if (fuel) idle++
        else full++
      }
    }
  return `<h3>近 ${days} 日 · 全境实际缺口</h3><p>居民 ${resident} 份 · 铁溪炉料 ${forge} 份<br>开炉 ${open} 天 · 缺料停炉 ${idle} 天 · 成品满仓 ${full} 天</p>`
}
function header(w, a, btn, global) {
  const left = (a.reserveAfter ?? 0) - w.tick - 1
  const state = a.errand ? '正在运送' : a.reserve ? (a.mode === 'rest' ? '待命' : '已启用') : '未启用'
  return `<div class="sub"><h1>保供</h1>${a.reserve ? btn('停止下次保供', 'unreserve') : ''}</div><p>${label(a.reserve)}${a.reserve ? ' · ' + state : ''}</p>
 ${a.reserve && left > 0 ? `<p>还要等 ${left} 刻才会自动改派，临时送货不受限。</p>` : ''}
 <div class="chips">${btn('定点保供', 'ruleMode', 'local', global ? '' : 'active')}${btn('全境救急', 'ruleMode', 'needs', global ? 'active' : '')}</div>`
}
function footer(w, a, btn) {
  return `
 <p>保供占用 ${w.totals.supplyTicks ?? 0} 刻 · 交付 ${w.totals.supplied ?? 0} 份 · 护卫费 ${w.totals.fees ?? 0} G</p>
 ${summary(w)}`
}
function marketNeeds(w, to) {
  const rows = forecastNeeds(w).filter((r) => r.to === to)
  if (!rows.length) return '<p>按当前库存，未来七夜暂未发现缺口。</p>'
  return (
    `<h3>未来七夜 · 未计后续交易</h3>` +
    rows
      .map(
        (r) =>
          `<div class="row"><span>${goods[r.good]} · ${r.kind === 'forge' ? '炉料' : '居民'}缺 ${r.missed} 份</span><span>${r.first - w.tick} 刻后首缺${r.incoming ? ' · 在途 ' + r.incoming : ''}</span></div>`,
      )
      .join('')
  )
}
function info(w, r) {
  const { to, good, missed, first, incoming } = r
  return `${towns[to].name} · ${goods[good]}缺 ${missed} 份 · ${first - w.tick} 刻后首缺${incoming ? ' · 在途 ' + incoming + ' 份' : ''}`
}
function needsPanel(w, a, btn, settings, rows) {
  const { good, gap, expanded } = settings
  const pause = supplyBlock(w, a, w.tick + 1, true)
  const primary = rows.find((r) => !r.reason)
  const shortage = rows.filter((r) => r.kind === 'resident')
  const available = shortage.filter((r) => !r.reason)
  const others = rows.filter((r) => r.reason)
  const disabled = a.reserve?.policy === 'needs' && a.reserve.good === good && a.reserve.gap === gap
  const card = (r, i) => {
    const { deal, net, wages, first, arrival, saved } = r
    const margin = first - arrival
    const when =
      margin > 0 ? '提前 ' + margin + ' 刻' : margin === 0 ? '当夜赶上' : '首缺晚到 ' + -margin + ' 刻'
    return `<div class="card">
   <div class="sub"><h2>${towns[r.to].name} · ${goods[r.good]}</h2>${btn('看市场', 'loc', r.to)}</div>
   <p>七夜预计缺 ${r.missed} 份 · 其中预计可补 ${saved} 份<br>${first - w.tick} 刻后首缺 · 同向在途 ${r.incoming} 份</p>
   <strong>${towns[deal.from].name}取 ${deal.count} 份 → ${deal.length} 刻交付</strong>
   <p>${when} · 进货 ${deal.cost} G · 预计收款 ${deal.revenue} G<br>预留路薪 ${wages} G，预计余 ${net} G</p>
   ${!i ? '<p class="muted">图上虚线去取货，青线送货。按当前报价估算，交货前仍可能改价。</p>' : ''}
   ${btn('临时送这一趟', 'aid', [r.to, r.good, deal.from].join(':'), 'wide', !!pause)}
   </div>`
  }
  return `<h3>居民优先 · 未来七夜</h3>
 <div class="chips">${['all', ...Object.keys(goods)].map((g) => btn(goods[g] ?? '全部', 'aidGood', g, g === good ? 'active' : '')).join('')}</div>
 <h3>每趟结束后，至少隔多久再自动离岗</h3>
 <div class="chips">${returnDays.map((n) => btn(n + ' 日', 'aidGap', n, n === gap ? 'active' : '')).join('')}</div>
 ${btn(disabled ? '已启用此方针' : a.reserve ? '改为全境救急' : '启用全境救急', 'needs', '', 'wide gold', disabled)}
 <p>空载到镇才改派，按每刻预计可补的份数选单。离岗期间不收护卫费。只改下趟，当前行程照旧。</p>
 ${pause ? `<p class="bad">${pause}。</p>` : a.mode === 'rest' ? '<p>休整中可临时送一趟。开启自动保供后，还需选择巡路、护商、跑商等持续命令。</p>' : ''}
 ${
   primary
     ? available
         .slice(0, expanded ? available.length : 2)
         .map(card)
         .join('')
     : '<p>当前没有能赶上居民用货、又能覆盖路薪的运单。</p>'
 }
 ${available.length > 2 ? btn(expanded ? '收起运单' : '再看 ' + (available.length - 2) + ' 单', 'moreAid', '', 'wide') : ''}
 ${others.length ? `<h3>暂不派车</h3>` + others.map((r) => `<div class="row"><span>${info(w, r)}<br><span class="muted">${r.reason}</span></span>${r.kind === 'forge' ? btn('设定点', 'chooseTown', r.to + ':' + r.good) : btn('市场', 'loc', r.to)}</div>`).join('') : ''}
 <p>从现货推算缺口，不预支交易。选单时先给在途公售货留出需求，扣除私仓份额。铁溪炉料可单独保供。</p>`
}
export { header as supplyHeader, footer as supplyFooter, marketNeeds, needsPanel }
