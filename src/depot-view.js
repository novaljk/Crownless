import { towns, route } from './map.js'
import { goods, quote } from './market.js'
import { opening, depotIssue, available as remaining } from './depot.js'
import { reviewTick } from './invest.js'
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
  const volume = remaining(d)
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
        const amount = deal?.to === to && deal.good === g ? (deal.allocations?.us ?? 0) : 0
        return `<div class="sub">${btn(a.name, 'entity', a.id)}<span>载 ${a.cargo[g]} · 预计入仓 ${amount} · 距 ${route(a.pos, to).length} 步</span></div>`
      })
      .join('')}
    <p>商队到城后逐件比价，同价先卖给市场。每晚按市价卖到低于底价，收入留仓。</p>
    <p>市场现货 ${m.stock[g]} / ${m.target[g]} · ${canSell ? '现收 ' + sell + ' G' : '暂不收货'} · 最高 ${highest} G</p>
    </div>`
}

function rivalPanel(w, a, d, btn) {
  const { owner, to, good, bid, floor, cash, capacity } = d
  const name = w.actors.find((b) => b.id === owner)?.name ?? '同行'
  const stock = d.cargo[good]
  const room = capacity - stock
  const volume = remaining(d)
  const count = Math.min(a.cargo[good], volume)
  const price = bid ? `每件收 ${bid} G` : '停收'
  const market = w.markets[to]
  const { sell } = quote(market, good)
  const publicBid = market.stock[good] < market.target[good] && market.cash >= sell
  const reason = !bid ? '已停收' : !room ? '仓满' : !volume ? '仓款不足' : ''
  const eta = reviewTick(d) - w.tick
  const offer = volume && a.pos !== to ? proposal(w, a, { to, good, privateSale: true }) : null
  const delivery = offer?.allocations?.[owner]
    ? `<p>${offer.loaded ? '携货出发' : towns[offer.from].name + '取货'}，预计 ${offer.length} 刻，${offer.count} 件中约 ${offer.allocations[owner]} 件卖给这家。到站再比价。${offer.length > eta ? '途中可能调价。' : ''}</p>${btn('向这座城送货', 'supply', to + ':' + good + ':private', 'wide')}`
    : ''
  const sale =
    count && a.pos === to
      ? btn(
          `卖给${name} × ${count} · ${count * bid} G`,
          'sellRival',
          [owner, to, good, count, bid].join(':'),
          'gold wide',
        )
      : ''
  return `<div class="card">
    <div class="sub"><h3>${name} · ${goods[good]}仓</h3><strong>${price}</strong></div>
    <p>库存 ${stock} / ${capacity} · 仓款 ${cash} G · 还能收 ${volume} 件${reason ? '（' + reason + '）' : ''}</p>
    <p>本期进 ${d.bought - (d.lastBought ?? 0)} 件 · 售 ${d.sold - (d.lastSold ?? 0)} 件 · ${eta} 刻后复核报价</p>
    <p>本团携带 ${a.cargo[good]} 件 · 市场${publicBid ? '首件收 ' + sell + ' G' : '暂不收货'}<br>
    ${floor ? '同行向本地市场出售的底价为 ' + floor + ' G。' : '同行暂停向市场出售。'}${d.fromPlayer ? '已向本团收货 ' + d.fromPlayer + ' 件，支付 ' + d.paidPlayer + ' G。' : ''}</p>
    ${sale}${delivery}
  </div>`
}

function depotPanel(w, a, to, choice, btn) {
  const d = w.depots?.[to],
    town = towns[to].name
  const good = d?.good ?? choice
  const at = a.pos === to
  const branches = Object.keys(w.depots ?? {})
  const rivals = Object.values(w.rivals ?? {})
  const local = rivals.filter((x) => x.to === to).sort((x, y) => y.bid - x.bid)
  const location = select(
    'depotTown',
    Object.fromEntries(
      Object.entries(towns).map(([k, t]) => [
        k,
        t.name +
          (w.depots?.[k] ? ' · ' + goods[w.depots[k].good] + '仓' : '') +
          (rivals.some((x) => x.to === k) ? ' · 同行' : ''),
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
  const offers = local.length
    ? `<h3>同行收货</h3>${local.map((x) => rivalPanel(w, a, x, btn)).join('')}
      <p>同行仓只收货，不向战团零售。${at ? '交易用一刻，替换原命令。' : '到场后可出售，途中报价和收货量可能改变。'}</p>`
    : ''
  const header = `<div class="sub"><h1>${town}货仓</h1>${at ? btn('查看市场', 'loc', to) : btn('前往 · ' + route(a.pos, to).length + ' 步', 'go', to, 'gold')}</div>
    <label>所在聚落${location}</label>
    ${offers}
    <h3>${d ? '本团货仓' : '本团开仓'}</h3>
    <label>经营货种${select('depotGood', goods, good, !!d?.cargo[good])}</label>`
  const other = branches
    .filter((id) => id !== to)
    .map((id) => {
      const x = w.depots[id]
      return `<div class="row"><span>${towns[id].name} · ${goods[x.good]} × ${x.cargo[x.good]}</span><strong>${x.cash} G</strong>${btn('查看', 'warehouse', id)}</div>`
    })
    .join('')
  const outside = rivals
    .filter((x) => x.to !== to)
    .map((x) => {
      const name = w.actors.find((b) => b.id === x.owner)?.name ?? '同行'
      const volume = remaining(x)
      return `<div class="row"><span>${towns[x.to].name} · ${name}<br>${goods[x.good]} · ${volume ? x.bid + ' G × ' + volume : '暂不收货'}</span>${btn('查看', 'warehouse', x.to)}</div>`
    })
    .join('')
  const network =
    (outside ? '<h3>外地同行仓</h3>' + outside : '') + (other ? '<h3>本团其他货仓</h3>' + other : '')
  if (!d) {
    const m = w.markets[to]
    const days = Math.floor((a.cash - opening) / a.units.length)
    return (
      header +
      `<div class="card"><h3>商队送货，本地寄卖</h3>
      <p>${town}现有${goods[good]} ${m.stock[good]} / ${m.target[good]} 件。近七日缺 ${m.history?.reduce((n, v) => n + v.shortage[good], 0) ?? 0} 件。</p>
      <p>本团每城可开一仓，放 8 件同类货。可以自己运来，也可以留下收货款，让商队来送。离开后可远程调价。</p>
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
