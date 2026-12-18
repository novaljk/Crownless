import { stats } from './company.js'
import { rewardFor } from './bounty.js'
import { bond, contractOffer } from './contracts.js'
import { distance } from './freight.js'
import { route, towns } from './map.js'

// Called before this tick's movement. Travel is unpaid. The fourth duty tick
// may come as late as the sixth and is paid before that evening's payroll.
function canAfford(a, tick, steps) {
  const nights = Math.floor((tick + steps + 4) / 4) - Math.floor((tick - 1) / 4)
  return a.cash - bond >= (nights + 1) * a.units.length
}

export function guardPost(w, a) {
  if (a.kind !== 'guard' || a.shift || a.recovering || a.cooldown || a.breakaway || a.stall) {
    return null
  }
  const { power, scouts } = stats(a)
  const enemies = []
  for (const b of w.actors) {
    if (b.kind !== 'raider' || b.cooldown || b.recovering || towns[b.pos]) continue
    const gap = distance[a.pos][b.pos]
    if (gap > 3 + scouts) continue
    const enemy = stats(b)
    if (!enemy.ready) continue
    // A nearby attainable bounty takes precedence over a new shift.
    if (gap <= 2 && enemy.power <= power && rewardFor(w.bounties[b.id], a) > 0) return null
    enemies.push({ pos: b.pos, power: enemy.power })
  }

  let best = null
  const posts = new Set((w.traffic ?? []).filter((e) => e.trip).map((e) => e.pos))
  for (const pos of posts) {
    const steps = distance[a.pos][pos]
    if (steps > 2 || !canAfford(a, w.tick, steps)) continue
    const offer = contractOffer(w, a, pos, w.tick, steps)
    if (!offer?.terms || offer.reason) continue
    const path = [a.pos, ...route(a.pos, pos)]
    const nearby = enemies.filter((e) => path.some((p) => distance[p][e.pos] <= 1))
    if (nearby.some((e) => e.power > power)) continue

    const { terms, trips } = offer
    const score = terms.pay + Math.min(3, trips) - steps * 2 - nearby.length
    if (score < 2) continue
    if (!best || score > best.score || (score === best.score && pos < best.pos)) {
      const reason = `相距 ${steps} 格，近七日 ${trips} 趟，驻守费 ${terms.pay} G，沿路敌队 ${nearby.length} 支。`
      best = { pos, reason, score }
    }
  }
  return best ? { pos: best.pos, reason: best.reason } : null
}
