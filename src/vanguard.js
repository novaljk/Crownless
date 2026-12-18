import { fieldOrder } from './formations.js'
import { fightingLine, roles, veteranBonus } from './company.js'
import { terrainAt, terrainNames } from './terrain.js'

// Both parties use the same ground. The side committing a suitable formation
// gains one more point for taking the initiative.
const ground = {
  pass: { role: 'guard', bonus: 1 },
  plain: { role: 'scout', bonus: 1 },
  woods: { role: 'scout', bonus: 3 },
}

function select(line, field, required) {
  let best = null
  for (const u of line) {
    if (required && u.role !== required) continue
    const suited = u.role === field.role
    const base = roles[u.role]?.power ?? 2
    const score = base + veteranBonus(u) + (suited ? field.bonus : 0)
    if (
      !best ||
      score > best.score ||
      (score === best.score && (suited !== best.suited ? suited : u.xp > best.unit.xp))
    )
      best = { unit: u, score, suited }
  }
  return best
}

// Indices belong to the passed rosters, not their filtered fighting lines.
// A defeated lead either disrupts the charge or leaves the line, never both.
export function vanguard(a, b, pos) {
  const formation = fieldOrder(a, pos)
  if (formation !== 'shield' && formation !== 'skirmish') return null
  const terrain = terrainAt(pos)
  if (!terrain) return { formation, disabled: '此处没有野外交锋地形' }
  const ours = fightingLine(a)
  const theirs = fightingLine(b)
  if (ours.length < 2 || theirs.length < 2) return { formation, disabled: '双方各需至少两人可战' }
  const role = formation === 'shield' ? 'guard' : 'scout'
  const field = ground[terrain]
  const lead = select(ours, field, role)
  if (!lead) return { formation, disabled: `前线没有可战${roles[role].name}` }
  const rival = select(theirs, field)
  const left = lead.score + Number(lead.suited)
  const seen = rival.unit.read
  const prepared = seen?.id === a.id && seen.formation === formation && seen.terrain === terrain
  const right = rival.score + Number(prepared)
  const gap = left - right
  const injury = gap <= -2 ? 1 : 0
  const bonus = injury ? 0 : Math.sign(gap)
  const result = gap > 0 ? 'win' : gap < 0 ? 'loss' : 'tie'
  const edge = `${terrainNames[terrain]}利于${roles[field.role].name}，地形 +${field.bonus}`
  const initiative = lead.suited ? '，我方先手 +1' : ''
  const effect = injury
    ? '先锋伤休 1 日，退出主战'
    : bonus > 0
      ? '抢得先机，主战 +1'
      : bonus < 0
        ? '阵脚受阻，主战 −1'
        : '相持，主战不变'
  return {
    formation,
    terrain,
    prepared,
    ...(prepared
      ? {
          recognition:
            '敌方第 ' +
            (b.units.indexOf(rival.unit) + 1) +
            ' 位成员（' +
            rival.unit.name +
            '）' +
            (seen.day ? '第 ' + seen.day + ' 日' : '上次') +
            '在' +
            terrainNames[terrain] +
            '见过本团此阵，识阵 +1。',
        }
      : {}),
    lead: a.units.indexOf(lead.unit),
    rival: b.units.indexOf(rival.unit),
    left,
    right,
    result,
    bonus,
    injury,
    reason: edge + initiative + '。' + effect,
  }
}
