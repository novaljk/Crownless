import { roads, points, isWild } from './map.js'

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

export const groves = [
  [127, 130],
  [540, 175],
  [604, 399],
  [262, 350],
  [790, 532],
  [48, 492],
  [341, 144],
  [710, 260],
  [46, 196],
]
export function terrainAt(pos) {
  if (isWild(pos)) {
    const { x, y } = points[pos]
    return groves.some(([cx, cy]) => ((x - cx) / 62) ** 2 + ((y - cy) / 38) ** 2 <= 1)
      ? 'woods'
      : 'plain'
  }
  return terrain.get(pos) ?? null
}

// On entry into town, the attacker may have just left it along the same edge.
export function fieldPoint(aPos, bPos) {
  if (terrain.has(aPos)) return aPos
  if (terrain.has(bPos)) return bPos
  return isWild(aPos) ? aPos : isWild(bPos) ? bPos : null
}
