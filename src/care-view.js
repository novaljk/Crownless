import { carePolicies, careCaps, treatmentQuote } from './care.js'
import { attackBonus, stats, afterNight } from './company.js'
// Use the coming night, including days on which the player has already
// worked. Project the current injuries only, without guessing future attacks.
function recoveryNight(w, a, rest) {
  const today = Math.floor(w.tick / 4) + 1
  let last = null
  for (const u of a.units) {
    if (!u.wounded) continue
    const nights = Math.ceil(afterNight(u, rest && !a.busy, today) / (rest ? 2 : 1))
    last = Math.max(last ?? 0, today + nights)
  }
  return last
}
function carePanel(w, a, btn, detail = false) {
  const wounded = stats(a).wounded
  const policy = a.care ?? 'continue'
  if (!detail && !wounded) return ''
  const resting = recoveryNight(w, a, true)
  const active = recoveryNight(w, a, false)
  const nights = !wounded
    ? ''
    : resting === active
      ? `<p>不添新伤、不用药时，休养或出勤都预计在第 ${active} 日夜末全员归队。</p>`
      : `<p>预计全员归队 · 就地休整第 ${resting} 日夜末，连续出勤第 ${active} 日夜末。未计新伤与用药。</p>`
  const chips = `<div class="chips">${Object.entries(carePolicies)
    .map(([k, v]) => btn(v, 'care', k, policy === k ? 'active' : ''))
    .join('')}</div>`
  const title = `<div class="sub"><h3>伤员 ${wounded} 人 · 强攻 +${attackBonus(a)}</h3>${detail ? '' : btn('买药与限价', 'tab', 'team')}</div>`
  if (!detail) return `<div class="card">${title}${chips}${nights}</div>`
  const t = w.totals
  const { price, reason } = treatmentQuote(w, a)
  const quote = treatmentQuote({ ...w, tick: w.tick + 1 }, a, true)
  return `<div class="card">${title}${chips}${nights}
 <p>新伤当夜不恢复，此后每夜恢复 1 日伤期，整日休养恢复 2 日。每名就绪脚夫照顾一名伤员，人手不足时强攻只加 1 点。</p>
 <p>跑商、巡路、护送或守路时空载可暂停，痊愈后自动继续。先完成保供、守约和筹饷。野外仍会遇袭，休养时不护车、不接班。</p>
 ${btn(reason || `买一份草药治疗 · ${price} G`, 'treat', a.pos, 'wide gold', !!reason)}
 <p>镇内购药花一刻，治好伤期最长的一人，保留随身货物。手动治疗结束当前安排。</p>
 <h3>休养时自动买药 · 每份限价</h3>
 <div class="chips">${careCaps.map((n) => btn(n ? `≤${n} G` : '关闭', 'careMax', n, (a.careMax ?? 0) === n ? 'active' : '')).join('')}</div>
 <p>${a.careMax && wounded ? (quote.reason ? '暂不购买 · ' + quote.reason : `当地报价 ${price} G`) + '。' : ''}自动采购保留六日薪。照常行动时不买，镇内买不到就休养。</p>
 <p>带伤交战 ${t.woundedFights ?? 0} 场 · 其中败 ${t.woundedLosses ?? 0} 场<br>自动休养含返镇 ${t.careTicks ?? 0} 刻 · 用药 ${t.treatments ?? 0} 份，花 ${t.herbSpent ?? 0} G</p></div>`
}
export { recoveryNight, carePanel }
