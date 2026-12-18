// A level grants one point. Prices are paid only on the player's order.
// Entries are [points, gold, optional recruit experience credit].
const tracks = {
  cargo: {
    name: '扩建货架',
    tiers: [
      [1, 8],
      [1, 14],
      [2, 24],
      [2, 40],
      [3, 64],
      [4, 92],
      [6, 132],
      [8, 188],
    ],
  },
  drill: {
    name: '战阵合练',
    tiers: [
      [1, 12],
      [3, 36],
      [6, 90],
    ],
  },
  training: {
    name: '新兵操练',
    tiers: [
      [1, 6, 1],
      [1, 10, 2],
      [2, 16, 3],
      [3, 28, 6],
      [4, 50, 10],
    ],
  },
}

const ids = Object.keys(tracks)
const cost = (id, rank) => tracks[id].tiers.slice(0, rank).reduce((sum, [n]) => sum + n, 0)
const maxLevel = ids.reduce((n, id) => n + cost(id, tracks[id].tiers.length), 0)
const threshold = (level) => level * (level + 3)

export function trainingCredit(a) {
  return tracks.training.tiers[(a.mastery?.training ?? 0) - 1]?.[2] ?? 0
}

// Derive earned points from lifetime settlements, including earlier saves.
// This never credits another party's work or counts supplies twice as sales.
export function mastery(w, a) {
  const t = w.totals
  const sources = {
    trade: 2 * (t.playerSales ?? 0),
    battle: 4 * (t.playerWins ?? 0) + (t.losses ?? 0),
    duty: (t.fees ?? 0) + (t.contractPay ?? 0),
    work: t.workDays ?? 0,
  }
  const xp = Object.values(sources).reduce((sum, n) => sum + n, 0)
  const level = Math.min(maxLevel, Math.floor((Math.sqrt(9 + 4 * xp) - 3) / 2))
  const base = threshold(level)
  const next = level === maxLevel ? null : threshold(level + 1)
  const progress = next === null ? 1 : (xp - base) / (next - base)
  const rank = (id) => a.mastery?.[id] ?? 0
  const spent = ids.reduce((n, id) => n + cost(id, rank(id)), 0)
  const points = level - spent
  const reserve = 4 * a.units.length
  const options = ids.map((id) => {
    const { name, tiers } = tracks[id]
    const current = rank(id)
    const row = { id, name, rank: current, max: tiers.length }
    if (current === tiers.length) return { ...row, reason: '已满级' }
    const [need, price, credit] = tiers[current]
    let reason = ''
    if (points < need) reason = `还差 ${need - points} 点`
    else if (a.cash < price + reserve) reason = `留薪后还差 ${price + reserve - a.cash} G`
    return { ...row, need, price, credit, reason }
  })
  return { xp, sources, level, maxLevel, base, next, progress, points, spent, reserve, options }
}

export function upgradeMastery(w, a, id, note) {
  if (a.kind !== 'player' || !Object.hasOwn(tracks, id)) return false
  const option = mastery(w, a).options.find((o) => o.id === id)
  if (!option || option.reason) return false
  a.cash -= option.price
  a.mastery ??= {}
  a.mastery[id] = option.rank + 1
  if (id === 'cargo') a.capacity++
  note?.(w, `${option.name}升至 ${a.mastery[id]} 级，投入 ${option.need} 点、${option.price} G。`, a)
  return true
}
