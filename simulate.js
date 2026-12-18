import { createWorld, tick, command } from './src/world.js'
import { stats } from './src/company.js'

const days = Number(process.argv[2] ?? 84)
if (!Number.isSafeInteger(days) || days < 1) throw new Error('请输入正整数天数')
const rows = []
for (const mode of ['absent', 'rest', 'work', 'trade', 'patrol', 'invest', 'reinforce', 'escort']) {
  const world = createWorld()
  const p = world.actors[0]
  if (mode === 'absent') world.actors.shift()
  else if (mode === 'escort') command(world, { type: 'escort', id: 'cart' })
  else if (mode === 'invest' || mode === 'reinforce') {
    command(world, { type: 'recruit', role: mode === 'invest' ? 'porter' : 'guard' })
    tick(world)
    command(world, { type: 'trade' })
  } else command(world, { type: mode })
  while (world.tick < days * 4) tick(world)
  rows.push({
    mode,
    cash: mode === 'absent' ? null : p.cash,
    power: mode === 'absent' ? null : stats(p).power,
    ...world.totals,
  })
}
console.log(days + ' 日，同一开局')
console.table(rows)
