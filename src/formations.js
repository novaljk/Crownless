import { terrainAt, terrainNames } from './terrain.js'
export const formations = { line: '齐进', shield: '卫士顶盾', skirmish: '斥候游击' }
const defaults = { pass: 'shield', woods: 'skirmish', plain: 'skirmish' }
export function preferred(a, terrain) {
  return a.orders?.[terrain] ?? defaults[terrain] ?? 'line'
}
export function fieldOrder(a, pos) {
  if (a.formation !== 'orders') return a.formation ?? 'line'
  const terrain = terrainAt(pos)
  return a.fieldWins?.[terrain] ? preferred(a, terrain) : 'line'
}
export function orderFormation(a, { value, terrain }) {
  if (typeof value !== 'string' || (!Object.hasOwn(formations, value) && value !== 'orders'))
    return false
  if (terrain !== undefined) {
    if (typeof terrain !== 'string' || !Object.hasOwn(terrainNames, terrain) || value === 'orders')
      return false
    a.orders ??= {}
    a.orders[terrain] = value
  } else a.formation = value
  return true
}
export function creditTerrain(a, pos) {
  const terrain = terrainAt(pos)
  if (!terrain) return null
  a.fieldWins ??= {}
  a.fieldWins[terrain] = (a.fieldWins[terrain] ?? 0) + 1
  return a.fieldWins[terrain] === 1 ? terrain : null
}
