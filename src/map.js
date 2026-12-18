import { closePass, coordinates, isWild, wildRoute, wildSteps } from './wild.js'
export { wildPoint, isWild, wildPace, contactRadius } from './wild.js'

// Coordinates are for the 900 × 570 map. Roads retain their own travel time.
export const towns = {
  gray: { name: '灰石城', x: 448, y: 284 },
  wheat: { name: '白麦村', x: 355, y: 474 },
  iron: { name: '铁溪镇', x: 208, y: 205 },
  fort: { name: '霜牙堡', x: 802, y: 160 },
  elm: { name: '榆木村', x: 132, y: 425 },
  kiln: { name: '石窑村', x: 86, y: 305 },
  reed: { name: '苇湾村', x: 697, y: 462 },
  pine: { name: '松针村', x: 277, y: 69 },
  bell: { name: '高钟村', x: 647, y: 61 },
}

// Undirected roads. Declaration order breaks ties between shortest routes.
export const roads = [
  ['gray', 'wheat', 2],
  ['gray', 'iron', 3],
  ['gray', 'fort', 4],
  ['gray', 'elm', 1],
  ['gray', 'reed', 2],
  ['iron', 'kiln', 1],
  ['iron', 'pine', 2],
  ['pine', 'bell', 3],
  ['fort', 'bell', 1],
  ['elm', 'wheat', 2],
  ['wheat', 'reed', 3],
]

// Look up arbitrary save IDs without registering every mouse position as a
// permanent road point. Enumeration stays confined to the original graph.
export const points = new Proxy(
  { ...towns },
  {
    get(target, id) {
      return isWild(id) ? coordinates(id) : target[id]
    },
    getOwnPropertyDescriptor(target, id) {
      if (isWild(id)) return { configurable: true, value: coordinates(id) }
      return Object.getOwnPropertyDescriptor(target, id)
    },
  },
)
const neighbors = new Map(Object.keys(towns).map((id) => [id, []]))

for (const [from, to, steps] of roads) {
  const a = towns[from],
    b = towns[to]
  let previous = from
  for (let i = 1; i <= steps; i++) {
    const id = i === steps ? to : `${from}-${to}-${i}`
    if (i < steps) {
      points[id] = {
        name: `${a.name}至${b.name} · ${i}/${steps}`,
        x: a.x + ((b.x - a.x) * i) / steps,
        y: a.y + ((b.y - a.y) * i) / steps,
      }
      neighbors.set(id, [])
    }
    neighbors.get(previous).push(id)
    neighbors.get(id).push(previous)
    previous = id
  }
}

// One edge costs one tick. A newly blocked starting point may still be left.
export function route(from, to, blocked = []) {
  if (from === to) return []
  const visited = new Set(blocked)
  if (visited.has(to)) return []
  if (!neighbors.has(from) || !neighbors.has(to)) {
    if (!valid(from) || !valid(to)) return []
    return wildRoute(points[from], points[to], to, visited)
  }
  visited.add(from)
  const queue = [from]
  const parent = new Map()
  for (const current of queue) {
    for (const next of neighbors.get(current)) {
      if (visited.has(next)) continue
      visited.add(next)
      parent.set(next, current)
      if (next === to) {
        const path = []
        for (let id = to; id !== from; id = parent.get(id)) path.push(id)
        return path.reverse()
      }
      queue.push(next)
    }
  }
  return []
}

function valid(id) {
  return neighbors.has(id) || isWild(id)
}

// Preserve distance[from][to] and the enumerable road neighbors used for
// retreat choices. Only the finite road-to-road table is kept in memory.
function distancesFrom(from) {
  const known = {}
  const start = points[from]
  const road = neighbors.has(from)
  for (const to of neighbors.keys())
    known[to] = road ? route(from, to).length : wildSteps(start, points[to])
  return new Proxy(known, {
    get(target, to) {
      if (!isWild(to)) return target[to]
      return from === to ? 0 : wildSteps(start, coordinates(to))
    },
  })
}

const fixed = Object.fromEntries([...neighbors.keys()].map((id) => [id, distancesFrom(id)]))
export const distance = new Proxy(fixed, {
  get(target, from) {
    return isWild(from) ? distancesFrom(from) : target[from]
  },
})

function met(a, b, c, d) {
  if (!valid(b) || !valid(d)) return false
  if (b === d || (a === d && c === b)) return true
  if (!isWild(a) && !isWild(b) && !isWild(c) && !isWild(d)) return false
  if ((a === b && towns[a]) || (c === d && towns[c])) return false
  return closePass(points[a], points[b], points[c], points[d])
}

// Resolve all moves before testing for contacts. Sharing only the starting
// point does not count as an encounter when the parties move apart.
export function advance(actors, goals, blocked = []) {
  const starts = actors.map((actor) => actor.pos)
  for (const actor of actors) {
    const goal = goals[actor.id]
    if (goal != null) actor.pos = route(actor.pos, goal, blocked)[0] ?? actor.pos
  }

  const contacts = []
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]
    for (let j = i + 1; j < actors.length; j++) {
      const b = actors[j]
      if (met(starts[i], a.pos, starts[j], b.pos)) {
        contacts.push([a.id, b.id])
      }
    }
  }
  return contacts
}
