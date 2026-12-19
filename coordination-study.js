// node coordination-study.js 365 [--offsets]
// All trials end on the same night. XP follows roster order, with the hire last.
import assert from 'node:assert/strict'
import { createWorld, command, tick, patrolPreview } from './src/world.js'
import { terrainAt } from './src/terrain.js'

const days = Number(process.argv.slice(2).find((s) => s !== '--offsets') ?? 365)
const phases = process.argv.includes('--offsets') ? 8 : 1
assert(Number.isInteger(days) && Number.isSafeInteger(days * 4) && days * 4 >= phases)

function trial(offset, role, stance, auto, response) {
  const w = createWorld()
  if (!role) w.actors = w.actors.filter((a) => a.kind !== 'player')
  const a = w.actors.find((a) => a.kind === 'player')
  const t = w.totals
  const issue = (cmd) => assert(command(w, cmd), JSON.stringify({ tick: w.tick, cmd }))
  let firstLoss = null,
    firstChange = null
  let woundedNights = 0,
    paid = 0,
    shortNights = 0
  let jointWins = 0,
    jointLosses = 0,
    jointEscapes = 0
  let coordinated = 0,
    changed = 0,
    detached = 0,
    combined = 0,
    both = 0
  while (w.tick < days * 4) {
    if (a && w.tick === offset) {
      issue({ type: 'stance', value: stance })
      issue({ type: 'formation', value: 'line' })
      issue({ type: 'response', value: response })
      issue({ type: 'patrol' })
      issue({ type: 'rebuild', role, afterLoss: true })
      issue({ type: 'sidestep', value: auto })
    }
    const { playerWins, losses, escapes, injuries } = t
    const prior = { ...a?.fieldWins }
    tick(w)
    if (!a) continue
    if (losses < t.losses) firstLoss ??= w.tick
    const r = w.battles?.[0]
    if (r?.tick === w.tick) {
      if (r.support) {
        jointWins += t.playerWins - playerWins
        jointLosses += t.losses - losses
        jointEscapes += t.escapes - escapes
      }
      const c = r.coordination
      if (c) {
        assert.equal(response, 'coordinate')
        assert(r.support && prior[terrainAt(r.pos)] > 0, 'coordination before terrain victory')
        assert.equal(t.playerWins, playerWins + 1)
        assert.equal(t.injuries, injuries)
        assert.equal(a.response, response)
        assert.equal(a.formation, 'line')
        assert(c.changed || c.cut)
        assert(!c.both || (c.changed && c.cut))
        firstChange ??= w.tick
        coordinated++
        if (c.changed) changed++
        if (c.cut) detached++
        if (c.changed && c.cut) combined++
        if (c.both) both++
      }
    }
    if (w.tick % 4 === 0) {
      woundedNights += a.units.filter((u) => u.wounded).length
      paid += a.lastPaid
      if (a.shortfall) shortNights++
    }
  }
  assert.equal(jointWins + jointLosses + jointEscapes, t.playerJoint ?? 0)
  assert(coordinated <= jointWins)
  assert((t.rebuildHires ?? 0) <= Number(firstLoss !== null))
  if (w.lastRebuild) assert.equal(w.lastRebuild.role, role)
  if (!auto) assert.equal(t.sidesteps ?? 0, 0)
  return {
    offset,
    role,
    stance,
    auto,
    response,
    firstLoss,
    hired: w.lastRebuild?.tick ?? null,
    firstChange,
    coordinated,
    changed,
    detached,
    combined,
    both,
    jointWins,
    jointLosses,
    jointEscapes,
    sidesteps: t.sidesteps ?? 0,
    wins: t.playerWins,
    losses: t.losses,
    escapes: t.escapes,
    injuries: t.injuries,
    woundedNights,
    xp: a?.units.map((u) => u.xp) ?? [],
    cash: a?.cash ?? null,
    paid,
    shortNights,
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

const rows = [trial(0, null, null, false, 'absent')]
for (let offset = 0; offset < phases; offset++) {
  for (const role of ['guard', 'scout']) {
    for (const stance of ['guard', 'adaptive']) {
      for (const auto of [false, true]) {
        for (const response of ['hold', 'coordinate'])
          rows.push(trial(offset, role, stance, auto, response))
      }
    }
  }
}
// Branch at the first scouted contact where a combined maneuver is
// necessary. No date, route, soldier or result is injected into the world.
function fork() {
  const w = createWorld()
  assert(command(w, { type: 'patrol' }))
  assert(command(w, { type: 'rebuild', role: 'guard', afterLoss: true }))
  while (w.tick < days * 4) {
    const p = patrolPreview(w)
    const action = p?.alternatives.find((o) => o.coordination?.both)
    if (!action || !p.options.length) {
      tick(w)
      continue
    }
    const cases = [
      ['hold', null],
      ['once', { type: 'stepOnce', tick: p.tick, to: action.id }],
      ['step', { type: 'stepOnce', tick: p.tick, to: p.options[0] }],
      ['auto', { type: 'response', value: 'coordinate' }],
    ]
    return cases.map(([mode, order]) => {
      const world = structuredClone(w)
      if (order) assert(command(world, order))
      const snapshots = []
      let next = null
      while (world.tick < days * 4) {
        tick(world)
        const r = world.battles?.[0]
        const now = world.tick
        if (!next && now > p.tick && r?.tick === now) next = { tick: r.tick, outcome: r.plan.outcome }
        if ([p.tick, p.tick + 12, p.tick + 28, days * 4].includes(now)) {
          const { playerWins, losses, playerSales, merchantStolen } = world.totals
          snapshots.push({
            tick: now,
            cash: world.actors[0].cash,
            playerWins,
            losses,
            playerSales,
            merchantStolen,
          })
        }
      }
      return { mode, next, snapshots }
    })
  }
  return []
}
console.log(JSON.stringify({ days, phases, rows, branches: fork() }))
