import assert from 'node:assert/strict'
import { createWorld, tick, command } from './src/world.js'
import { stats } from './src/company.js'
const days = Number(process.argv[2] ?? 84)
if (!Number.isInteger(days) || days <= 0) throw Error('请输入正整数天数')
function sample(stance, skill, delay) {
  const w = createWorld()
  const [a] = w.actors
  for (let i = 0; i < delay; i++) tick(w)
  command(w, { type: 'stance', value: stance })
  command(w, { type: 'skill', value: skill })
  command(w, { type: 'patrol' })
  let use = 0,
    wounds = 0,
    first = null,
    earned = 0,
    on = 0
  for (let n = 0; n < 4 * days; n++) {
    tick(w)
    const r = w.battles?.[0]
    if (r?.tick === w.tick) {
      assert.equal(r.gold, r.plan.loot + r.bounty)
      assert.equal(
        r.us.ranks.some((u) => u.hurt > 0),
        r.plan.injury > 0,
      )
      earned += r.us.ranks.reduce((n, u) => n + u.gain, 0)
      if (r.plan.skill) {
        first ??= w.tick
        use++
      }
    }
    if (a.mode === 'patrol' && !a.recovering && !a.tending) on++
    if (!(w.tick % 4)) wounds += stats(a).wounded
  }
  return {
    stance,
    skill,
    delay,
    first,
    use,
    wins: w.totals.playerWins,
    loss: w.totals.losses,
    wounds,
    earned,
    on,
    cash: a.cash,
  }
}
const base = []
for (const stance of ['adaptive', 'attack']) {
  const runs = ['none', 'rotate', 'raid'].map((skill) =>
    Array.from({ length: 8 }, (_, i) => sample(stance, skill, i)),
  )
  base.push(...runs.map((rows) => rows[0]))
  for (const rows of runs.slice(1)) {
    const more = (key, sign) => rows.filter((r, i) => sign * (r[key] - runs[0][i][key]) > 0).length
    console.log(
      stance,
      rows[0].skill,
      '八次中胜场增加',
      more('wins', 1),
      '伤员夜减少',
      more('wounds', -1),
      '实战增加',
      more('earned', 1),
    )
  }
}
console.table(base)
