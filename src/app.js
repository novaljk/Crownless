import { createWorld, tick, command, proposal, requests, modes } from './world.js'
import { towns, points, route } from './map.js'
import { render } from './chart.js'
import { stats, roles, maxUnits } from './company.js'
import { goods, quote } from './market.js'
import { createClock, configure, sync } from './clock.js'

const el = (id) => document.getElementById(id)
const key = 'crownless-world-v1'
const names = { plan: '指挥', market: '市场', team: '队伍', actors: '追踪' }
const goodIds = Object.keys(goods)
const load = (a) => Object.values(a.cargo).reduce((n, v) => n + v, 0)
let w,
  clock,
  selected = 'gray',
  focus = 'us',
  tab = 'plan',
  personal = false,
  following = true
let offline = '',
  readError = false,
  catchingUp = false
const p = () => w.actors[0]
function btn(label, act, id = '', css = '', disabled = false) {
  return `<button data-act="${act}" data-id="${id}" class="${css}" ${disabled ? 'disabled' : ''}>${label}</button>`
}
function time(t) {
  return `第 ${Math.floor(t / 4) + 1} 日 · ${['晨', '午', '暮', '夜'][t % 4]}`
}
function state(a) {
  if (a.pending) return '准备交易或招募'
  if (a.recovering) return '补充军饷'
  if (a.mode === 'move') return '前往' + points[a.goal].name
  if (a.mode === 'escort') return '护送' + w.actors.find((b) => b.id === a.job.id).name
  if (a.mode === 'hunt') return '追踪' + w.actors.find((b) => b.id === a.job.id).name
  if (a.mode === 'supply') return '运' + goods[a.job.good] + '至' + towns[a.job.to].name
  return modes[a.mode] ?? '伺机劫掠'
}
function plan(a) {
  const deal = proposal(w, a, a.mode === 'supply' ? a.job : null)
  const stance = {
    guard: '同等战力可守胜，败方一人受伤。',
    attack: '战力加 2，取胜也有一人受伤。',
    avoid: '斥候更多或战力高出 3 可绕过，否则减 1 迎战。',
  }
  return `<div class="sub"><h1>${state(a)}</h1>${btn('定位本团', 'entity', 'us')}</div>
    <p>点城镇查看行情，点旗帜追踪或护送。每四刻结算薪饷。</p>
    <div class="grid">${['trade', 'patrol', 'work', 'rest'].map((m) => btn(modes[m], 'mode', m, a.mode === m ? 'active' : '')).join('')}</div>
    <h3>途中遭遇</h3><div class="chips">${['guard', 'attack', 'avoid'].map((s, i) => btn(['防守', '强攻', '避战'][i], 'stance', s, a.stance === s ? 'active' : '')).join('')}</div><p>${stance[a.stance]}</p>
    <div class="card"><h3>${load(a) ? '寻找买家' : '当前可做的生意'}</h3>
    ${
      deal
        ? `<h2>${points[deal.from].name} → ${towns[deal.to].name}</h2>
    <p>${goods[deal.good]} × ${deal.count}　约 ${deal.length} 刻<br>${deal.loaded ? '预计收款 ' + deal.revenue : '进货 ' + deal.cost + '　预计毛利 ' + (deal.revenue - deal.cost)} G · 到站按现价成交</p>
    ${btn('只跑这一趟', 'supply', deal.to + ':' + deal.good, 'wide gold')}`
        : '<p>暂时没有合算的去处。理货每天一班，市场付 5 G。</p>'
    }</div>
    <p>${a.recovering ? '钱够六天薪饷后恢复原命令。' : '暂停时选好命令，按继续或走一刻。小队不足四日薪饷时可回城理货。'}</p>`
}
function market(a) {
  const m = w.markets[selected],
    at = a.pos === selected
  const title = `<div class="sub"><h1>${points[selected].name}</h1>${at ? '<strong>本团在此</strong>' : btn('前往 · ' + route(a.pos, selected).length + ' 刻', 'go', selected, 'gold')}</div>`
  if (!m) return title + `<p>这里是道路上的一个路点。可以在此等候，或追踪经过的旗帜。</p>${nearby(a)}`
  return (
    title +
    `<p>现钱 ${m.cash} G · ${at ? '每次手动交易花一刻，替换原命令。' : '需到场才能交易。可指定一种货物送来。'}</p>
  <table><thead><tr><th>货品</th><th>现 / 需</th><th>携带</th><th>买入</th><th>卖出</th></tr></thead><tbody>
  ${goodIds
    .map((g) => {
      const { buy, sell } = quote(m, g)
      const wanted = m.stock[g] < m.target[g] && m.cash >= sell
      return `<tr><td>${goods[g]}</td><td class="${wanted ? 'good' : ''}">${m.stock[g]} / ${m.target[g]}</td><td>${a.cargo[g]}</td><td>${at ? btn(buy, 'buy', g, '', !m.stock[g] || buy > a.cash || load(a) >= a.capacity) : m.stock[g] ? buy : '—'}</td><td>${at ? btn(wanted ? sell : '—', 'sell', g, '', !wanted || !a.cargo[g]) : wanted ? sell : '—'}</td></tr>`
    })
    .join('')}</tbody></table>
  <h3>补货请求 · 按交付时成交</h3>
  ${
    requests(w)
      .filter((r) => r.to === selected)
      .map((r) => {
        const offer = proposal(w, a, r)
        return `<div class="row"><span>${goods[r.good]} 缺 ${r.gap}　${offer ? (offer.loaded ? '随身带货' : towns[offer.from].name + '取货') : '暂无货路'}</span>${btn('送货', 'supply', selected + ':' + r.good, '', !offer)}</div>`
      })
      .join('') || '<p>没有出得起钱的买家。</p>'
  }
  ${
    m.last
      ? `<p>昨日实耗 ${
          goodIds
            .map((g) => (m.last.consumed[g] ? goods[g] + ' × ' + m.last.consumed[g] : ''))
            .filter(Boolean)
            .join('、') || '无'
        }${selected === 'iron' ? ' · 锻造工具 ' + m.last.forged + ' 件' : ''}</p>`
      : ''
  }`
  )
}
function team(a) {
  const s = stats(a)
  return `<div class="sub"><h1>无冠战团</h1><strong>士气 ${s.morale} / 3</strong></div>
  <p>在册 ${a.units.length} 人，能出战 ${s.ready} 人。参战 3、10、25 次各加 1 战力。</p>
  <table><tr><th>成员</th><th>参战</th><th>状态</th><th></th></tr>${a.units.map((u, i) => `<tr><td>${u.name}</td><td>${u.xp}</td><td class="${u.wounded ? 'bad' : 'good'}">${u.wounded ? '伤休 ' + u.wounded + ' 日' : '就绪'}</td><td>${i ? btn('遣散', 'dismiss', i, '', !!u.wounded || !towns[a.pos] || load(a) > a.capacity - roles[u.role].capacity) : ''}</td></tr>`).join('')}</table>
  <h3>当地招募 · 每人日薪 1 G</h3>
  ${Object.entries(roles)
    .map(
      ([k, r]) =>
        `<div class="row"><span>${r.name} · 战力 +${r.power} ${r.capacity ? '运力 +' + r.capacity : k === 'scout' ? '侦察 +1' : ''}</span>${btn(r.price + ' G　招募', 'recruit', k, '', !towns[a.pos] || a.cash < r.price || a.units.length >= maxUnits)}</div>`,
    )
    .join('')}
  <p>${towns[a.pos] ? '招募花一刻并结束当前安排。新日薪 ' + (s.wage + 1) + ' G，理货每天最多 5 G。' : '需先到达城镇才能招募。'}未出勤的整日可多恢复一天伤势。</p>`
}
function nearby(a) {
  return w.actors
    .filter((b) => b.pos === selected && b.id !== a.id)
    .map((b) => btn(b.name, 'entity', b.id))
    .join(' ')
}
function actors(a) {
  const b = w.actors.find((v) => v.id === focus) ?? a
  return (
    `<h1>路上的旗帜</h1><p>商旅寻找价差，巡卫追讨悬赏，敌队会拦截路上的战团。城内安全。</p>` +
    w.actors
      .map(
        (
          o,
        ) => `<div class="row"><span class="${o.kind === 'raider' ? 'bad' : ''}">${o.name}<br><span class="muted">${points[o.pos].name} · 战力 ${stats(o).power}</span></span>
    ${btn(w.bounties[o.id] ? '赏 ' + w.bounties[o.id].amount + ' G' : '查看', 'entity', o.id, b.id === o.id ? 'active' : '')}</div>`,
      )
      .join('') +
    `<div class="card"><h2>${b.name}</h2><p>${state(b)} · 载货 ${load(b)}/${b.capacity} · 斥候 ${stats(b).scouts}</p>
    ${b.id === 'us' ? btn('指挥本团', 'tab', 'plan') : btn('追至接触', 'hunt', b.id, 'gold')} ${b.kind === 'merchant' ? btn('随队护商', 'escort', b.id) + '<p>追上后同路，商队有货且付得起时每步支付 2 G。遇袭由你先迎战。</p>' : ''}</div>`
  )
}
function draw() {
  const a = p(),
    s = stats(a)
  if (tab === 'actors') selected = w.actors.find((b) => b.id === focus).pos
  else if (following) selected = a.pos
  el('date').innerHTML = `${time(w.tick)}　<span>${clock.running ? '行进中' : '已暂停'}</span>`
  el('run').textContent = clock.running ? 'Ⅱ 暂停' : '▶ 继续'
  el('speed').value = clock.ms
  el('status').innerHTML = [
    ['所在位置', points[a.pos].name.split(' ·')[0]],
    ['资金', a.cash + ' G'],
    ['每日薪饷', s.wage + ' G'],
    ['战力', s.power],
    ['可出战', s.ready + ' / ' + a.units.length],
    ['货舱', load(a) + ' / ' + a.capacity],
  ]
    .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`)
    .join('')
  el('chart').innerHTML = render(w, selected)
  el('tabs').innerHTML = Object.entries(names)
    .map(([k, v]) => btn(v, 'tab', k, k === tab ? 'on' : ''))
    .join('')
  el('panel').innerHTML = { plan, team, actors, market }[tab](a)
  el('filter').textContent = personal ? '查看全境' : '只看本团'
  el('journal').innerHTML =
    w.log
      .filter((l) => !personal || l.personal)
      .map(
        (l) =>
          `<div class="${l.personal ? 'good' : ''}"><time>${time(Math.max(0, l.tick - 1))}</time>${l.text}</div>`,
      )
      .join('') || '<p>选择持续命令或地图上的目的地。世界会记录每一笔交易和交锋。</p>'
  el('supply').innerHTML = goodIds
    .map((g) => {
      const m = Object.values(w.markets)
      const stock = m.reduce((n, v) => n + Math.min(v.stock[g], v.target[g]), 0)
      const need = m.reduce((n, v) => n + v.target[g], 0)
      return `<div class="sub muted">${goods[g]}<span>${stock} / ${need}</span></div><div class="meter"><i style="width:${(100 * stock) / need}%"></i></div>`
    })
    .join('')
}
function save() {
  if (readError || catchingUp) return
  try {
    localStorage.setItem(key, JSON.stringify({ world: w, clock }))
    el('saved').textContent = offline + '本机已保存 · 关闭后依原速度推进，单次最多 72 小时'
  } catch {
    el('saved').textContent = '本机存档不可用，关闭页面会丢失进度。'
  }
}
function runTick() {
  tick(w)
}
async function update() {
  if (catchingUp) return
  let count = 0
  sync(clock, Date.now(), () => count++)
  if (!count) return
  // Keep the prior snapshot intact until the entire elapsed interval is settled.
  catchingUp = true
  const cash = p().cash,
    units = w.totals.playerSales,
    wins = w.totals.playerWins
  document.body.inert = true
  for (let i = 0; i < count; i++) {
    if (count > 500 && i % 500 === 0) {
      el('date').textContent = '补算中 ' + i + ' / ' + count
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    runTick()
  }
  if (count > 1)
    offline = `离开期间经过 ${count} 刻，资金变化 ${p().cash - cash} G，交货 ${w.totals.playerSales - units} 份，获胜 ${w.totals.playerWins - wins} 次 · `
  document.body.inert = false
  catchingUp = false
  draw()
  save()
}
function start() {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const data = JSON.parse(raw)
      if (data.world.version !== 1 || !data.clock || !data.world.actors?.length) throw Error()
      w = data.world
      clock = data.clock
    }
  } catch {
    readError = true
    el('saved').textContent = '存档无法读取，已保留原数据。确认重开后才会覆盖。'
  }
  if (!w) {
    w = createWorld()
    clock = createClock(Date.now())
  }
  draw()
  update()
  save()
  el('chart').scrollLeft = (el('chart').scrollWidth - el('chart').clientWidth) / 2
  setInterval(update, 250)
  window.addEventListener('pagehide', () => {
    update()
    save()
  })
  document.addEventListener('visibilitychange', () => {
    update()
    save()
  })
  el('speed').onchange = (e) => {
    configure(clock, Date.now(), runTick, { ms: Number(e.target.value) })
    draw()
    save()
  }
  document.addEventListener('keydown', (e) => {
    const node = e.target.closest('[role=button]')
    if (node && ['Enter', ' '].includes(e.key)) {
      e.preventDefault()
      node.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  })
  document.addEventListener('click', (e) => {
    const node = e.target.closest('[data-act]')
    if (!node || catchingUp) return
    const { act, id } = node.dataset
    sync(clock, Date.now(), runTick)
    switch (act) {
      case 'run':
        configure(clock, Date.now(), runTick, { running: !clock.running })
        break
      case 'day':
      case 'step':
        configure(clock, Date.now(), runTick, { running: false })
        for (let n = 0; n < (act === 'day' ? 4 : 1); n++) runTick()
        break
      case 'reset':
        if (confirm('重开会覆盖这份本机存档。确认重新开始？')) {
          w = createWorld()
          clock = createClock(Date.now())
          tab = 'plan'
          focus = 'us'
          following = true
          offline = ''
          readError = false
        }
        break
      case 'filter':
        personal = !personal
        break
      case 'tab':
        tab = id
        if (tab !== 'market') following = true
        break
      case 'entity':
        focus = id
        tab = id === 'us' && tab !== 'actors' ? 'plan' : 'actors'
        following = id === 'us'
        break
      case 'loc':
        selected = id
        following = false
        tab = 'market'
        break
      case 'stance':
        command(w, { type: act, value: id })
        break
      case 'dismiss':
        if (confirm('确认遣散这名成员？不会退还招募费。'))
          command(w, { type: 'dismiss', id: Number(id) })
        break
      case 'recruit':
      case 'buy':
      case 'sell':
        if (act === 'recruit' || selected === p().pos) {
          if (command(w, { type: act, good: id, role: id })) runTick()
        }
        break
      default: {
        const [to, good] = id.split(':')
        const type = act === 'mode' ? id : act === 'go' ? 'move' : act
        if (command(w, { type, id, to, good })) {
          tab = 'plan'
          following = true
        }
      }
    }
    draw()
    save()
  })
}
if (navigator.locks) {
  navigator.locks.request(key, async () => {
    start()
    await new Promise((resolve) => window.addEventListener('pagehide', resolve, { once: true }))
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  el('saved').textContent = '若已在其他标签打开，请先关闭另一页。'
} else start()
