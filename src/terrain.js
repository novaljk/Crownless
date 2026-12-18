import { roads } from './map.js'

export const terrainNames = { pass: '窄道', plain: '平野', woods: '林泽' }

// Crossing travellers must get the same terrain in either direction.
const terrain = new Map()
for (const [from, to, steps] of roads) {
  const road = from + '-' + to
  const kind = ['gray-iron', 'gray-fort'].includes(road)
    ? 'pass'
    : ['gray-wheat', 'elm-wheat'].includes(road)
      ? 'plain'
      : 'woods'
  for (let i = 1; i < steps; i++) terrain.set(road + '-' + i, kind)
}

export function terrainAt(pos) {
  return terrain.get(pos) ?? null
}

// On entry into town, the attacker may have just left it along the same edge.
export function fieldPoint(aPos, bPos) {
  if (terrain.has(aPos)) return aPos
  return terrain.has(bPos) ? bPos : null
}
