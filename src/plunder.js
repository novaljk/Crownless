// Base values in market.js, independent of the nearest town's current bid.
const priority = ['tools', 'herb', 'coal', 'grain']

export function plunderPlan(from, to, limit = 2) {
  if (!from?.cargo || !to || from.cargo === to.cargo) return []
  if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(to.capacity)) return []

  let space = to.capacity
  for (const n of Object.values(to.cargo ?? {})) {
    // An invalid load must never create extra room in the recipient's pack.
    if (!Number.isSafeInteger(n) || n < 0) return []
    space -= n
    if (space <= 0) return []
  }
  const plan = []
  const count = Math.min(limit, space)
  for (const good of priority) {
    const secured = from.secured?.good === good ? from.secured.count : 0
    if (!Number.isSafeInteger(from.cargo[good])) continue
    const available = from.cargo[good] - secured
    if (!Number.isSafeInteger(available) || available <= 0) continue
    for (let i = 0; i < available && plan.length < count; i++) plan.push(good)
    if (plan.length === count) break
  }
  return plan
}

export function transferCargo(from, to, limit = 2) {
  const moved = plunderPlan(from, to, limit)
  if (!moved.length) return moved
  // Older saves can omit empty cargo slots. Only create them on a real move.
  to.cargo ??= { grain: 0, coal: 0, tools: 0, herb: 0 }
  for (const good of moved) {
    from.cargo[good]--
    to.cargo[good] = (to.cargo[good] ?? 0) + 1
  }
  if (from.freight && !from.cargo[from.freight.good]) from.freight = null
  return moved
}
