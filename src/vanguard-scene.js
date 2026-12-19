const escape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const ink = '#252c30'
const body = {
  guard:
    '<path fill="#aebdc3" d="M-9-31Q-9-44 2-43Q10-42 10-34H4V-29H2V-34H-5V-28H-9Z"/><path d="M-6-37H8" stroke="#f6e3af"/>',
  scout: '<path fill="#364e43" d="M-12-24L-10-39L-2-45Q6-44 10-36L1-37L-4-29L0-24Z"/>',
  porter:
    '<path fill="#aa7741" d="M-10-35L-7-41H6L11-35Z"/><rect x="-14" y="-27" width="10" height="19" rx="3" fill="#976139"/>',
  leader: '<path fill="#f4bf58" d="M-10-35L-11-44L-5-40L0-47L5-40L10-44V-35Z"/>',
}
const arms = {
  guard:
    '<path d="M-6-15L22-23" stroke="#624524" stroke-width="3"/><path fill="#fdf4d5" d="M17-24L27-25L18-20Z"/><path fill="currentColor" stroke="#fbdf96" stroke-width="2" d="M-3-25H12V-13L5-6L-3-12Z"/><path d="M4-22V-12M0-18H9" stroke="#ffedc0" stroke-width="2"/>',
  scout:
    '<path d="M9-38Q26-23 11-8" fill="none" stroke="#9c6229" stroke-width="3"/><path d="M9-38L-4-21L11-8M-5-21L26-24" fill="none"/><path d="M21-26L27-24L21-21Z" fill="#fff1be"/>',
  leader:
    '<path fill="#f3f5da" d="M8-17L27-26L23-20L10-14Z"/><path d="M5-20L12-11" stroke-width="3" stroke="#f2c164"/>',
  porter: '<path d="M2-17L24-24" stroke="#825631" stroke-width="4"/>',
}

function fighter(u, wounded) {
  return `<g class="vg-unit" data-slot="${u.slot}" ${u.support ? 'color="#ce7828"' : ''} stroke="${ink}" stroke-linejoin="round" stroke-width="1.4">
  <title>${u.tag}${escape(u.name)}${wounded ? '伤休' + wounded + '日' : ''}</title>
  <ellipse cy="1" rx="13" ry="2.5" fill="#372f23" opacity=".32" stroke="none"/>
  ${u.decisive ? '<ellipse rx="16" ry="4" fill="#ffc559" stroke="#6a4e23"/>' : ''}
  <g class="${wounded ? 'vg-hurt' : ''}">
  <path d="M-7 0L-2-14L5-10L9 0" fill="none" stroke-width="6"/>
  <path fill="currentColor" d="M-9-9L-6-26H6L9-9Z"/>
  <path d="M-5-24L3-18L12-21" fill="none" stroke-width="4"/>
  <circle cy="-32" r="8" fill="#ecbd88"/><circle cx="5" cy="-32" r="1.3" stroke="none" fill="${ink}"/>
  ${body[u.role]}${arms[u.role]}</g>
  ${wounded ? '<g class="vg-mark"><circle cy="-37" r="9" fill="#a22f27" stroke="#fff8db"/><path d="M0-42V-32M-5-37H5" stroke="white" stroke-width="3"/></g>' : ''}</g>`
}

function side(red, contents) {
  return `<g color="${red ? '#bd4931' : '#116c6b'}" transform="translate(${red ? 360 : 0} 0) scale(${red ? -1 : 1} 1)">${contents}</g>`
}

function duel(u, red, result, injury) {
  const motion = injury
    ? 'wounded'
    : result === 'tie'
      ? 'even'
      : (result === 'win') !== red
        ? 'push'
        : 'yield'
  return side(
    red,
    `<g transform="translate(153 74)"><g class="vg-lead vg-${motion}">${fighter(u, injury)}</g></g>`,
  )
}

function troops(units, red, outcome, rows, scale) {
  const motion = (outcome === 'win') !== red ? 'press' : 'back'
  // A silhouette spans -14..27. Keep distinct lanes, and let tips meet only at x=180.
  const figures = units
    .map((u, i) => {
      const x = -43 * Math.floor(i / rows)
      const y = rows === 2 && i % 2 ? -54 : 0
      return `<g transform="translate(${x} ${y})">${fighter(u, u.hurt)}</g>`
    })
    .join('')
  return side(
    red,
    `<g transform="translate(${180 - 27 * scale} 136)"><g class="vg-rank vg-${motion}"><g transform="scale(${scale})">${figures}</g></g></g>`,
  )
}

function mainStage(left, right, outcome) {
  if (outcome === 'escape')
    return `<g class="vg-retreat" fill="#145b57">
      <path d="M64 112L86 99V107H140V117H86V125Z"/>
      <text x="158" y="117" font-weight="bold" font-size="16">我方撤离 · 未接战</text>
    </g>`
  const size = Math.max(left.length, right.length)
  const rows = size > 4 ? 2 : 1
  const columns = Math.ceil(size / rows)
  const scale = Math.min(rows === 2 ? 0.5 : 1, 133 / (42 + 43 * (columns - 1)))
  return (
    troops(left, false, outcome, rows, scale) +
    troops(right, true, outcome, rows, scale) +
    contact(136 - 24 * scale)
  )
}

function contact(y) {
  return `<g transform="translate(180 ${y})"><path class="vg-impact" d="M0-12V-5M-8-9L-4-4M8-9L4-4M0 4V10" stroke="#fff7bc" stroke-width="3" stroke-linecap="round"/></g>`
}

function backdrop(terrain) {
  if (terrain === 'woods')
    return Array.from(
      { length: 15 },
      (_, i) => `<path d="M${i * 26 - 13} 64l13 -${26 + (i % 3) * 7} 13 ${26 + (i % 3) * 7}Z"/>`,
    ).join('')
  return terrain === 'pass'
    ? '<path d="M0 29L32 52L75 31L139 65H0ZM360 27L300 47L283 36L222 65H360Z"/>'
    : '<path d="M0 42Q68 41 173 65Q284 33 360 51V67H0Z"/>'
}

function caption(y, left, middle, right) {
  return `<g transform="translate(0 ${y})" fill="#fff7db" font-size="14" font-weight="bold">
  <rect width="360" height="24" fill="#263634"/><path fill="#155e5b" d="M0 0H98L90 24H0Z"/>
  <path fill="#963d2c" d="M360 0H262L270 24H360Z"/>
  <text x="7" y="17">${escape(left)}</text><text x="180" y="17" text-anchor="middle">${escape(middle)}</text>
  <text x="353" y="17" text-anchor="end">${escape(right)}</text></g>`
}

function lineLabel(units, prefix) {
  const wounded = units.filter((u) => u.hurt)
  if (!wounded.length) return prefix + '方 ' + units.length + ' 人'
  return wounded.length === 1
    ? wounded[0].tag + wounded[0].name.slice(0, 2) + '伤' + wounded[0].hurt + '日'
    : prefix + '方 ' + wounded.length + ' 人伤'
}

// Index before filtering. A lead may have retired and a detached soldier
// still owns a place in the saved roster. Relief fighters keep column order.
function roster(side, prefix) {
  let relief = 0
  return side.ranks.map((u, index) => {
    const slot = u.support ? '援' + ++relief : String(index + 1)
    return { ...u, slot, tag: u.support ? slot : prefix + slot }
  })
}

export function vanguardScene(r, animate) {
  const o = r.opening
  const us = roster(r.us, '我')
  const them = roster(r.them, '敌')
  const left = us.filter((u) => u.main)
  const right = them.filter((u) => u.main)
  const { outcome, strength, enemy } = r.plan
  const verdict =
    outcome === 'escape' ? '主阵脱离' : `主阵${outcome === 'win' ? '胜' : '败'}  ${strength} : ${enemy}`
  const main = `<g class="vg-main">${mainStage(left, right, outcome)}</g>
  ${caption(142, outcome === 'escape' ? '我方' : lineLabel(left, '我'), verdict, outcome === 'escape' ? '敌方' : lineLabel(right, '敌'))}`
  const cls = 'vg-scene' + (animate ? ' vg-play' : '')
  if (!o?.result)
    return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls} vg-only" viewBox="0 82 360 84" role="img" aria-label="${verdict}">
    <rect y="82" width="360" height="84" fill="#c8b387"/>${main}</svg>`
  const lead = us[o.lead]
  const rival = them[o.rival]
  const effect = o.injury
    ? '伤退 ' + o.injury + ' 日'
    : o.result === 'tie'
      ? '相持'
      : o.result === 'win'
        ? '抢先 +' + o.bonus
        : '受阻 −' + Math.abs(o.bonus)
  const label = `${r.us.name}对${r.them.name}，${lead.tag}${lead.name}对${rival.tag}${rival.name}，${o.reason}。${verdict}`
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 360 166" role="img" aria-label="${escape(label)}">
  <title>${escape(label)}</title>
  <rect width="360" height="166" fill="#e0c597"/><circle cx="180" cy="47" r="16" fill="#fff1bb"/>
  <g fill="#687960" opacity=".65">${backdrop(o.terrain)}</g>
  <path fill="#9d915f" d="M0 61Q180 69 360 61V82H0Z"/><path fill="#c8b387" d="M0 82H360V142H0Z"/>
  <path stroke="#f4dfb0" d="M0 82H360M180 88V137" stroke-dasharray="5 4"/>
  <g class="vg-first">${duel(lead, false, o.result, o.injury)}${duel(rival, true, o.result, 0)}${contact(50)}</g>
  ${caption(0, lead.tag + lead.name.slice(0, 3) + ' ' + o.left, '前哨 · ' + effect, o.right + ' ' + rival.tag + rival.name.slice(0, 3))}
  ${main}</svg>`
}
