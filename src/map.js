// Coordinates are for the 900 × 570 map. Travel time comes from roads.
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

export const points = { ...towns }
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
  if (from === to || !neighbors.has(from) || !neighbors.has(to)) return []
  const visited = new Set(blocked)
  if (visited.has(to)) return []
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
      if (a.pos === b.pos || (a.pos === starts[j] && b.pos === starts[i])) {
        contacts.push([a.id, b.id])
      }
    }
  }
  return contacts
}
