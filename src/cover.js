import { route, towns } from './map.js'
import { stats } from './company.js'
import { convoyPlan } from './convoy.js'
import { compareExposure, coverRisk } from './exposure.js'
import { onDuty } from './traffic.js'
import { flankForce } from './flank.js'

const convoyOrders = { off: '按原令', valuable: '货值满 24 G', all: '有货就护' }

// Use the actual pre-combat threat set, not yesterday's forecast. A travelling
// escort is committed to its own wagon; it can't redirect to a richer one.
function atRisk(w, d, a, b, escorted) {
  if (!d || a.kind !== 'player' || (!escorted && !onDuty(a))) return null
  const eligible = []
  for (const { cart, engaged, pairs } of d.values()) {
    if (engaged || cart.cooldown || !pairs.has(b.id) || (escorted && cart !== escorted)) continue
    eligible.push(coverRisk(w, a, cart, b, w.tick))
  }
  return eligible.find((c) => c.once) ?? eligible.sort(compareExposure)[0] ?? null
}
function decideCover(w, d, a, b, escorted, flank, pos, ally) {
  const risk = atRisk(w, d, a, b, escorted)
  if (!risk) return null
  const front = (flank && flankForce(a)) || a
  const { regular, rescue, commit, reason } = convoyPlan(front, b, pos, risk, ally, w.counter)
  return { ...risk, commit, reason, regular, rescue, order: a.convoy ?? 'off', stance: a.stance }
}
function add(t, key, n = 1) {
  t[key] = (t[key] ?? 0) + n
}
function lostContact(p, cart, target, starts, escorts, f, tick) {
  if (f?.enemy === target.enemy && f.plan.outcome === 'escape') return '本团脱离'
  if (p.haul || p.unloadedAt === tick) return '本团离队变卖缴获'
  if (p.errand) return '本团执行保供'
  if (p.rebuild) return '本团回镇补员'
  if (p.recovering) return '本团筹饷'
  if (p.tending) return '本团养伤'
  if (starts.get(cart.id) !== starts.get(p.id)) return '开刻未会合'
  if (f) return '本团另有交锋'
  return escorts.has(cart.id) ? '战后休整' : '未能随车出发'
}
function resolveCover(w, p, starts, escorts) {
  if (!p) return
  const f = w.battles?.[0]?.tick === w.tick ? w.battles[0] : null
  const c = f?.convoy
  const events = (w.roadOutcomes ?? []).filter((e) => e.tick === w.tick)
  const t = w.totals
  if (p.coverOnce) {
    if (!c?.once || !c.commit) w.missedCover = w.tick
    delete p.coverOnce
  }
  if (c) {
    const result = events.find((e) => e.merchant === c.id)
    c.saved = result?.outcome === 'player' && result.enemy === f.enemy
    c.lost = result?.stolen ?? 0
    const thief = result?.enemy !== f.enemy && w.actors.find((a) => a.id === result?.enemy)?.name
    c.status = c.saved
      ? '本团拦下敌队，商车免战'
      : result?.outcome === 'loss'
        ? `商车失守，${thief ? '另一队' + thief + '袭击，' : ''}丢货 ${c.lost} 件`
        : result?.outcome === 'guard'
          ? '巡卫拦下敌队，商车免战'
          : f.plan.outcome === 'loss'
            ? '本团失守，商车未被劫，未计救车'
            : '未确认由本团护住'
    if (c.commit) {
      add(t, 'convoyCommits')
      if (c.saved) {
        add(t, 'convoySaves')
        add(t, 'convoyValue', c.value)
      }
    }
  }
  const escort = p.mode === 'escort' ? p.job?.id : null
  const target = events.find((e) => e.merchant === escort && e.outcome === 'loss')
  if (target) {
    const cart = w.actors.find((a) => a.id === escort)
    const why = lostContact(p, cart, target, starts, escorts, f, w.tick)
    w.lastEscortLoss = {
      tick: w.tick,
      id: escort,
      name: cart.name,
      enemy: target.enemy,
      reason: why,
      stolen: target.stolen,
      pos: target.pos,
      thief: w.actors.find((a) => a.id === target.enemy).name,
    }
    add(t, 'escortLosses')
    add(t, 'escortLost', target.stolen)
  }
}
// A carrier can wait only during the first two departure ticks of this load.
// The deadline belongs to the shipment, not the player's current order.
function regroupAtGate(w, p, cart, project = true) {
  const tick = w.tick + Number(project)
  const f = cart?.freight
  if (
    !p?.regroup ||
    p.mode !== 'escort' ||
    p.job?.id !== cart?.id ||
    !f ||
    !towns[cart.pos] ||
    cart.pos !== f.from ||
    !cart.cargo[f.good] ||
    !Number.isInteger(f.loadedAt) ||
    tick <= f.loadedAt ||
    tick > f.loadedAt + 2 ||
    cart.cash < cart.units.length + 2 ||
    p.tending ||
    p.recovering ||
    p.errand ||
    p.haul ||
    p.pending ||
    p.stall ||
    p.breakaway ||
    p.recalledAt === tick ||
    p.equippedAt === tick ||
    p.unloadedAt === tick ||
    !stats(p).ready
  )
    return null
  const steps = route(p.pos, cart.pos).length
  const cooldown = Math.max(0, p.cooldown - Number(project))
  const need = Math.max(steps, cooldown)
  if (!need || need > f.loadedAt + 3 - tick) return null
  return { tick, id: cart.id, name: cart.name, steps, cooldown, until: f.loadedAt + 2 }
}
function holdDeparture(w, p, goals, waiting, note) {
  if (!p?.regroup || p.mode !== 'escort' || waiting.has(p.id)) return
  const m = w.actors.find((u) => u.id === p.job?.id)
  if (!m || !goals[m.id] || goals[m.id] === m.pos || waiting.has(m.id)) return
  const hold = regroupAtGate(w, p, m, false)
  if (!hold) return
  w.lastRegroup = hold
  add(w.totals, 'regroupTicks')
  goals[m.id] = m.goal = null
  note(
    w,
    `${m.name}在${towns[m.pos].name}等本团一刻，${hold.steps ? '还差 ' + hold.steps + ' 步' : '等待战后休整结束'}，此刻没有随车费。`,
    p,
  )
}
export { regroupAtGate, holdDeparture, convoyOrders, decideCover, resolveCover }
