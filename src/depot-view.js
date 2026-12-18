import { towns, route } from './map.js'
import { goods, quote } from './market.js'
import { opening, depotIssue } from './depot.js'
import { proposal } from './freight.js'
const select = (key, options, value, disabled = false) =>
  `<select id="${key}" ${disabled ? 'disabled' : ''}>${Object.entries(options)
    .map(([k, v]) => `<option value="${k}" ${k == value ? 'selected' : ''}>${v}</option>`)
    .join('')}</select>`
const prices = (off) => Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i, i ? i + ' G' : off]))

function warehouseOrders(w, to, d, btn) {
  const m = w.markets[to],
    g = d.good
  const free = d.capacity - d.cargo[g]
  const volume = d.bid ? Math.min(free, Math.floor(d.cash / d.bid)) : 0
  const incoming = w.actors.filter(
    (a) => a.kind === 'merchant' && a.freight?.to === to && a.freight.good === g && a.cargo[g],
  )
  const { sell } = quote(m, g)
  const highest = quote({ ...m, stock: { [g]: 0 } }, g).sell
  const canSell = m.target[g] > m.stock[g] && sell <= m.cash
  const problem =
    d.floor > highest
      ? '最低售价超过当地最高收购价。'
      : d.floor && d.bid && d.floor <= d.bid
        ? '可能平价或亏本售出。'
        : d.bid && !volume
          ? free
            ? '仓款不足，收货暂停。'
            : '仓满，等出货后再收。'
          : ''
  return `<div class="card">
    <div class="sub"><h3>委托报价</h3><span class="muted">更改立即生效</span></div>
    <div class="grid">
      <label>向商队收货${select('depotBid', prices('停收'), d.bid)}</label>
      <label>卖给本地市场${select('depotFloor', prices('停售'), d.floor)}</label>
    </div>
    ${problem ? `<p class="bad">${problem}</p>` : ''}
    <p>还能收 ${volume} 件 · ${incoming.length ? '来货预估' : '暂无同类货车前来'}</p>
    ${incoming
      .map((a) => {
        const deal = proposal(w, a)
        const amount = deal?.to === to && deal.good === g ? (deal.depotCount ?? 0) : 0
        return `<div class="sub">${btn(a.name, 'entity', a.id)}<span>载 ${a.cargo[g]} · 预计入仓 ${amount} · 距 ${route(a.pos, to).length} 步</span></div>`
      })
      .join('')}
    <p>商队到城后逐件比价，同价先卖给市场。每晚按市价卖到低于底价，收入留仓。</p>
    <p>市场现货 ${m.stock[g]} / ${m.target[g]} · ${canSell ? '现收 ' + sell + ' G' : '暂不收货'} · 最高 ${highest} G</p>
    </div>`
}
function depotPanel(w, a, to, choice, btn) {
  const d = w.depots?.[to],
    town = towns[to].name
  const good = d?.good ?? choice
  const at = a.pos === to
  const branches = Object.keys(w.depots ?? {})
  const location = select(
    'depotTown',
    Object.fromEntries(
      Object.entries(towns).map(([k, t]) => [
        k,
        t.name + (w.depots?.[k] ? ' · ' + goods[w.depots[k].good] + '仓' : ''),
      ]),
    ),
    to,
  )
  const action = (label, op, css = '') =>
    btn(
      label,
      'depot',
      op + ':' + to + ':' + good,
      css,
      !!depotIssue(w, a, { type: 'depot', to, action: op, good }),
    )
  const controls = `<div class="grid">
    <label>所在聚落${location}</label>
    <label>经营货种${select('depotGood', goods, good, !!d?.cargo[good])}</label></div>`
  const header = `<div class="sub"><h1>${d ? town + '货仓' : '开设货仓'}</h1>${at ? btn('查看市场', 'loc', to) : btn('前往 · ' + route(a.pos, to).length + ' 步', 'go', to, 'gold')}</div>${controls}`
  const other = branches
    .filter((id) => id !== to)
    .map((id) => {
      const x = w.depots[id]
      return `<div class="row"><span>${towns[id].name} · ${goods[x.good]} × ${x.cargo[x.good]}</span><strong>${x.cash} G</strong>${btn('查看', 'warehouse', id)}</div>`
    })
    .join('')
  const network = other ? '<h3>其他货仓</h3>' + other : ''
  if (!d) {
    const m = w.markets[to]
    const days = Math.floor((a.cash - opening) / a.units.length)
    return (
      header +
      `<div class="card"><h3>商队送货，本地寄卖</h3>
      <p>${town}现有${goods[good]} ${m.stock[good]} / ${m.target[good]} 件。近七日缺 ${m.history?.reduce((n, v) => n + v.shortage[good], 0) ?? 0} 件。</p>
      <p>一城一仓，放 8 件同类货。可以自己运来，也可以留下收货款，让商队来送。离开后可远程调价。</p>
      ${action('支付 ' + opening + ' G 开仓', 'open', 'gold wide')}
      <p>${!at ? '抵达当地后可开仓。' : days < 0 ? '随身资金不足。' : '开仓用一刻，替换原命令。剩余现钱够付 ' + days + ' 日薪饷。'}</p>
      </div>` +
      network
    )
  }
  const net = d.earned - d.spent
  const deposit = Math.max(0, Math.min(40, a.cash - 4 * a.units.length))
  return (
    header +
    `
    <div class="row"><span>库存 ${d.cargo[good]} / ${d.capacity}</span><strong>仓款 ${d.cash} G</strong></div>
    ${warehouseOrders(w, to, d, btn)}
    <h3>战团存取</h3>
    <label>在本城过夜时，发薪前取回余款${select('depotKeep', { 0: '不自动取款', 20: '留仓 20 G', 40: '留仓 40 G', 80: '留仓 80 G' }, d.keep ?? 0)}</label>
    <p>累计自动取回 ${d.collected ?? 0} G。白天经过不会取款。</p>
    <div class="grid">
      ${action('存入 ' + deposit + ' G', 'fund')}${action('取回 ' + d.cash + ' G', 'draw')}
      ${action('存货 × ' + Math.min(a.cargo[good], d.capacity - d.cargo[good]), 'store')}
      ${action('提货 × ' + Math.min(d.cargo[good], a.capacity - Object.values(a.cargo).reduce((n, v) => n + v, 0)), 'take')}
    </div>
    <p>${at ? '每次用一刻并替换原命令。存钱最多 40 G，留足四日薪饷。' : '需到场存取。'}空仓可换货种，换货会清除报价。</p>
    <div class="sub"><h3>累计交易净额</h3><strong class="${net >= 0 ? 'good' : 'bad'}">${net > 0 ? '+' : ''}${net} G</strong></div>
    <p>商队送入 ${d.bought} 件，支付 ${d.spent} G<br>市场买走 ${d.sold} 件，收回 ${d.earned} G<br>不计开仓费、战团存取与存货估值。</p>` +
    network
  )
}
export { depotPanel }
