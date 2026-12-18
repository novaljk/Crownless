// node sidestep-study.js 84 [--offsets]
// Every run ends on the same night. Authorize one hire, never retry it.
import assert from 'node:assert/strict'
import { createWorld, command, tick, patrolPreview } from './src/world.js'

const days = Number(process.argv.slice(2).find((s) => s !== '--offsets') ?? 84)
const phases = process.argv.includes('--offsets') ? 8 : 1
assert(Number.isInteger(days) && Number.isSafeInteger(days * 4) && days * 4 >= phases)

function trial(offset, stance, policy) {
  const w = createWorld()
  if (!stance) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const issue = (cmd) => assert(command(w, cmd), `tick ${w.tick}: ${JSON.stringify(cmd)}`)
  const t = w.totals
  let manualTick = null,
    firstLoss = null,
    woundedNights = 0,
    paid = 0
  let jointWins = 0,
    jointLosses = 0,
    jointEscapes = 0
  while (w.tick < days * 4) {
    if (a && w.tick === offset) {
      issue({ type: 'stance', value: stance })
      issue({ type: 'response', value: stance === 'adaptive' ? 'safe' : 'hold' })
      issue({ type: 'patrol' })
      issue({ type: 'rebuild', role: 'guard', afterLoss: true })
      if (policy === 'auto') issue({ type: 'sidestep', value: true })
    }
    if (['once', 'change'].includes(policy) && w.tick >= offset && !manualTick) {
      const p = patrolPreview(w)
      const to =
        policy === 'once' ? p?.options[0] : p?.alternatives.find((o) => !o.hurt && o.id !== 'attack')?.id
      if (p?.plan.outcome === 'loss' && to) {
        manualTick = w.tick + 1
        issue({ type: 'stepOnce', to, tick: manualTick })
      }
    }
    const { playerWins, losses, escapes } = t
    tick(w)
    if (!a) continue
    if (losses < t.losses) firstLoss ??= w.tick
    const r = w.battles?.[0]
    if (r?.tick === w.tick && r.support) {
      jointWins += t.playerWins - playerWins
      jointLosses += t.losses - losses
      jointEscapes += t.escapes - escapes
    }
    if (w.tick % 4 === 0) {
      woundedNights += a.units.filter((u) => u.wounded).length
      paid += a.lastPaid
    }
  }
  assert.equal(jointWins + jointLosses + jointEscapes, t.playerJoint ?? 0)
  assert((t.rebuildHires ?? 0) <= Number(firstLoss !== null))
  const sidesteps = t.sidesteps ?? 0
  if (policy !== 'auto') assert(sidesteps <= Number(manualTick !== null))
  return {
    offset,
    stance,
    policy,
    manualTick,
    sidesteps,
    firstLoss,
    hired: w.lastRebuild?.tick ?? null,
    wins: t.playerWins,
    losses: t.losses,
    escapes: t.escapes,
    injuries: t.injuries,
    woundedNights,
    jointWins,
    jointLosses,
    jointEscapes,
    cuts: t.playerCuts ?? 0,
    cash: a?.cash ?? null,
    paid,
    hireCost: t.rebuildSpent ?? 0,
    rewards: t.playerRewards,
    captured: t.capturedGold,
    lostGold: t.lostGold,
    spoilsIncome: t.spoilsIncome,
    saved: t.playerStops,
    merchantLosses: t.merchantLosses,
    stolen: t.merchantStolen,
    delivered: t.merchantSales,
    worldFights: t.fights,
    worldJoint: t.jointFights,
    missed: t.missed,
    forgeDays: t.forged / 2,
  }
}

const rows = [trial(0, null, 'absent')]
for (let offset = 0; offset < phases; offset++) {
  for (const p of ['off', 'once', 'auto', 'change']) rows.push(trial(offset, 'guard', p))
  for (const p of ['off', 'auto']) rows.push(trial(offset, 'adaptive', p))
}
console.log(JSON.stringify({ days, phases, rows }))
