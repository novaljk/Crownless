import { trafficAt } from './traffic.js'
import { rewardFor } from './bounty.js'
import { towns, roads, points, route, isWild } from './map.js'
import { groves, terrainNames, terrainAt } from './terrain.js'
import { goods } from './market.js'
const colors = { player: '#e7ac40', merchant: '#267667', guard: '#426198', raider: '#a6422a' }
function land() {
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const ranges = [
    [76, 70, 85, 60],
    [400, 39, 125, 38],
    [800, 338, 130, 85],
    [524, 457, 90, 42],
    [229, 523, 80, 48],
  ]
  let terrain = ''
  for (const [cx, cy, dx, dy] of ranges)
    for (let i = 0; i < 28; i++) {
      const x = cx + (rand() - 0.5) * dx * 2,
        y = cy + (rand() - 0.5) * dy * 2,
        r = 8 + rand() * 14
      terrain += `<g transform="translate(${x} ${y}) scale(${r / 16})" stroke="#776948" stroke-width="1.2"><path fill="#cbbb91" d="M-16 9L0 -12 17 9"/><path fill="#998961" d="M0 -12L17 9 5 4 0 7Z"/><path d="M-6 -4L0 -12 7 -3 1 -6 -2 -3Z" fill="#f6edce" stroke="none"/></g>`
    }
  for (const [cx, cy] of groves) {
    for (let i = 0; i < 40; i++) {
      const x = cx + (rand() + rand() - 1) * 73,
        y = cy + (rand() + rand() - 1) * 43
      terrain += `<path transform="translate(${x} ${y})" d="M0 3V-1H-5L0-11 5-1H0" fill="#72805a" stroke="#536842"/>`
    }
  }
  const river = 'M566 -15Q609 95 531 141T501 284 Q552 342 459 400T442 590'
  const paths = roads
    .map(([a, b]) => `M${towns[a].x} ${towns[a].y}L${towns[b].x} ${towns[b].y}`)
    .join('')
  return `<defs>
    <radialGradient id="paper"><stop stop-color="#f4e8c6"/><stop offset="1" stop-color="#d3c499"/></radialGradient>
    <filter id="grain"><feTurbulence baseFrequency=".48" numOctaves="3" seed="88" type="fractalNoise"/></filter>
    </defs>
    <rect width="900" height="570" fill="url(#paper)"/>
    <path fill="#94a375" opacity=".28" d="M0 200 Q120 110 253 181 T518 143 T900 61 V0H0ZM0 383Q146 410 203 356T436 391 T664 348 T900 298 V570 H0Z"/>
    <g opacity=".74">${terrain}</g>
    <g fill="none"><path d="${river}" stroke="#b1ae84" stroke-width="20"/><path d="${river}" stroke="#81aaa5" stroke-width="14"/><path d="${river}" stroke="#b4cfc2" stroke-width="2"/>
    <path d="M900 391Q722 314 631 350T505 360" stroke="#81aaa5" stroke-width="7"/>
    <path d="${paths}" stroke="#fae4ac" stroke-width="8"/><path d="${paths}" stroke="#826941" stroke-width="2" stroke-dasharray="6 4"/></g>
    <rect width="900" height="570" filter="url(#grain)" opacity=".2"/>
    <rect x="10" y="10" width="880" height="550" fill="none" stroke="#78643e" stroke-width="2" opacity=".46"/>
    <g transform="translate(834 63)" fill="#61593d" text-anchor="middle" font-family="Georgia"><circle r="20" stroke="currentColor" fill="none"/><path d="M0 -27L7 0 0 27 -7 0ZM-27 0L0 -6 27 0 0 6"/><path d="M0 -27L7 0H0L-7 0 0 27" fill="#f5e5b9"/><text y="-30">N</text></g>
    <g fill="#756442" font-family="SimSun,serif" font-size="17" letter-spacing="6"><text x="394" y="112">黑松谷</text><text x="623" y="188" transform="rotate(-19 623 188)">旧王大道</text><text x="32" y="536" font-size="20" font-weight="bold">冬哨边境</text></g>`
}
const base = land()
export function render(w, focus, actorId, view) {
  let chart = base
  const player = w.actors.find((a) => a.id === actorId) ?? w.actors[0]
  const pathLine = (ids, color, dashes = '') =>
    `<polyline pointer-events="none" points="${ids.map((id) => points[id].x + ',' + points[id].y).join(' ')}" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="${dashes}"/>`
  const target = player.goal ?? player.freight?.to
  if (view.dispatch) {
    const { from, to } = view.dispatch
    const collecting = player.pos !== from
    const firstLeg = view.leg?.path ?? []
    const delivery = collecting ? route(from, to) : firstLeg
    chart += `<g pointer-events="none" data-delivery="${to}">`
    if (delivery.length) chart += pathLine([from, ...delivery], '#096d62')
    if (collecting && firstLeg.length) chart += pathLine([player.pos, ...firstLeg], '#a55e0c', '8 6')
    for (const id of [from, to]) {
      const p = points[id]
      chart += `<circle cx="${p.x}" cy="${p.y}" r="23" stroke="${id === to ? '#096d62' : '#a55e0c'}" stroke-width="4" fill="none"/>`
    }
    chart += '</g>'
  } else if (player.id === 'us' && view.leg) {
    const { path, direct, action } = view.leg
    if (action !== 'direct') chart += pathLine([player.pos, ...direct], '#aa5637', '6 6')
    if (path.length)
      chart += pathLine([player.pos, ...path], action === 'detour' ? '#287260' : '#a5640e')
  } else if (target) chart += pathLine([player.pos, ...route(player.pos, target)], '#a5640e')
  for (const id of view.hazards) {
    const { x, y } = points[id]
    chart += `<circle pointer-events="none" cx="${x}" cy="${y}" r="14" fill="#b9311429" stroke="#b4341c" stroke-width="3"/>`
  }
  if (view.joint) {
    const { x, y } = points[view.joint.to]
    chart += `<g pointer-events="none" transform="translate(${x} ${y})" data-rally="${view.joint.to}"><title>敌军集结点 · ${points[view.joint.to].name}</title><path d="M-36 -10L-21 0 -36 10M36 -10L21 0 36 10" stroke="#fff3ce" stroke-width="11" fill="none"/><path d="M-36 -10L-21 0 -36 10M36 -10L21 0 36 10" stroke="#9f2d1f" stroke-width="6" fill="none"/></g>`
  }
  const step = view.joint?.step
  const prev = w.automation?.current?.lastStep
  if (step || (prev?.tick === w.tick && prev)) {
    const arrow = (from, to, color, solid) => {
      if (!to || from === to) return ''
      const a = points[from],
        b = points[to]
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
      return `<g pointer-events="none" data-step="${to}">${pathLine([from, to], color, solid ? '' : '5 7')}<path transform="translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${angle})" d="M-14 -5H1V-11L17 0 1 11V5H-14Z" fill="${color}" stroke="#fff2c7" stroke-width="2"/></g>`
    }
    if (step) {
      const from = view.joint.target.pos
      chart += arrow(from, step.direct, '#ab4327', !step.to)
      chart += arrow(from, step.to ?? step.options[0], '#006760', !!step.to)
    } else chart += arrow(prev.from, prev.to, '#006760', true)
  }
  if (view.intercept && points[view.intercept]) {
    const { x, y } = points[view.intercept]
    chart += `<g pointer-events="none" transform="translate(${x} ${y})" data-intercept="${view.intercept}"><title>预计拦截点 · ${points[view.intercept].name}</title>
    <path d="M0 -26L26 0 0 26 -26 0Z" stroke="#fff4d5" stroke-width="7" fill="none"/>
    <path d="M0 -26L26 0 0 26 -26 0Z" stroke="#006565" stroke-width="4" fill="none"/></g>`
  }
  // Show the last completed retreat for one tick. No future route is revealed.
  for (const a of w.actors) {
    const move = a.retreat
    if (!move || move.tick !== w.tick || move.from === move.to) continue
    const from = points[move.from],
      to = points[move.to]
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
    chart += `<path pointer-events="none" transform="translate(${(to.x + from.x) / 2} ${(to.y + from.y) / 2}) rotate(${angle})" d="M-16 -3H3V-9L17 0 3 9V3H-16Z" stroke="#fff2c7" stroke-width="1.5" fill="#a43418"/>`
  }
  const locations = new Set([...Object.keys(points), focus, ...w.actors.map((a) => a.pos)])
  if (isWild(player.goal)) locations.add(player.goal)
  let flags = ''
  for (const id of locations) {
    const { name, x, y } = points[id]
    const wild = isWild(id)
    const large = ['gray', 'fort', 'iron'].includes(id)
    const selected = id === focus || (wild && player.goal === id)
    const { loads, guarded } = trafficAt(w, id)
    const fill = !loads ? '#fae4b2' : guarded * 2 >= loads ? '#448c83' : '#db7d33'
    const label = towns[id]
      ? `<circle class="rim" r="${large ? 21 : 16}" fill="${selected ? '#704c22' : '#344941'}" stroke="#f4db97" stroke-width="2.5"/>
      <path fill="#ffedbc" d="${large ? 'M-12 10V-10H-8V-6H-4V-10H0V-6H4V-10H8V-6H12V10H3V4A3 3 0 0 0 -3 4V10Z' : 'M-11 -1L0 -10 11 -1H8V7H2V1H-2V7H-8V-1Z'}"/>
      <rect x="-40" y="23" width="80" height="27" fill="#fbf0cb" rx="4" stroke="#a59161"/>
      <text text-anchor="middle" fill="#302f22" font-size="18" font-weight="bold" y="43">${name}</text>`
      : `<circle class="rim" r="${loads ? 8 : 5}" stroke="#644a30" fill="${fill}" stroke-width="2"/>`
    const description = wild ? name : towns[id] ? name : name + ' · ' + terrainNames[terrainAt(id)]
    if (wild) {
      chart += `<g pointer-events="none" transform="translate(${x} ${y})"><circle r="6" fill="#994314" stroke="#fff3c8" stroke-width="2"/>${selected ? '<circle r="13" stroke="#793d16" stroke-width="2" fill="none"/><path stroke="#793d16" stroke-width="2" d="M0 -19v11 M0 8v11 M-19 0h11 M8 0h11"/>' : ''}</g>`
    } else
      chart += `<g role="button" tabindex="0" data-act="loc" data-id="${id}" aria-label="${description}" transform="translate(${x} ${y})"><title>${description}${loads ? ` · 近七日载货 ${loads} 趟，有护卫 ${guarded} 趟` : ''}</title>
      <circle r="19" fill="transparent"/>${selected ? '<circle r="26" stroke="#a8691e" stroke-width="3" fill="none"/>' : ''}${label}</g>`
    const own = w.depots?.[id]
    const rivals = Object.values(w.rivals ?? {}).filter((d) => d.to === id)
    if (own || rivals.length) {
      const warehouses = own ? [own, ...rivals] : rivals
      const summary = warehouses
        .map((d) => {
          const owner = d === own ? '本团' : (w.actors.find((b) => b.id === d.owner)?.name ?? '同行')
          return `${owner} · ${goods[d.good]} ${d.cargo[d.good]}/${d.capacity} · ${d.cash} G`
        })
        .join('，')
      const badge = own && rivals.length ? '我+' + rivals.length : own ? '我仓' : '商仓' + rivals.length
      chart += `<g role="button" tabindex="0" data-act="warehouse" data-id="${id}" aria-label="${name}货仓，${summary}" transform="translate(${x + 46} ${y - 6})"><title>${name}货仓 · ${summary}</title>
      <rect class="rim" x="-21" y="-12" width="42" height="24" rx="5" stroke="#fff0b6" stroke-width="2" fill="${own ? '#28574a' : '#714926'}"/><text text-anchor="middle" y="5" fill="#fff0b6" font-size="14">${badge}</text></g>`
    }
    const group = w.actors.filter((a) => a.pos === id)
    group.forEach((a, i) => {
      const dy = towns[id] ? -39 : y < 44 ? 25 : -24
      const loot = a.kind === 'raider' && Object.values(a.cargo).reduce((n, x) => n + x, 0)
      const moved = a.retreat?.tick === w.tick
      const order = w.bounties[a.id]
      const bounty =
        order && !(order.through <= w.tick)
          ? rewardFor(order, { id: 'us' })
            ? '赏' + order.amount
            : '追缴'
          : ''
      const badge =
        (a.shift
          ? a.shift.served + '/4'
          : loot
            ? '货' + loot
            : moved
              ? a.retreat.from === a.pos
                ? '留城'
                : '撤伏'
              : '') || bounty
      const dx = (id === 'iron-pine-1' ? -32 : 0) + (i - (group.length - 1) / 2) * 32
      const fx = Math.max(17, Math.min(883, x + dx))
      flags += `<g role="button" tabindex="0" transform="translate(${fx} ${y + dy})" data-act="entity" data-id="${a.id}" aria-label="${a.name}"><title>${a.name} · ${name}${bounty ? ' · ' + bounty : ''}</title>
      ${a.id === 'us' ? '<circle r="19" fill="#362918" stroke="#ffe7a1" stroke-width="2"/>' : ''}
      <path class="rim" d="M-14 -15H14V7L0 17 -14 7Z" fill="${colors[a.kind]}" stroke="#fff2c7" stroke-width="2"/>
      ${badge ? `<rect x="-15" y="-29" width="30" height="15" rx="4" fill="#233836" stroke="#ffde8b"/><text fill="#ffde8b" font-size="12" text-anchor="middle" y="-18">${badge}</text>` : ''}
      <text y="6" font-size="16" font-weight="bold" fill="${a.id === 'us' ? '#352814' : 'white'}" text-anchor="middle">${a.id === 'us' ? '我' : a.name[0]}</text></g>`
    })
  }
  return `<svg viewBox="0 0 900 570" xmlns="http://www.w3.org/2000/svg" aria-label="冬哨边境地图">${chart}${flags}</svg>`
}
