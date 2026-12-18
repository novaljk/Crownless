import { advance, distance, isWild, points, towns, wildPace, wildPoint } from './map.js'
import { jointPlan } from './joint.js'
import { fieldPoint } from './terrain.js'

// Use the same simultaneous movement as the world, including edge swaps
// and close passes. The two bands touching each other is not a third attack.
function project(a, { lead, ally, to }, goal) {
  const moved = [a, lead, ally].map(({ id, pos }) => ({ id, pos }))
  const pairs = advance(moved, { [a.id]: goal, [lead.id]: to, [ally.id]: to })
  const [us, first, second] = moved
  return {
    pos: us.pos,
    assembled: first.pos === to && second.pos === to,
    contacts: pairs.filter(([id]) => id === a.id).length,
  }
}

// Choose one off-road heading that clears both columns. Favor distance
// from their meeting point, then clearance from their approach.
function wildExit(a, joint, safe) {
  const start = points[a.pos]
  const [end, first, second] = [joint.to, joint.lead.pos, joint.ally.pos].map((id) => points[id])
  let best = null
  let score = -1
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8
    // Leave room for integer rounding so the chosen point is one step away.
    const id = wildPoint(
      start.x + (wildPace - 1) * Math.cos(angle),
      start.y + (wildPace - 1) * Math.sin(angle),
    )
    if (!id || !safe(id)) continue
    const gap = (p) => Math.hypot(points[id].x - p.x, points[id].y - p.y)
    const value = gap(end) + Math.min(gap(first), gap(second))
    if (value > score) {
      best = id
      score = value
    }
  }
  return best
}

export function sidestep(a, joint, goal, counter = true) {
  if (!joint || joint.target.id !== a.id || towns[joint.to]) return null
  const { pos: direct, assembled, contacts } = project(a, joint, goal)
  if (!assembled || contacts !== 2) return null
  const field = fieldPoint(direct, joint.to)
  if (!field) return null
  const fight = jointPlan(a, joint.lead, joint.ally, field, counter)
  if (!fight) return null

  const safe = (id) => {
    const step = project(a, joint, id)
    return step.pos === id && !step.contacts
  }
  const steps = distance[a.pos]
  const options = Object.keys(points)
    .filter((id) => steps[id] === 1 && safe(id))
    .sort((x, y) => Number(!!towns[y]) - Number(!!towns[x]))
  if (!options.length || isWild(a.pos)) {
    const exit = wildExit(a, joint, safe)
    if (exit) options.push(exit)
  }
  return { direct, field, plan: fight.plan, options }
}
