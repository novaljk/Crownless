import { points, towns } from './map.js'
import { goods } from './market.js'
import { spoilsOffer, cargoList } from './spoils.js'
import { convoyOrders, regroupAtGate } from './cover.js'
import { coverRisk } from './exposure.js'
import { convoyPlan } from './convoy.js'
const stance = { adaptive: '应变', press: '求胜', avoid: '避战', attack: '强攻', guard: '防守' }
function tactic(p) {
  if (p.outcome === 'unavailable') return '无法出战'
  const move =
    p.tactic === 'line'
      ? '列阵'
      : p.tactic === 'screen'
        ? '掩护'
        : p.skill === 'raid'
          ? '突袭'
          : p.skill === 'rotate'
            ? '轮护'
            : stance[p.stance]
  const wounds = [p.opening?.injury, p.injury].filter(Boolean)
  return `${move} ${p.strength}∶${p.enemy} ${{ win: '胜', loss: '败', escape: '脱离', unavailable: '无法出战' }[p.outcome]} · ${wounds.length ? '伤休 ' + wounds.join('、') + ' 日' : '无伤'}${p.tactic ? ' · 用 1 次器械' : ''}`
}
function valueLabel(c) {
  return c.items.length ? `${cargoList(c.items)} · 基价 ${c.value} G` : '无可劫货物'
}
function protectOptions(a, btn) {
  return `<div class="chips convoy-switch">${Object.entries(convoyOrders)
    .map(([k, v]) => btn(v, 'convoy', k, k === (a.convoy ?? 'off') ? 'active' : ''))
    .join('')}</div>`
}
function convoyPanel(a, btn, gate = false) {
  return `<div class="convoy"><h3>持续护货 · ${convoyOrders[a.convoy ?? 'off']}</h3>
 ${protectOptions(a, btn)}
 <p>随车、巡路或值守时，若商车将落败，按匪队能劫走的货物基价判断。原令不能赢而求胜能赢才变招，可能受伤。战后恢复原姿态。</p>
 ${
   gate
     ? `<div class="sub"><b>${a.regroup ? '出镇等护卫 · 最多两刻' : '不等，直接出发'}</b>${btn(a.regroup ? '改为不等' : '出镇等护卫', 'regroup', '', a.regroup ? 'active' : '')}</div>
 <p>新货装好后，若本团两刻内能赶到或结束休战，商队可在原镇等候。等待不付费，也可能错过买家。</p>
 <div class="sub"><b>${a.stayLoaded ? '载货先护车' : '优先变卖缴获'}</b>${btn(a.stayLoaded ? '改为优先变卖' : '改为载货先护车', 'stayLoaded', '', a.stayLoaded ? 'active' : '')}</div>
 <p>选择先护车，商车清空后再去变卖缴获。期间占用本团载重，战败也可能被抢走。</p>`
     : ''
 }</div>`
}
function forecastCover(w, a, row) {
  const cart = w.actors.find((x) => x.id === row.merchant)
  const b = w.actors.find((x) => x.id === row.enemy)
  const risk = coverRisk(w, a, cart, b, w.tick + row.eta)
  const test = convoyPlan(a, b, row.pos, risk)
  return { ...test, ...risk, enemy: b.name }
}
function riskText(w, a, row) {
  const c = forecastCover(w, a, row)
  return `<div class="cargo-risk">若失守 · ${valueLabel(c)}<br>原令 ${tactic(c.regular)}${c.regular.outcome !== 'win' ? '<br>若求胜 · ' + tactic(c.rescue) : ''}<br>${c.reason}</div>`
}
function warningCover(w, a, rows, btn, sale = false) {
  if (!['patrol', 'escort', 'contract', 'watch'].includes(a.mode)) return ''
  const isEscort = a.mode === 'escort'
  const priority = rows.find(
    (r) => r.merchant === a.coverOnce?.id && r.enemy === a.coverOnce.enemy && r.eta === 1,
  )
  const row =
    priority ??
    rows.find(
      (x) =>
        x.eta === 1 &&
        (!isEscort || x.merchant === a.job.id) &&
        (!x.reason ||
          x.reason === '预计无法取胜' ||
          (a.shift?.pos === x.pos && x.reason === '本团正在值守')),
    )
  if (!row) return ''
  const c = forecastCover(w, a, row)
  if (!c.items.length || c.regular.outcome === 'win') return ''
  const cart = w.actors.find((x) => x.id === c.id)
  if (isEscort && (cart.pos !== a.pos || regroupAtGate(w, a, cart))) return ''
  const once = c.once
    ? btn('取消单次护货', 'coverOnce')
    : !(sale && !a.stayLoaded) && !c.commit && c.rescue.outcome === 'win'
      ? btn('仅下刻护这车', 'coverOnce', [c.id, row.enemy, w.tick + 1].join(':'), 'gold')
      : ''
  return `<div class="convoy-risk"><b>${c.name}下刻可能失货 · ${valueLabel(c)}</b><br>
 ${btn('定位 · ' + points[row.pos].name + ' ›', 'loc', row.pos)} 若遇${c.enemy} · 原令 ${tactic(c.regular)}<br>
 改求胜 ${tactic(c.rescue)}
 <div class="muted">${sale && !a.stayLoaded ? '优先变卖期间不能拦敌，可先切换为载货先护车' : c.reason}。按单敌预估，改道或合击会改变结果。</div>
 ${c.once ? '<b>仅下刻有效，错过即取消</b> ' : ''}${once}
 <div>持续规则 · ${convoyOrders[a.convoy ?? 'off']}（切换会覆盖单次命令）</div>${protectOptions(a, btn)}</div>`
}
function convoyReview(c) {
  if (!c) return ''
  return `<div class="cut-orders"><strong>${c.name} · ${c.status}</strong><p>当时可劫 ${valueLabel(c)}。估值不计收入。</p>
 <div class="${c.commit ? '' : 'picked'}">原令 · ${stance[c.stance]} → ${tactic(c.regular)}</div>
 <div class="${c.commit ? 'picked' : ''}">护货 · 求胜 → ${tactic(c.rescue)}</div>
 <p>${c.once ? '单次护货' : '持续规则 · ' + convoyOrders[c.order]} · ${c.reason}。${c.commit ? '战后恢复原姿态。' : ''}${c.fee ? '随车费另结 +' + c.fee + ' G。' : ''}</p></div>`
}
function wagon(c) {
  if (!c) return ''
  const color = c.saved ? '#94dabb' : c.lost ? '#ffb08a' : '#f6cb7f'
  return `<div class="cart-strip"><svg viewBox="0 0 70 38" width="62" aria-hidden="true"><g stroke="#25190f" stroke-width="1.5"><path fill="#cb9245" d="M15 9H38V21H15Z"/><path stroke="#775526" d="M25 9V21M15 9L25 20M25 9L37 20"/><path d="M8 17H48L44 28H12Z" fill="#9b6531"/><path d="M46 23L65 15" stroke="#dbb471" stroke-width="4"/>${[18, 39].map((x) => `<circle cx="${x}" cy="29" r="7" fill="#ddbc7c"/><circle cx="${x}" cy="29" r="2" fill="#362519"/>`).join('')}</g>
 <path fill="${color}" stroke="#192724" stroke-width="1.4" d="M41 7L50 3L59 7V16L50 23L41 16Z"/>
 <path fill="none" stroke="#233434" stroke-width="2.5" d="${c.saved ? 'M45 12L49 16L55 9' : c.lost ? 'M46 9L54 17M54 9L46 17' : 'M46 13H54'}"/></svg>
 <span style="color:${color}">${c.name} · ${c.commit ? (c.once ? '单次护货' : '持续护货') + ' · 临时求胜' : '按原令'}<br>${c.status}</span></div>`
}
function saleWarning(w, a, btn) {
  if (a.mode !== 'escort' || !a.salvage || a.errand || a.pending || a.breakaway || a.stall) return ''
  const m = w.actors.find((x) => x.id === a.job.id)
  if (!m || !Object.values(m.cargo).some(Boolean)) return ''
  const deal = spoilsOffer(w, a)
  if (!deal?.loaded) return ''
  const what = goods[deal.good] + ' × ' + deal.count
  return (
    '<div class="convoy-risk">' +
    (a.stayLoaded
      ? '先护' + m.name + '，暂存缴获的' + what + '，商车空载后再找买家。'
      : '按当前报价，拟去' +
        towns[deal.to].name +
        '变卖缴获的' +
        what +
        '。变卖期间无法随车拦敌，' +
        m.name +
        '可能失货。') +
    ' ' +
    btn(a.stayLoaded ? '改为优先变卖' : '改为载货先护车', 'stayLoaded') +
    '</div>'
  )
}
export { saleWarning, convoyPanel, warningCover, convoyReview, wagon, riskText }
