// SVG units. Rounding is confined to point IDs, so saves need no registry.
export const wildPace = 64
export const contactRadius = 14

export function wildPoint(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 900 || y < 0 || y > 570) return null
  return 'wild-' + Math.round(x) + '-' + Math.round(y)
}

const format = /^wild-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/

export function isWild(id) {
  if (typeof id !== 'string' || !id.startsWith('wild-')) return false
  const parts = format.exec(id)
  return !!parts && +parts[1] <= 900 && +parts[2] <= 570
}

export function coordinates(id) {
  const [, x, y] = id.split('-')
  return { x: +x, y: +y, name: '野外（' + x + '，' + y + '）' }
}

export function wildSteps(a, b) {
  return Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / wildPace))
}

// Round toward the destination to avoid adding a tick when the caller
// recalculates the remaining route after one step or a reload.
function axis(from, to, steps) {
  const value = from + (to - from) / steps
  return from < to ? Math.ceil(value) : Math.floor(value)
}

export function wildRoute(a, b, to, blocked) {
  const path = []
  for (let n = wildSteps(a, b); n > 1; n--) {
    a = { x: axis(a.x, b.x, n), y: axis(a.y, b.y, n) }
    const id = wildPoint(a.x, a.y)
    if (blocked.has(id)) return []
    path.push(id)
  }
  path.push(to)
  return path
}

// Minimize the separation of two travellers at the SAME fraction of a tick.
// Crossing lines alone do not suffice. Departing from a shared camp is safe.
export function closePass(a, b, c, d) {
  const x = a.x - c.x
  const y = a.y - c.y
  const dx = b.x - d.x - x
  const dy = b.y - d.y - y
  const speed2 = dx * dx + dy * dy
  const t = speed2 ? Math.min(1, -(x * dx + y * dy) / speed2) : 1
  return t > 0 && (x + t * dx) ** 2 + (y + t * dy) ** 2 <= contactRadius ** 2
}
